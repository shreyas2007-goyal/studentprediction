"""
Universal Multi-Format Dataset Manager (.csv, .txt, .xlsx, .xls, .docx).
Handles parsing, registry persistence, dynamic schema extraction, target mapping,
and generic dashboard/radar analytics for any tabular dataset.
"""
import contextvars
import csv
import io
import json
import re
import uuid
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, List, Optional, Tuple

import numpy as np
import pandas as pd
from docx import Document

import config
from modules.model_store import get_trained_status_map

CURRENT_WS_ID: contextvars.ContextVar[str] = contextvars.ContextVar("ws_id", default="default")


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
    """Normalizes column names and strips whitespace/quotes from string cells."""
    df = df.copy()
    # Clean header names and ensure uniqueness
    seen: Dict[str, int] = {}
    new_cols = []
    for idx, col in enumerate(df.columns):
        name = str(col).strip().strip('"').strip("'")
        if not name or name.lower().startswith("unnamed:"):
            name = f"Col_{idx + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 0
        new_cols.append(name)
    df.columns = new_cols

    # Drop completely empty rows/columns
    df = df.dropna(how="all").reset_index(drop=True)

    # Attempt numeric coercion on non-numeric (object/string) columns that are genuinely numeric
    for col in df.columns:
        if not pd.api.types.is_numeric_dtype(df[col]):
            df[col] = df[col].apply(
                lambda x: x.strip().strip('"').strip("'") if isinstance(x, str) else x
            )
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
    Universal parser supporting .csv, .txt, .xlsx, .xls, and .docx tabular datasets.
    """
    ext = Path(filename).suffix.lower()
    extra_meta: Dict[str, Any] = {"file_type": ext.lstrip(".") or "csv", "sheet_names": []}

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


def _load_registry() -> Dict[str, Any]:
    reg_path = get_registry_path()
    if not reg_path.exists():
        return {"datasets": {}}
    try:
        return json.loads(reg_path.read_text(encoding="utf-8"))
    except Exception:
        return {"datasets": {}}


def _save_registry(reg: Dict[str, Any]) -> None:
    reg_path = get_registry_path()
    reg_path.parent.mkdir(parents=True, exist_ok=True)
    reg_path.write_text(json.dumps(reg, indent=2), encoding="utf-8")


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
    ds_id = ds_id or ("ds_" + uuid.uuid4().hex[:8])
    csv_path = ws_dir / f"{ds_id}.csv"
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
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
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

    reg = _load_registry()
    if ds_id not in reg["datasets"]:
        return None
    reg["datasets"][ds_id].update(updates)
    if df is not None:
        csv_path = Path(reg["datasets"][ds_id]["path"])
        df.to_csv(csv_path, index=False)
        reg["datasets"][ds_id]["rows"] = int(len(df))
        reg["datasets"][ds_id]["columns"] = int(df.shape[1])
        reg["datasets"][ds_id]["column_names"] = list(df.columns)
    _save_registry(reg)
    return reg["datasets"][ds_id]


def delete_registered_dataset(ds_id: str) -> bool:
    if ds_id.startswith("kaggle_"):
        return False
    reg = _load_registry()
    if ds_id not in reg["datasets"]:
        return False
    entry = reg["datasets"].pop(ds_id)
    try:
        p = Path(entry["path"])
        if p.exists():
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

    reg = _load_registry()
    if ds_id not in reg.get("datasets", {}):
        return None, None, f"Dataset ID '{ds_id}' not found."
    meta = reg["datasets"][ds_id]
    csv_path = Path(meta["path"])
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
