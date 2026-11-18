"""
Data loading, parsing, and dataset comparison module.
"""
import io
from pathlib import Path
from typing import Dict, Any, Optional, Tuple
import pandas as pd
import config
from utils.validation import validate_dataset_schema

_DATASET_CACHE: Dict[str, pd.DataFrame] = {}


def detect_delimiter(file_or_path) -> str:
    """Detects whether file is semicolon, comma, or tab delimited."""
    try:
        if isinstance(file_or_path, (str, Path)):
            with open(file_or_path, "r", encoding="utf-8", errors="replace") as f:
                header = f.readline()
        else:
            # Bytes or StringIO
            pos = file_or_path.tell()
            header = file_or_path.readline()
            if isinstance(header, bytes):
                header = header.decode("utf-8", errors="replace")
            file_or_path.seek(pos)
            
        if ";" in header and header.count(";") > header.count(","):
            return ";"
        elif "\t" in header and header.count("\t") > header.count(","):
            return "\t"
        return ","
    except Exception:
        return ";"


def load_csv_file(file_path_or_buffer) -> pd.DataFrame:
    """
    Robust CSV loader that auto-detects delimiter and creates the binary 'passed' target column.
    """
    delimiter = detect_delimiter(file_path_or_buffer)
    try:
        df = pd.read_csv(file_path_or_buffer, sep=delimiter, quotechar='"')
    except Exception:
        # Fallback to python engine
        if hasattr(file_path_or_buffer, "seek"):
            file_path_or_buffer.seek(0)
        df = pd.read_csv(file_path_or_buffer, sep=None, engine="python")
        
    # Clean string column whitespace and quotes
    str_cols = df.select_dtypes(include=["object", "string"]).columns
    if len(str_cols) == 0:
        str_cols = [c for c in df.columns if pd.api.types.is_string_dtype(df[c])]
    for col in str_cols:
        df[col] = df[col].astype(str).str.strip().str.strip('"').str.strip("'")
        
    # If G3 is present, ensure binary target 'passed' exists
    if "G3" in df.columns:
        df["G3"] = pd.to_numeric(df["G3"], errors="coerce").fillna(0).astype(int)
        df["passed"] = (df["G3"] >= config.ACADEMIC_PASS_THRESHOLD).astype(int)
        
    if "G1" in df.columns:
        df["G1"] = pd.to_numeric(df["G1"], errors="coerce").fillna(0).astype(int)
    if "G2" in df.columns:
        df["G2"] = pd.to_numeric(df["G2"], errors="coerce").fillna(0).astype(int)
        
    return df


def load_dataset(dataset_name: str, uploaded_file=None) -> Tuple[Optional[pd.DataFrame], Optional[str]]:
    """
    Loads dataset by selection name:
    - 'Mathematics' -> student-mat.csv
    - 'Portuguese' -> student-por.csv
    - 'Custom' -> uploaded_file
    """
    try:
        if dataset_name == "Mathematics":
            if not config.STUDENT_MAT_PATH.exists():
                return None, f"File {config.STUDENT_MAT_PATH} not found on disk."
            df = load_csv_file(config.STUDENT_MAT_PATH)
            return df, None
            
        elif dataset_name == "Portuguese":
            if not config.STUDENT_POR_PATH.exists():
                return None, f"File {config.STUDENT_POR_PATH} not found on disk."
            df = load_csv_file(config.STUDENT_POR_PATH)
            return df, None
            
        elif dataset_name == "Custom":
            if uploaded_file is None:
                return None, "No custom dataset uploaded yet."
            df = load_csv_file(uploaded_file)
            is_valid, errors, warnings, _ = validate_dataset_schema(df)
            if not is_valid:
                return None, f"Custom dataset schema errors: {'; '.join(errors)}"
            return df, None
        else:
            return None, f"Unknown dataset choice: {dataset_name}"
    except Exception as e:
        return None, f"Failed to load dataset {dataset_name}: {str(e)}"


def get_dataset_metadata(df: pd.DataFrame) -> Dict[str, Any]:
    """Generates structural metadata, data types, missing values, and column summaries."""
    if df is None or df.empty:
        return {}
        
    num_cols = df.select_dtypes(include=["number"]).columns.tolist()
    cat_cols = df.select_dtypes(exclude=["number"]).columns.tolist()
    
    col_info = []
    for col in df.columns:
        col_type = str(df[col].dtype)
        null_count = int(df[col].isnull().sum())
        null_pct = round((null_count / len(df)) * 100, 2)
        n_unique = int(df[col].nunique())
        sample_vals = ", ".join(map(str, df[col].dropna().unique()[:4]))
        description = config.FEATURE_DESCRIPTIONS.get(col, "Custom user feature")
        
        col_info.append({
            "Column Name": col,
            "Type": col_type,
            "Null Count": null_count,
            "Null %": f"{null_pct}%",
            "Unique Values": n_unique,
            "Sample Values": sample_vals,
            "Description": description,
        })
        
    return {
        "total_rows": len(df),
        "total_columns": len(df.columns),
        "numerical_column_count": len(num_cols),
        "categorical_column_count": len(cat_cols),
        "numerical_columns": num_cols,
        "categorical_columns": cat_cols,
        "total_missing_cells": int(df.isnull().sum().sum()),
        "duplicate_rows": int(df.duplicated().sum()),
        "column_details_df": pd.DataFrame(col_info),
    }


def compare_datasets(mat_df: pd.DataFrame, por_df: pd.DataFrame) -> pd.DataFrame:
    """
    Computes rigorous side-by-side comparison between Mathematics and Portuguese datasets
    across academic, demographic, and behavioral metrics.
    """
    rows = []
    
    # 1. Dimensions
    rows.append({"Metric": "Total Students (Sample Size)", "Mathematics (student-mat)": f"{len(mat_df)}", "Portuguese (student-por)": f"{len(por_df)}", "Difference / Note": f"{len(por_df) - len(mat_df):+d} records in Portuguese"})
    
    # 2. Final Grade (G3)
    mat_g3_mean = mat_df["G3"].mean()
    por_g3_mean = por_df["G3"].mean()
    mat_g3_std = mat_df["G3"].std()
    por_g3_std = por_df["G3"].std()
    rows.append({"Metric": "Final Grade Mean (G3)", "Mathematics (student-mat)": f"{mat_g3_mean:.2f} ± {mat_g3_std:.2f}", "Portuguese (student-por)": f"{por_g3_mean:.2f} ± {por_g3_std:.2f}", "Difference / Note": f"Por is {por_g3_mean - mat_g3_mean:+.2f} points higher"})
    
    # 3. Final Grade Median & IQR
    rows.append({"Metric": "Final Grade Median (IQR)", "Mathematics (student-mat)": f"{mat_df['G3'].median():.1f} ({mat_df['G3'].quantile(0.25):.1f} - {mat_df['G3'].quantile(0.75):.1f})", "Portuguese (student-por)": f"{por_df['G3'].median():.1f} ({por_df['G3'].quantile(0.25):.1f} - {por_df['G3'].quantile(0.75):.1f})", "Difference / Note": "Grade distribution shift"})
    
    # 4. Pass Rate (G3 >= 10)
    mat_pass_pct = (mat_df["G3"] >= 10).mean() * 100
    por_pass_pct = (por_df["G3"] >= 10).mean() * 100
    rows.append({"Metric": "Academic Pass Rate (G3 ≥ 10)", "Mathematics (student-mat)": f"{mat_pass_pct:.1f}% ({int((mat_df['G3'] >= 10).sum())} students)", "Portuguese (student-por)": f"{por_pass_pct:.1f}% ({int((por_df['G3'] >= 10).sum())} students)", "Difference / Note": f"Por has {por_pass_pct - mat_pass_pct:+.1f}% higher pass rate"})
    
    # 5. Fail Rate (G3 < 10)
    mat_fail_pct = (mat_df["G3"] < 10).mean() * 100
    por_fail_pct = (por_df["G3"] < 10).mean() * 100
    rows.append({"Metric": "Academic Fail Rate (G3 < 10)", "Mathematics (student-mat)": f"{mat_fail_pct:.1f}% ({int((mat_df['G3'] < 10).sum())} students)", "Portuguese (student-por)": f"{por_fail_pct:.1f}% ({int((por_df['G3'] < 10).sum())} students)", "Difference / Note": "Math has much higher failure risk"})
    
    # 6. Absences
    rows.append({"Metric": "Average Absences", "Mathematics (student-mat)": f"{mat_df['absences'].mean():.2f} days (max {mat_df['absences'].max()})", "Portuguese (student-por)": f"{por_df['absences'].mean():.2f} days (max {por_df['absences'].max()})", "Difference / Note": f"Math has {mat_df['absences'].mean() - por_df['absences'].mean():+.2f} more absences"})
    
    # 7. Past Failures
    rows.append({"Metric": "Average Past Failures", "Mathematics (student-mat)": f"{mat_df['failures'].mean():.2f}", "Portuguese (student-por)": f"{por_df['failures'].mean():.2f}", "Difference / Note": f"Math has {mat_df['failures'].mean() - por_df['failures'].mean():+.2f} higher past failures"})
    
    # 8. Weekly Study Time
    rows.append({"Metric": "Average Study Time Scale (1-4)", "Mathematics (student-mat)": f"{mat_df['studytime'].mean():.2f}", "Portuguese (student-por)": f"{por_df['studytime'].mean():.2f}", "Difference / Note": "Comparable study duration"})
    
    # 9. Extra Paid Classes
    mat_paid_pct = (mat_df["paid"] == "yes").mean() * 100
    por_paid_pct = (por_df["paid"] == "yes").mean() * 100
    rows.append({"Metric": "Extra Paid Classes ('yes')", "Mathematics (student-mat)": f"{mat_paid_pct:.1f}%", "Portuguese (student-por)": f"{por_paid_pct:.1f}%", "Difference / Note": f"Math students take far more private tutoring ({mat_paid_pct - por_paid_pct:+.1f}%)"})
    
    # 10. School Breakdown
    mat_gp = (mat_df["school"] == "GP").mean() * 100
    por_gp = (por_df["school"] == "GP").mean() * 100
    rows.append({"Metric": "School Representation (GP vs MS)", "Mathematics (student-mat)": f"GP: {mat_gp:.1f}%, MS: {100-mat_gp:.1f}%", "Portuguese (student-por)": f"GP: {por_gp:.1f}%, MS: {100-por_gp:.1f}%", "Difference / Note": "Both dominated by Gabriel Pereira"})
    
    return pd.DataFrame(rows)
