"""
Universal Multi-Format Dataset Manager (.csv, .txt, .xlsx, .xls, .docx).
Handles parsing, registry persistence, dynamic schema extraction, target mapping,
and generic dashboard/radar analytics for any tabular dataset.
"""
import contextvars
import csv
import io
import json
import os
import re
import threading
import uuid
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, List, Optional, Tuple

import numpy as np
import pandas as pd
from docx import Document

import config
from modules.model_store import get_trained_status_map

CURRENT_WS_ID: contextvars.ContextVar[str] = contextvars.ContextVar("ws_id", default="default")

ALLOWED_UPLOAD_EXTENSIONS = {".csv", ".tsv", ".txt", ".xlsx", ".xls", ".docx"}
BLOCKED_DOUBLE_EXTENSIONS = {
    ".exe", ".dll", ".bat", ".cmd", ".ps1", ".vbs", ".vbe", ".js", ".jse",
    ".sh", ".py", ".php", ".html", ".htm", ".svg", ".docm", ".xlsm", ".pptm",
    ".scr", ".hta", ".msi", ".jar", ".com", ".pif", ".cpl",
}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB ceiling per upload
MAX_ZIP_ENTRIES = 250
MAX_ZIP_UNCOMPRESSED_BYTES = 25 * 1024 * 1024  # 25 MB zip-bomb defense
MAX_ZIP_RATIO = 50
MAX_ROWS = 50000
MAX_COLS = 100

_EXEC_MAGIC_PREFIXES = (
    b"MZ",              # Windows PE/EXE/DLL
    b"\x7fELF",         # Linux ELF binary
    b"\xfe\xed\xfa\xce",
    b"\xfe\xed\xfa\xcf",
    b"\xce\xfa\xed\xfe",
    b"\xcf\xfa\xed\xfe",
    b"\xca\xfe\xba\xbe",  # Mach-O universal / Java class
    b"#!",              # Unix shell/script shebang
)

_ACTIVE_SCRIPT_RE = re.compile(
    r"(<\s*script\b|<\s*/\s*script|<!\s*doctype\s+html|<\s*html\b|<\s*iframe\b|"
    r"<\s*object\b|<\s*embed\b|<\s*svg\b|<\?\s*php\b|<%|javascript:|vbscript:|"
    r"\bon(?:load|error|click|mouseover|focus)\s*=|\bcmd\.exe\b|\bpowershell(?:\.exe)?\b|"
    r"\bdocument\.cookie\b|\bwindow\.location\b|\bDDEAUTO\b|\bINCLUDEPICTURE\b)",
    re.IGNORECASE,
)

_XXE_RE = re.compile(rb"<!\s*(DOCTYPE|ENTITY)\b", re.IGNORECASE)
_EXTERNAL_REL_RE = re.compile(rb'TargetMode\s*=\s*["\']External["\']', re.IGNORECASE)
_FORMULA_TRIGGER_RE = re.compile(r"^[\s]*[=@\t\r]|^[\s]*[+\-][A-Za-z(|!]")
_HTML_TAG_RE = re.compile(r"<[^>]{1,120}>")


def sanitize_filename(raw_name: Optional[str]) -> str:
    """Strips directory traversal and control bytes from uploaded filenames."""
    base = Path(str(raw_name or "dataset.csv").replace("\x00", "").replace("\\", "/")).name
    clean = re.sub(r"[^A-Za-z0-9._ -]", "_", base).strip(" .")
    return clean or "dataset.csv"


def _sanitize_cell_value(val: Any) -> Any:
    """Neutralizes script tags and spreadsheet DDE/formula injection payloads in cells."""
    if not isinstance(val, str):
        return val
    s = val.strip().strip('"').strip("'")
    if not s:
        return s
    if _ACTIVE_SCRIPT_RE.search(s):
        raise ValueError("Security block: active script or malicious markup detected inside dataset cell.")
    # Allow clean numeric strings (including negative numbers like -4.5 or +3.2)
    try:
        float(s)
        return s
    except ValueError:
        pass
    if _FORMULA_TRIGGER_RE.match(s) or s.lstrip().startswith(("+", "-", "=", "@")):
        # Neutralize Excel/CSV DDE formula injection cleanly while keeping visible value
        s = re.sub(r"^[=+\-@\t\r]+", "", s).strip()
        return _HTML_TAG_RE.sub("", s)
    return _HTML_TAG_RE.sub("", s)


def _inspect_zip_container(file_bytes: bytes, ext: str) -> None:
    """Inspects .docx/.xlsx ZIP archives for zip-bombs, VBA macros, executables, XXE, and external template links."""
    if not file_bytes.startswith(b"PK\x03\x04"):
        raise ValueError(f"Security block: invalid {ext} archive signature (file does not match expected Office OpenXML format).")
    try:
        zf = zipfile.ZipFile(io.BytesIO(file_bytes))
    except zipfile.BadZipFile:
        raise ValueError(f"Corrupted or malformed {ext} archive rejected.")

    with zf:
        infos = zf.infolist()
        if len(infos) == 0 or len(infos) > MAX_ZIP_ENTRIES:
            raise ValueError(f"Security block: abnormal archive entry count ({len(infos)}) inside {ext}.")

        total_uncompressed = 0
        for info in infos:
            entry_name = info.filename.replace("\\", "/")
            lower_entry = entry_name.lower()
            if ".." in entry_name.split("/") or entry_name.startswith("/"):
                raise ValueError("Security block: zip-slip path traversal detected inside document archive.")
            if any(bad in lower_entry for bad in ("vbaproject", "activex", "embeddings/", "macros/")):
                raise ValueError(f"Security block: active macros or embedded objects ('{entry_name}') are forbidden.")
            if any(lower_entry.endswith(bad_ext) for bad_ext in BLOCKED_DOUBLE_EXTENSIONS):
                raise ValueError(f"Security block: embedded executable/script entry ('{entry_name}') is forbidden.")

            total_uncompressed += info.file_size
            if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES:
                raise ValueError("Security block: archive uncompressed payload exceeds 25 MB safety limit.")
            if info.compress_size > 0 and (info.file_size / info.compress_size) > MAX_ZIP_RATIO and info.file_size > 1024 * 1024:
                raise ValueError("Security block: suspicious compression ratio (potential zip-bomb) rejected.")

            if lower_entry.endswith((".xml", ".rels")) and info.file_size <= 10 * 1024 * 1024:
                xml_data = zf.read(info.filename)
                if _XXE_RE.search(xml_data):
                    raise ValueError("Security block: XML External Entity / DOCTYPE declaration blocked inside document.")
                if lower_entry.endswith(".rels") and _EXTERNAL_REL_RE.search(xml_data):
                    raise ValueError("Security block: external remote relationship link blocked inside document.")
                if _ACTIVE_SCRIPT_RE.search(xml_data.decode("utf-8", errors="ignore")):
                    raise ValueError("Security block: active script/DDE instruction blocked inside document.")


def validate_upload_payload(filename: str, file_bytes: bytes) -> str:
    """Performs strict pre-parse malware, extension, magic-byte, XXE, and script validation."""
    if not filename or "\x00" in filename:
        raise ValueError("Invalid filename.")
    raw_name = Path(filename.replace("\\", "/")).name
    suffixes = [s.lower() for s in Path(raw_name).suffixes]
    ext = suffixes[-1] if suffixes else ""
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise ValueError(f"Unsupported file format '{ext}'. Upload CSV, TSV, TXT, XLSX, XLS, or DOCX.")
    if any(s in BLOCKED_DOUBLE_EXTENSIONS for s in suffixes[:-1]):
        raise ValueError("Security block: dangerous multi-extension filename rejected.")
    if not file_bytes or len(file_bytes) < 5:
        raise ValueError("Uploaded file is empty.")
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise ValueError("Uploaded file exceeds the 10 MB maximum upload limit.")

    if file_bytes.startswith(_EXEC_MAGIC_PREFIXES):
        raise ValueError("Security block: binary executable or script header detected inside upload.")

    if ext in {".csv", ".tsv", ".txt"}:
        if b"\x00" in file_bytes:
            raise ValueError("Security block: binary null bytes are not allowed inside text/CSV datasets.")
        preview_txt = file_bytes.decode("utf-8", errors="ignore")
        if _ACTIVE_SCRIPT_RE.search(preview_txt):
            raise ValueError("Security block: executable script or HTML malware payload blocked in uploaded text file.")
    elif ext in {".docx", ".xlsx"}:
        _inspect_zip_container(file_bytes, ext)
    elif ext == ".xls":
        # Classic OLE .xls should be rejected if containing macro/VBA streams
        if b"VBA" in file_bytes and b"_VBA_PROJECT" in file_bytes:
            raise ValueError("Security block: VBA macro stream blocked inside legacy Excel file.")

    return sanitize_filename(raw_name)


def get_ws_dir() -> Path:
    ws_id = re.sub(r"[^A-Za-z0-9_-]", "", CURRENT_WS_ID.get() or "default")[:48] or "default"
    if ws_id == "default" and not config.IS_SERVERLESS:
        d = config.UPLOADED_DATA_DIR
    else:
        d = config.UPLOADED_DATA_DIR / "ws" / ws_id
    d.mkdir(parents=True, exist_ok=True)
    return d


def get_registry_path() -> Path:
    return get_ws_dir() / "registry.json"


def _clean_dataframe_columns_and_strings(df: pd.DataFrame) -> pd.DataFrame:
    """Normalizes column names, enforces dimension caps, and sanitizes cell values against injection."""
    if len(df) > MAX_ROWS:
        raise ValueError(f"Dataset exceeds the {MAX_ROWS:,} row limit.")
    if df.shape[1] > MAX_COLS:
        raise ValueError(f"Dataset exceeds the {MAX_COLS} column limit.")

    df = df.copy()
    seen: Dict[str, int] = {}
    new_cols = []
    for idx, col in enumerate(df.columns):
        raw_col = str(col).strip().strip('"').strip("'")
        if _ACTIVE_SCRIPT_RE.search(raw_col):
            raise ValueError("Security block: malicious script detected inside dataset header.")
        name = _HTML_TAG_RE.sub("", re.sub(r"^[=+\-@\t\r]+", "", raw_col)).strip()
        if not name or name.lower().startswith("unnamed:"):
            name = f"Col_{idx + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 0
        new_cols.append(name[:64])
    df.columns = new_cols

    # Drop completely empty rows/columns
    df = df.dropna(how="all").reset_index(drop=True)

    # Attempt numeric coercion on non-numeric (object/string) columns that are genuinely numeric
    for col in df.columns:
        if not pd.api.types.is_numeric_dtype(df[col]):
            df[col] = df[col].apply(_sanitize_cell_value)
            df[col] = df[col].replace({"": np.nan, "nan": np.nan, "None": np.nan, "NA": np.nan, "N/A": np.nan})
            # Check if >= 85% of non-null values convert cleanly to numeric
            non_null = df[col].dropna()
            if len(non_null) > 0:
                converted = pd.to_numeric(non_null, errors="coerce")
                if converted.notna().mean() >= 0.85:
                    df[col] = pd.to_numeric(df[col], errors="coerce")

    return df


def _parse_text_table(raw_text: str) -> pd.DataFrame:
    """Parses CSV, TSV, semicolon, pipe, or whitespace-delimited text into a DataFrame."""
    lines = [ln for ln in raw_text.splitlines() if ln.strip()]
    if not lines:
        raise ValueError("Uploaded text file is empty.")

    sample = "\n".join(lines[:15])
    # 1. Explicit delimiter frequency check on header line
    first = lines[0]
    for delim in [";", "\t", "|", ","]:
        if delim in first and first.count(delim) >= 1:
            try:
                df = pd.read_csv(io.StringIO("\n".join(lines)), sep=delim, engine="python")
                if df.shape[1] >= 2:
                    return df
            except Exception:
                pass

    # 2. Python csv.Sniffer fallback
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        df = pd.read_csv(io.StringIO("\n".join(lines)), sep=dialect.delimiter, engine="python")
        if df.shape[1] >= 2:
            return df
    except Exception:
        pass

    # 3. Multi-space or whitespace separated table
    try:
        df = pd.read_csv(io.StringIO("\n".join(lines)), sep=r"\s{2,}", engine="python")
        if df.shape[1] >= 2:
            return df
    except Exception:
        pass

    try:
        df = pd.read_csv(io.StringIO("\n".join(lines)), sep=r"\s+", engine="python")
        if df.shape[1] >= 2:
            return df
    except Exception:
        pass

    # 4. Fallback single-column delimited lines
    return pd.read_csv(io.StringIO("\n".join(lines)), sep=",", engine="python")


def parse_uploaded_file(
    filename: str,
    file_bytes: bytes,
    sheet_name: Optional[str] = None
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Hardened universal parser supporting .csv, .txt, .xlsx, .xls, and .docx tabular datasets.
    Validates magic headers, zip-bombs, macros, XXE, external links, and active script payloads before parsing.
    """
    safe_name = validate_upload_payload(filename, file_bytes)
    ext = Path(safe_name).suffix.lower()
    extra_meta: Dict[str, Any] = {"file_type": ext.lstrip(".") or "csv", "sheet_names": [], "safe_filename": safe_name}

    if ext in [".csv", ".tsv"]:
        text = None
        for enc in ["utf-8-sig", "utf-8", "cp1252", "latin-1"]:
            try:
                text = file_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            text = file_bytes.decode("utf-8", errors="replace")
        df = _parse_text_table(text)

    elif ext == ".txt":
        text = None
        for enc in ["utf-8-sig", "utf-8", "cp1252", "latin-1"]:
            try:
                text = file_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            text = file_bytes.decode("utf-8", errors="replace")
        df = _parse_text_table(text)

    elif ext in [".xlsx", ".xls"]:
        excel_io = io.BytesIO(file_bytes)
        xl = pd.ExcelFile(excel_io)
        extra_meta["sheet_names"] = xl.sheet_names
        chosen_sheet = sheet_name if sheet_name in xl.sheet_names else xl.sheet_names[0]
        extra_meta["selected_sheet"] = chosen_sheet
        df = xl.parse(chosen_sheet)

    elif ext == ".docx":
        doc_io = io.BytesIO(file_bytes)
        doc = Document(doc_io)
        if doc.tables:
            # Pick the table with the highest cell count
            best_table = max(doc.tables, key=lambda t: len(t.rows) * (len(t.columns) if t.rows else 0))
            rows_data = []
            for row in best_table.rows:
                rows_data.append([cell.text.strip() for cell in row.cells])
            if len(rows_data) < 2:
                raise ValueError("The Word document table must contain a header row and at least 1 data row.")
            df = pd.DataFrame(rows_data[1:], columns=rows_data[0])
            extra_meta["docx_tables_found"] = len(doc.tables)
        else:
            # Fallback: extract non-empty delimited paragraphs from docx
            para_lines = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
            if not para_lines:
                raise ValueError("Word (.docx) document contains neither tables nor structured delimited text.")
            df = _parse_text_table("\n".join(para_lines))

    else:
        raise ValueError(f"Unsupported file format '{ext}'. Upload CSV, TXT, XLSX, XLS, or DOCX.")

    df = _clean_dataframe_columns_and_strings(df)
    if df.empty or df.shape[1] < 2:
        raise ValueError("Parsed dataset is empty or has fewer than 2 columns.")
    if len(df) < 10:
        raise ValueError(f"Dataset contains only {len(df)} rows. Minimum 10 rows required for analytics.")

    return df, extra_meta


INVALID_STUDENT_DATASET_MSG = "The dataset you are trying to upload is not valid. Upload a valid dataset."

_STUDENT_OUTCOME_TOKENS = {
    "g1", "g2", "g3", "grade", "grades", "gradeclass", "gradeid", "finalgrade",
    "gpa", "cgpa", "sgpa", "gradepoint", "lettergrade",
    "mark", "marks", "score", "scores", "examscore", "totalscore", "prevscore",
    "previousscores", "exam", "exams", "test", "tests", "quiz", "mock",
    "midterm", "midsem", "endsem", "sessional", "final", "result", "results",
    "pass", "passed", "fail", "failed", "reappear", "supplementary", "compartment",
    "obt", "obtain", "obtained", "merit", "distinction", "division", "div",
    "percentage", "percent", "pct", "percentile", "rank", "performance",
    "math", "maths", "mathematics", "physics", "chemistry", "biology", "english",
    "portuguese", "science", "history", "geography", "civics", "sociology",
    "psychology", "reading", "writing", "economics", "accountancy", "calculus",
    "algebra", "statistics", "programming", "literature", "hindi", "sanskrit",
    "urdu", "french", "spanish", "german", "computer",
    "assignment", "homework", "coursework", "subject", "subjects", "sub", "subj",
    "total", "sat", "act", "gre", "ielts", "toefl", "jee", "neet",
    "raisedhands", "visitedresources", "visittedresources", "discussion",
    "announcementsview", "announcement",
}

_STUDENT_CONTEXT_TOKENS = {
    "student", "students", "pupil", "scholar", "learner", "roll", "rollno", "rno",
    "sno", "enroll", "enrollment", "enrolled", "admission", "semester", "sem",
    "term", "trimester", "batch", "cohort", "section", "sectionid", "stageid",
    "academic", "acad", "school", "sch", "college", "university", "uni", "campus",
    "classroom", "teacher", "tutor", "tutoring", "coaching", "tuition", "faculty",
    "study", "studied", "studytime", "studyhours", "hoursstudied", "hours", "hrs",
    "attendance", "attend", "att", "absent", "absences", "absence", "present",
    "bunked", "tardy", "failure", "failures", "backlog", "backlogs", "arrears",
    "credits", "credit", "extracurricular", "extracurricularparticipation",
    "schoolsup", "famsup", "parental", "parent", "parentaleducationlevel",
    "medu", "fedu", "mjob", "fjob", "famrel", "sleep", "sleephours", "screentime",
    "motivation", "peer", "mentalhealth", "exercisefrequency", "dietquality",
    "parttimejob", "internetquality", "scholarship", "hostel", "library",
    "curriculum", "curricular", "curricularunits", "approved", "evaluations",
    "syllabus", "lecture", "lab", "practical", "theory", "internal", "external",
    "viva", "thesis", "dropout", "graduate", "graduation", "major", "branch",
    "degree", "course", "courses", "education", "educat", "edu", "qual",
    "learning", "lms", "preparation", "prep", "testprep", "topic", "class",
    "habits", "habit", "parentansweringsurvey", "parentschoolsatisfaction",
    "studentabsencedays", "sample", "question", "papers", "practiced", "nursery",
    "higher", "board", "cbse", "icse", "iq",
}

_NON_STUDENT_DOMAIN_TOKENS = {
    "revenue", "profit", "sales", "invoice", "sku", "unitprice", "discount",
    "shipping", "retail", "ecommerce", "order", "orderid", "customer", "product",
    "loan", "mortgage", "credit", "ticker", "stock", "dividend", "crypto",
    "bitcoin", "forex", "balance", "currency", "transaction", "merchant",
    "bedroom", "bedrooms", "bathroom", "bathrooms", "sqft", "lotarea", "property",
    "rent", "house", "housing", "realty", "zillow", "zipcode",
    "temperature", "humidity", "rainfall", "wind", "windspeed", "dew", "forecast",
    "precipitation", "weather", "barometer", "celsius", "fahrenheit",
    "blood", "insulin", "cholesterol", "glucose", "tumor", "diagnosis", "symptom",
    "heart", "patient", "dosage", "clinic", "hospital", "disease", "bmi",
    "salary", "payroll", "employee", "compensation", "attrition", "overtime",
    "mileage", "horsepower", "engine", "mpg", "chassis", "transmission", "vin",
    "imdb", "boxoffice", "director", "movie", "genre", "episode",
}

_NON_STUDENT_COMPACT_COLS = {
    "creditscore", "moviescore", "customerscore", "riskscore", "houseprice",
    "unitprice", "boxoffice", "orderamount", "totalamount", "salesamount",
    "totalprice", "saleprice", "netsales", "grosssales", "totalrevenue",
    "airquality", "heartrate", "bloodpressure", "testcase", "responsetime",
}

_STEM_STRIP_MIN_LEN = 3

_VAL_PASS_FAIL_TERMS = {
    "pass", "fail", "passed", "failed", "promoted", "detained", "reappear",
    "compartment", "supplementary", "merit", "distinction",
    "first class", "second class", "third class",
    "first division", "second division", "third division",
}

_VAL_EDU_LEVEL_TERMS = {
    "high school", "some high school", "some college",
    "associate's degree", "associates degree",
    "bachelor's degree", "bachelors degree",
    "master's degree", "masters degree",
    "btech", "b.tech", "bca", "mca", "bba", "mba",
    "bsc", "b.sc", "msc", "m.sc", "b.a", "m.a", "b.com", "m.com",
    "phd", "ph.d", "undergraduate", "postgraduate", "diploma",
    "secondary", "higher secondary", "primary", "matric", "intermediate",
    "freshman", "sophomore", "junior", "senior", "cbse", "icse",
}

_VAL_SUBJECT_TERMS = {
    "mathematics", "maths", "math", "physics", "chemistry", "biology",
    "english", "portuguese", "computer science", "computer", "history",
    "geography", "economics", "science", "hindi", "sanskrit", "accountancy",
    "calculus", "algebra", "statistics", "programming", "literature",
    "civics", "sociology", "psychology", "french", "spanish", "german",
}

_VAL_ENROLLMENT_TERMS = {
    "dropout", "enrolled", "graduate", "graduated", "withdrawn",
    "expelled", "probation", "honors", "deans list", "dean's list",
}

_VAL_LETTER_GRADES = {
    "a+", "a", "a-", "b+", "b", "b-", "c+", "c", "c-",
    "d+", "d", "d-", "e", "f", "o", "a1", "a2", "b1", "b2", "c1", "c2", "d1", "d2",
}

_VAL_CURRENCY_RE = re.compile(r"^\s*[\$\u20ac\u00a3\u20b9]\s*\d|^\s*(?:usd|eur|gbp|inr|jpy)\b", re.IGNORECASE)
_VAL_WEATHER_TERMS = {"sunny", "rainy", "cloudy", "overcast", "thunderstorm", "drizzle", "snowy", "foggy", "humid", "partly cloudy"}
_VAL_MOVIE_GENRES = {"action", "comedy", "thriller", "horror", "sci-fi", "romance", "animation", "documentary", "adventure", "fantasy", "drama"}
_VAL_MEDICAL_TERMS = {"benign", "malignant", "diabetic", "non-diabetic", "hypertension", "anemia", "asthma", "pneumonia"}
_VAL_RETAIL_TERMS = {"electronics", "furniture", "office supplies", "apparel", "groceries", "appliances", "footwear", "beverages"}
_VAL_QA_TERMS = {"timeout", "assertionerror", "endpoint", "http", "smoke test", "unit test", "stacktrace", "500", "404"}


def _tokenize_col_name(raw_col: str) -> List[str]:
    """Splits column names on separators and camelCase boundaries into lowercase tokens."""
    expanded = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", str(raw_col or ""))
    tokens = re.findall(r"[a-z0-9]+", expanded.lower())
    out = list(tokens)
    for tok in tokens:
        stem = re.sub(r"\d+$", "", tok)
        if stem and stem != tok and len(stem) >= _STEM_STRIP_MIN_LEN and stem not in out:
            out.append(stem)
    joined = "".join(tokens)
    if joined and joined not in out:
        out.append(joined)
    return out


def _has_score_like_numeric(df: pd.DataFrame, num_cols: List[str]) -> bool:
    """Returns True if at least one non-ID numeric column resembles exam scores/marks/GPA."""
    sample = df.head(500)
    for col in num_cols:
        s = pd.to_numeric(sample[col], errors="coerce").dropna()
        if len(s) < 3 or s.nunique() < 2:
            continue
        # Ignore simple sequential integer IDs (e.g., 1,2,3.. or 101,102,103..)
        if (s == s.round()).all():
            diffs = s.diff().dropna()
            if len(diffs) >= 2 and (diffs == 1).all():
                continue
        if float(s.min()) >= 0.0 and float(s.max()) <= 1000.0:
            return True
    return False


def _inspect_cell_value_signals(df: pd.DataFrame, has_score_numeric: bool) -> Tuple[set, set]:
    """
    Inspects actual row values inside the loaded DataFrame so renamed files or
    abbreviated/generic column headers are classified by their data content.
    """
    sample = df.head(500)
    student_val_signals = set()
    non_student_val_signals = set()

    for col in sample.columns:
        if pd.api.types.is_numeric_dtype(sample[col]):
            continue
        raw_vals = sample[col].dropna().astype(str).str.strip()
        raw_vals = raw_vals[raw_vals != ""]
        if len(raw_vals) < 3:
            continue
        low_vals = raw_vals.str.lower()
        uniq = set(low_vals.unique())
        n_total = len(low_vals)

        # Non-student domain value detectors
        if low_vals.apply(lambda v: bool(_VAL_CURRENCY_RE.search(v))).mean() >= 0.4:
            non_student_val_signals.add("currency_values")
        if len(uniq & _VAL_WEATHER_TERMS) >= 2 and low_vals.isin(_VAL_WEATHER_TERMS).mean() >= 0.5:
            non_student_val_signals.add("weather_values")
        if len(uniq & _VAL_MOVIE_GENRES) >= 3 and low_vals.isin(_VAL_MOVIE_GENRES).mean() >= 0.5:
            non_student_val_signals.add("movie_values")
        if len(uniq & _VAL_MEDICAL_TERMS) >= 2 and low_vals.isin(_VAL_MEDICAL_TERMS).mean() >= 0.5:
            non_student_val_signals.add("medical_values")
        if len(uniq & _VAL_RETAIL_TERMS) >= 2 and low_vals.isin(_VAL_RETAIL_TERMS).mean() >= 0.5:
            non_student_val_signals.add("retail_values")
        if len(uniq & _VAL_QA_TERMS) >= 2:
            non_student_val_signals.add("qa_values")

        # Student / academic value detectors
        if len(uniq & _VAL_PASS_FAIL_TERMS) >= 2 and low_vals.isin(_VAL_PASS_FAIL_TERMS).mean() >= 0.6:
            student_val_signals.add("pass_fail_values")
        if len(uniq & _VAL_EDU_LEVEL_TERMS) >= 2 and low_vals.isin(_VAL_EDU_LEVEL_TERMS).mean() >= 0.5:
            student_val_signals.add("edu_level_values")
        if len(uniq & _VAL_SUBJECT_TERMS) >= 2 and low_vals.isin(_VAL_SUBJECT_TERMS).mean() >= 0.5:
            student_val_signals.add("subject_values")
        if len(uniq & _VAL_ENROLLMENT_TERMS) >= 2 and low_vals.isin(_VAL_ENROLLMENT_TERMS).mean() >= 0.6:
            student_val_signals.add("enrollment_values")

        # Letter grades (avoid confusing clothing sizes S/M/L/XL or L/M/H tiers)
        if n_total >= 5 and len(uniq) >= 3 and low_vals.isin(_VAL_LETTER_GRADES).mean() >= 0.85:
            has_grade_shape = (
                "f" in uniq
                or "d" in uniq
                or any("+" in u or "-" in u for u in uniq)
                or len(uniq) >= 4
            )
            if has_grade_shape:
                student_val_signals.add("letter_grade_values")

        # Kaggle StudentsPerformance test-prep / meal tier pairs when numeric scores exist
        if has_score_numeric and uniq and uniq <= {"free/reduced", "standard"} and len(uniq) == 2:
            student_val_signals.add("school_meal_values")
        if has_score_numeric and uniq and uniq <= {"completed", "none"} and len(uniq) == 2:
            student_val_signals.add("test_prep_values")

    # Avoid accepting software QA pass/fail logs as student results
    if "qa_values" in non_student_val_signals:
        student_val_signals.discard("pass_fail_values")

    return student_val_signals, non_student_val_signals


def validate_student_performance_dataset(df: pd.DataFrame, filename: str = "") -> None:
    """
    Validates strictly from the loaded DataFrame contents (column headers AND actual
    row values) that the dataset represents student academic performance / marks
    prediction data. The filename is deliberately ignored so renamed student datasets
    are accepted and renamed non-student datasets are rejected.
    """
    del filename  # Never decide validity from filename alone
    if df is None or df.empty or df.shape[1] < 2:
        raise ValueError(INVALID_STUDENT_DATASET_MSG)

    # Require at least one numerical column (scores, grades, hours, attendance, etc.)
    num_cols = df.select_dtypes(include=["number"]).columns.tolist()
    if not num_cols:
        raise ValueError(INVALID_STUDENT_DATASET_MSG)

    outcome_hits = set()
    context_hits = set()
    non_student_hits = set()

    for col in df.columns:
        toks = set(_tokenize_col_name(str(col)))
        col_low = re.sub(r"[^a-z0-9]+", "", str(col).lower())
        if col_low in _NON_STUDENT_COMPACT_COLS:
            non_student_hits.add(col_low)
            continue
        outcome_hits.update(toks & _STUDENT_OUTCOME_TOKENS)
        context_hits.update(toks & _STUDENT_CONTEXT_TOKENS)
        non_student_hits.update(toks & _NON_STUDENT_DOMAIN_TOKENS)

    has_score_numeric = _has_score_like_numeric(df, num_cols)
    val_student_hits, val_non_student_hits = _inspect_cell_value_signals(df, has_score_numeric)

    header_student_hits = outcome_hits | context_hits
    total_student_signals = len(header_student_hits) + len(val_student_hits)
    total_non_student_signals = len(non_student_hits) + len(val_non_student_hits)

    # Strong disqualifier: clearly unrelated domain in headers and/or row values
    if total_non_student_signals >= 2 and total_student_signals < 3:
        raise ValueError(INVALID_STUDENT_DATASET_MSG)
    if val_non_student_hits and len(header_student_hits) == 0 and len(val_student_hits) < 2:
        raise ValueError(INVALID_STUDENT_DATASET_MSG)

    # Strong header acceptance (existing rule)
    header_generic_only = (
        len(header_student_hits) == 1
        and ("total" in outcome_hits or "rank" in outcome_hits or "class" in context_hits)
    )
    if (len(outcome_hits) >= 1 or len(context_hits) >= 2) and not header_generic_only:
        return

    # Content/row-value acceptance (for renamed files with generic/abbreviated headers)
    strong_val_signals = val_student_hits & {
        "pass_fail_values",
        "enrollment_values",
        "edu_level_values",
        "subject_values",
        "letter_grade_values",
    }
    if len(val_student_hits) >= 2:
        return
    if val_student_hits and len(header_student_hits) >= 1:
        return
    if strong_val_signals and has_score_numeric:
        return

    raise ValueError(INVALID_STUDENT_DATASET_MSG)


def infer_default_target_config(df: pd.DataFrame) -> Dict[str, Any]:
    """Automatically selects the target column, classification cutoff, and leakage exclusions."""
    cols = list(df.columns)
    preferred_names = [
        "exam_score",
        "performance index",
        "gpa",
        "g3",
        "final_grade",
        "math score",
        "total_score",
        "cumulative_gpa",
        "score",
        "grade",
        "target",
        "label",
        "outcome",
        "result",
        "passed",
        "status",
        "class",
    ]

    target_col = cols[-1]
    for p in preferred_names:
        for c in cols:
            if c.lower().strip() == p:
                target_col = c
                break
        else:
            continue
        break

    # Exclude ID-like, date/text, constant, high-cardinality text, or derived leakage columns
    excluded = []
    exact_id_cols = {
        "id",
        "studentid",
        "student_id",
        "student_name",
        "name",
        "roll",
        "roll_no",
        "register_number",
        "enrollment_number",
        "admission_date",
        "data_entry_date",
        "previous_scores_semester_wise",
        "cumulative_gpa",
        "passed",
    }
    if target_col.lower().strip() == "gpa":
        exact_id_cols.add("gradeclass")

    target_is_num = pd.api.types.is_numeric_dtype(df[target_col])
    for c in cols:
        if c == target_col:
            continue
        cl = c.lower().strip()
        is_num = pd.api.types.is_numeric_dtype(df[c])
        nunique = int(df[c].nunique(dropna=True))
        is_perfect_leak = False
        if target_is_num and is_num and nunique > 2:
            pair = df[[c, target_col]].dropna()
            if len(pair) > 5 and abs(float(pair[c].corr(pair[target_col]))) >= 0.999:
                is_perfect_leak = True
        if (
            cl in exact_id_cols
            or cl.endswith("_id")
            or (cl.endswith("id") and nunique > len(df) * 0.5)
            or cl.endswith("_date")
            or cl.endswith("_number")
            or nunique <= 1
            or (not is_num and nunique > 25)
            or is_perfect_leak
        ):
            excluded.append(c)

    # Determine target type & cutoff
    is_num = pd.api.types.is_numeric_dtype(df[target_col])
    if is_num:
        s = df[target_col].dropna()
        nunique = int(s.nunique())
        if target_col == "G3":
            cutoff = 10.0
            target_type = "numeric"
        elif target_col in ("Exam_Score", "math score"):
            cutoff = 65.0
            target_type = "numeric"
        elif target_col == "Performance Index":
            cutoff = 55.0
            target_type = "numeric"
        elif target_col == "GPA":
            cutoff = 2.0
            target_type = "numeric"
        elif nunique == 2 and set(s.unique()).issubset({0, 1, 0.0, 1.0}):
            cutoff = 0.5
            target_type = "binary"
        else:
            cutoff = round(float(s.median()), 2)
            target_type = "numeric"
        positive_label = f">= {cutoff}"
    else:
        vals = df[target_col].dropna().astype(str).unique().tolist()
        pos_candidates = ["pass", "passed", "yes", "1", "true", "approved", "good", "high", "h", "success"]
        positive_label = str(vals[0]) if vals else "1"
        for v in vals:
            if v.lower() in pos_candidates:
                positive_label = v
                break
        cutoff = 0.5
        target_type = "categorical"

    return {
        "target_col": target_col,
        "target_type": target_type,
        "cutoff": cutoff,
        "positive_label": positive_label,
        "excluded_cols": excluded,
    }


_REG_LOCK = threading.Lock()


def _atomic_write_json(target_path: Path, data: Dict[str, Any]) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.with_name(f".{target_path.name}.{uuid.uuid4().hex[:8]}.tmp")
    tmp_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    os.replace(tmp_path, target_path)


def _load_registry() -> Dict[str, Any]:
    reg_path = get_registry_path()
    if not reg_path.exists():
        return {"datasets": {}}
    try:
        return json.loads(reg_path.read_text(encoding="utf-8"))
    except Exception:
        return {"datasets": {}}


def _save_registry(reg: Dict[str, Any]) -> None:
    _atomic_write_json(get_registry_path(), reg)


def _validate_safe_dataset_id(ds_id: str) -> str:
    """Strictly validates custom dataset IDs to prevent path traversal (CWE-22)."""
    clean = str(ds_id or "").strip()
    if not clean or ".." in clean or "/" in clean or "\\" in clean or "\x00" in clean:
        raise ValueError("Invalid dataset identifier: path traversal characters are blocked.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", clean):
        raise ValueError("Invalid dataset identifier: only letters, numbers, '-' and '_' are allowed.")
    return clean


def _resolve_workspace_csv_path(ws_dir: Path, ds_id: str) -> Path:
    safe_id = _validate_safe_dataset_id(ds_id)
    base_resolved = ws_dir.resolve()
    target = (ws_dir / f"{safe_id}.csv").resolve()
    if not target.is_relative_to(base_resolved):
        raise ValueError("Security block: resolved dataset path escapes workspace directory.")
    return target


def register_uploaded_dataset(
    name: str,
    filename: str,
    df: pd.DataFrame,
    file_type: str,
    ds_id: Optional[str] = None,
    override_cfg: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Saves an uploaded dataframe to workspace directory and records metadata in registry.json."""
    ws_dir = get_ws_dir()
    ds_id = _validate_safe_dataset_id(ds_id) if ds_id else ("ds_" + uuid.uuid4().hex[:8])
    csv_path = _resolve_workspace_csv_path(ws_dir, ds_id)
    df.to_csv(csv_path, index=False)

    t_cfg = infer_default_target_config(df)
    if override_cfg:
        for k in ["target_col", "target_type", "cutoff", "positive_label", "excluded_cols"]:
            if k in override_cfg and override_cfg[k] is not None:
                t_cfg[k] = override_cfg[k]

    entry = {
        "id": ds_id,
        "name": name.strip() or Path(filename).stem,
        "filename": filename,
        "file_type": file_type,
        "path": str(csv_path),
        "rows": int(len(df)),
        "columns": int(df.shape[1]),
        "column_names": list(df.columns),
        "is_builtin": False,
        "is_cleaned": bool(override_cfg.get("is_cleaned", False)) if override_cfg else False,
        "created_at": datetime.now().isoformat(),
        **t_cfg,
    }

    with _REG_LOCK:
        reg = _load_registry()
        reg["datasets"][ds_id] = entry
        _save_registry(reg)
    return entry


KAGGLE_META_READONLY_PATH = config.KAGGLE_DATA_DIR / "kaggle_meta.json"
KAGGLE_DISPLAY_NAMES = {
    "StudentPerformanceFactors": "StudentPerformanceFactors",
    "Student_Performance": "Student_Performance",
    "Student_performance_data _": "Student_performance_data",
    "student_habits_performance": "student_habits_performance",
    "StudentsPerformance": "StudentsPerformance",
    "xAPI-Edu-Data": "xAPI-Edu-Data",
}


def _safe_slug(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]+", "_", name.strip()).strip("_")


def _get_kaggle_meta_writable_path() -> Path:
    if config.IS_SERVERLESS:
        return get_ws_dir() / "kaggle_meta.json"
    return KAGGLE_META_READONLY_PATH


def _load_kaggle_meta() -> Dict[str, Any]:
    w_path = _get_kaggle_meta_writable_path()
    base_data: Dict[str, Any] = {}
    if KAGGLE_META_READONLY_PATH.exists():
        try:
            base_data = json.loads(KAGGLE_META_READONLY_PATH.read_text(encoding="utf-8"))
        except Exception:
            base_data = {}
    if w_path != KAGGLE_META_READONLY_PATH and w_path.exists():
        try:
            overlay = json.loads(w_path.read_text(encoding="utf-8"))
            base_data.update(overlay)
        except Exception:
            pass
    return base_data


def _save_kaggle_meta(meta: Dict[str, Any]) -> None:
    target_path = _get_kaggle_meta_writable_path()
    try:
        with _REG_LOCK:
            _atomic_write_json(target_path, meta)
    except OSError:
        pass


def list_kaggle_datasets() -> List[Dict[str, Any]]:
    """Auto-discovers and caches metadata for CSV/XLSX datasets inside Kaggle_Datasets/."""
    if not config.KAGGLE_DATA_DIR.exists():
        return []
    meta_store = _load_kaggle_meta()
    changed = False
    items: List[Dict[str, Any]] = []

    files = sorted(
        [f for f in config.KAGGLE_DATA_DIR.iterdir() if f.is_file() and f.suffix.lower() in {".csv", ".tsv", ".xlsx", ".xls"}],
        key=lambda p: p.name.lower()
    )

    for f in files:
        ds_id = f"kaggle_{_safe_slug(f.stem)}"
        cached = meta_store.get(ds_id)
        if not cached or cached.get("filename") != f.name:
            try:
                raw_bytes = f.read_bytes()
                df, _ = parse_uploaded_file(f.name, raw_bytes)
                t_cfg = infer_default_target_config(df)
                cached = {
                    "id": ds_id,
                    "name": KAGGLE_DISPLAY_NAMES.get(f.stem, _safe_slug(f.stem)),
                    "filename": f.name,
                    "file_type": "kaggle csv",
                    "source": "Kaggle_Datasets",
                    "path": str(f),
                    "rows": int(len(df)),
                    "columns": int(df.shape[1]),
                    "column_names": list(df.columns),
                    "is_builtin": False,
                    "is_kaggle": True,
                    "is_cleaned": False,
                    **t_cfg,
                }
                meta_store[ds_id] = cached
                changed = True
            except Exception:
                continue
        else:
            cached = dict(cached)
            cached["path"] = str(f)
        items.append(cached)

    if changed:
        _save_kaggle_meta(meta_store)
    return items


def update_registered_dataset(ds_id: str, updates: Dict[str, Any], df: Optional[pd.DataFrame] = None) -> Optional[Dict[str, Any]]:
    if ds_id.startswith("kaggle_"):
        meta_store = _load_kaggle_meta()
        if ds_id not in meta_store:
            list_kaggle_datasets()
            meta_store = _load_kaggle_meta()
        if ds_id not in meta_store:
            return None
        meta_store[ds_id].update(updates)
        _save_kaggle_meta(meta_store)
        return meta_store[ds_id]

    with _REG_LOCK:
        reg = _load_registry()
        if ds_id not in reg["datasets"]:
            return None
        reg["datasets"][ds_id].update(updates)
        if df is not None:
            ws_dir = get_ws_dir()
            csv_path = Path(reg["datasets"][ds_id]["path"]).resolve()
            if not csv_path.is_relative_to(ws_dir.resolve()):
                raise ValueError("Security block: dataset path escapes workspace directory.")
            df.to_csv(csv_path, index=False)
            reg["datasets"][ds_id]["rows"] = int(len(df))
            reg["datasets"][ds_id]["columns"] = int(df.shape[1])
            reg["datasets"][ds_id]["column_names"] = list(df.columns)
        _save_registry(reg)
        return reg["datasets"][ds_id]


def delete_registered_dataset(ds_id: str) -> bool:
    if ds_id.startswith("kaggle_"):
        return False
    try:
        ds_id = _validate_safe_dataset_id(ds_id)
    except ValueError:
        return False
    with _REG_LOCK:
        reg = _load_registry()
        if ds_id not in reg["datasets"]:
            return False
        entry = reg["datasets"].pop(ds_id)
        try:
            ws_dir = get_ws_dir().resolve()
            p = Path(entry["path"]).resolve()
            if p.is_relative_to(ws_dir) and p.exists():
                p.unlink()
        except Exception:
            pass
        _save_registry(reg)
    return True


def list_all_datasets() -> List[Dict[str, Any]]:
    """Lists built-in cohorts, Kaggle_Datasets files, and persistent uploads with trained status."""
    trained_map = get_trained_status_map()
    builtins = [
        {
            "id": "Mathematics",
            "name": "Mathematics",
            "filename": "student-mat.csv",
            "file_type": "csv",
            "source": "data",
            "rows": 395,
            "columns": 33,
            "is_builtin": True,
            "target_col": "G3",
            "target_type": "numeric",
            "cutoff": 10.0,
            "positive_label": ">= 10",
            "excluded_cols": ["G1", "G2"],
        },
        {
            "id": "Portuguese",
            "name": "Portuguese",
            "filename": "student-por.csv",
            "file_type": "csv",
            "source": "data",
            "rows": 649,
            "columns": 33,
            "is_builtin": True,
            "target_col": "G3",
            "target_type": "numeric",
            "cutoff": 10.0,
            "positive_label": ">= 10",
            "excluded_cols": ["G1", "G2"],
        }
    ]
    kaggle_items = list_kaggle_datasets()
    reg = _load_registry()
    uploaded = [dict(v) for v in reg.get("datasets", {}).values()]
    all_items = builtins + kaggle_items + uploaded
    for item in all_items:
        t_info = trained_map.get(item["id"])
        item["is_trained"] = bool(t_info)
        item["trained_at"] = t_info.get("trained_at") if t_info else None
    return all_items


def load_registered_dataset(ds_id: str) -> Tuple[Optional[pd.DataFrame], Optional[Dict[str, Any]], Optional[str]]:
    if ds_id.startswith("kaggle_"):
        kaggle_items = {item["id"]: item for item in list_kaggle_datasets()}
        if ds_id not in kaggle_items:
            return None, None, f"Kaggle dataset '{ds_id}' not found."
        meta = kaggle_items[ds_id]
        csv_path = Path(meta["path"])
        if not csv_path.exists():
            return None, None, f"Dataset file missing at {csv_path}"
        df = pd.read_csv(csv_path)
        df = _clean_dataframe_columns_and_strings(df)
        return df, meta, None

    try:
        ds_id = _validate_safe_dataset_id(ds_id)
    except ValueError:
        return None, None, "Invalid dataset identifier."
    reg = _load_registry()
    if ds_id not in reg.get("datasets", {}):
        return None, None, f"Dataset ID '{ds_id}' not found."
    meta = reg["datasets"][ds_id]
    ws_dir = get_ws_dir().resolve()
    csv_path = Path(meta["path"]).resolve()
    if not csv_path.is_relative_to(ws_dir):
        return None, None, "Security block: dataset path escapes workspace directory."
    if not csv_path.exists():
        return None, None, f"Saved dataset file missing at {csv_path}"
    df = pd.read_csv(csv_path)
    df = _clean_dataframe_columns_and_strings(df)
    return df, meta, None


def prepare_modeling_dataframe(
    df: pd.DataFrame,
    target_col: str = "G3",
    cutoff: float = 10.0,
    positive_label: Optional[str] = None,
    excluded_cols: Optional[List[str]] = None
) -> Tuple[pd.DataFrame, List[str], str, str, bool]:
    """
    Prepares a DataFrame for Regression and Binary Classification without target leakage.
    Returns: (prepared_df, valid_features, reg_target_col, clf_target_col, regression_supported)
    """
    work_df = df.copy()
    if target_col not in work_df.columns:
        target_col = list(work_df.columns)[-1]

    excl = set(excluded_cols or [])
    excl.add(target_col)
    excl.add("passed")
    excl.add("_ml_target_binary")
    excl.add("_ml_target_reg")

    is_numeric = pd.api.types.is_numeric_dtype(work_df[target_col])
    if is_numeric:
        work_df["_ml_target_reg"] = pd.to_numeric(work_df[target_col], errors="coerce")
        work_df = work_df.dropna(subset=["_ml_target_reg"]).copy()
        work_df["_ml_target_binary"] = (work_df["_ml_target_reg"] >= float(cutoff)).astype(int)
        reg_supported = int(work_df["_ml_target_reg"].nunique()) > 2
    else:
        work_df = work_df.dropna(subset=[target_col]).copy()
        vals = work_df[target_col].astype(str)
        pos = str(positive_label) if positive_label else str(vals.mode().iloc[0])
        work_df["_ml_target_binary"] = (vals == pos).astype(int)
        # Numeric encoding fallback for binary regression if requested
        work_df["_ml_target_reg"] = work_df["_ml_target_binary"].astype(float)
        reg_supported = False

    # Ensure both binary classes exist; otherwise split at median if numeric
    if work_df["_ml_target_binary"].nunique() < 2 and is_numeric:
        med = float(work_df["_ml_target_reg"].median())
        work_df["_ml_target_binary"] = (work_df["_ml_target_reg"] > med).astype(int)

    valid_features = [c for c in df.columns if c not in excl and not work_df[c].isnull().all()]

    reg_target = "G3" if target_col == "G3" else "_ml_target_reg"
    clf_target = "_ml_target_binary"

    return work_df, valid_features, reg_target, clf_target, reg_supported


def get_dynamic_input_schema(df: pd.DataFrame, features: List[str]) -> List[Dict[str, Any]]:
    """Extracts schema descriptors so the UI can dynamically render input forms for any dataset."""
    schema = []
    for col in features:
        if col not in df.columns:
            continue
        s = df[col].dropna()
        if pd.api.types.is_numeric_dtype(df[col]) and not s.empty:
            schema.append({
                "name": col,
                "kind": "numeric",
                "min": round(float(s.min()), 2),
                "max": round(float(s.max()), 2),
                "default": round(float(s.median()), 2),
                "step": 1 if pd.api.types.is_integer_dtype(df[col]) else 0.1
            })
        else:
            options = [str(v) for v in s.unique()[:30]] if not s.empty else ["N/A"]
            default_val = str(s.mode().iloc[0]) if not s.empty else options[0]
            schema.append({
                "name": col,
                "kind": "categorical",
                "options": options,
                "default": default_val
            })
    return schema
