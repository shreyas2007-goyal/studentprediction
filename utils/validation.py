"""
Validation utilities for dataset schemas and user prediction inputs.
"""
from typing import Dict, Any, Tuple, List
import pandas as pd
import config

REQUIRED_UCI_COLUMNS = [
    "school", "sex", "age", "address", "famsize", "Pstatus", "Medu", "Fedu",
    "Mjob", "Fjob", "reason", "guardian", "traveltime", "studytime", "failures",
    "schoolsup", "famsup", "paid", "activities", "nursery", "higher", "internet",
    "romantic", "famrel", "freetime", "goout", "Dalc", "Walc", "health", "absences",
    "G1", "G2", "G3"
]

NUMERICAL_RANGES = {
    "age": (15, 25),
    "Medu": (0, 4),
    "Fedu": (0, 4),
    "traveltime": (1, 4),
    "studytime": (1, 4),
    "failures": (0, 4),
    "famrel": (1, 5),
    "freetime": (1, 5),
    "goout": (1, 5),
    "Dalc": (1, 5),
    "Walc": (1, 5),
    "health": (1, 5),
    "absences": (0, 93),
    "G1": (0, 20),
    "G2": (0, 20),
    "G3": (0, 20),
}

CATEGORICAL_ALLOWED_VALUES = {
    "school": ["GP", "MS"],
    "sex": ["F", "M"],
    "address": ["U", "R"],
    "famsize": ["LE3", "GT3"],
    "Pstatus": ["T", "A"],
    "Mjob": ["teacher", "health", "services", "at_home", "other"],
    "Fjob": ["teacher", "health", "services", "at_home", "other"],
    "reason": ["home", "reputation", "course", "other"],
    "guardian": ["mother", "father", "other"],
    "schoolsup": ["yes", "no"],
    "famsup": ["yes", "no"],
    "paid": ["yes", "no"],
    "activities": ["yes", "no"],
    "nursery": ["yes", "no"],
    "higher": ["yes", "no"],
    "internet": ["yes", "no"],
    "romantic": ["yes", "no"],
}


def validate_dataset_schema(df: pd.DataFrame) -> Tuple[bool, List[str], List[str], Dict[str, Any]]:
    """
    Validates an uploaded or selected dataset against expected student performance schemas.
    
    Returns:
        (is_valid, errors, warnings, metadata)
    """
    errors = []
    warnings = []
    
    if df is None or df.empty:
        return False, ["The dataset is completely empty."], [], {}
    
    current_cols = set(df.columns)
    missing_required = [col for col in REQUIRED_UCI_COLUMNS if col not in current_cols]
    
    # Check if target is present
    has_target = "G3" in current_cols
    if not has_target:
        errors.append("Missing required target column 'G3' (final grade).")
    
    # Check missing essential predictors
    if missing_required:
        missing_core = [col for col in missing_required if col != "G3"]
        if len(missing_core) > 10:
            errors.append(f"The dataset lacks {len(missing_core)} standard features. Found columns: {list(df.columns[:5])}...")
        else:
            warnings.append(f"Missing optional/standard features: {', '.join(missing_core)}")
            
    # Check row count
    if len(df) < 20:
        errors.append(f"Dataset has only {len(df)} rows. A minimum of 20 samples is required for statistical modeling.")
        
    # Check for empty/all-null columns
    null_counts = df.isnull().sum()
    all_null_cols = null_counts[null_counts == len(df)].index.tolist()
    if all_null_cols:
        warnings.append(f"Columns completely empty: {', '.join(all_null_cols)}")
        
    metadata = {
        "rows": len(df),
        "columns": len(df.columns),
        "has_target": has_target,
        "missing_cols": missing_required,
        "null_cells": int(df.isnull().sum().sum()),
        "duplicate_rows": int(df.duplicated().sum()),
        "numerical_columns": [c for c in df.select_dtypes(include=["number"]).columns],
        "categorical_columns": [c for c in df.select_dtypes(exclude=["number"]).columns],
    }
    
    is_valid = len(errors) == 0
    return is_valid, errors, warnings, metadata


def validate_student_inputs(inputs: Dict[str, Any], mode: str = "early_warning") -> Tuple[bool, Dict[str, str], Dict[str, Any]]:
    """
    Validates manual inputs entered for an individual student prediction.
    
    Returns:
        (is_valid, field_errors, sanitized_inputs)
    """
    field_errors = {}
    sanitized = {}
    
    required_fields = list(config.EARLY_WARNING_FEATURES)
    if mode in ("academic_performance", "academic_stage"):
        required_fields += config.MIDTERM_FEATURES
        
    for field in required_fields:
        if field not in inputs:
            field_errors[field] = f"Field '{field}' is required."
            continue
            
        val = inputs[field]
        
        # Check numerical fields
        if field in NUMERICAL_RANGES:
            min_v, max_v = NUMERICAL_RANGES[field]
            try:
                num_v = float(val)
                if not (min_v <= num_v <= max_v):
                    field_errors[field] = f"Value {num_v} out of valid bounds [{min_v}, {max_v}]."
                else:
                    sanitized[field] = int(num_v) if num_v.is_integer() else num_v
            except (ValueError, TypeError):
                field_errors[field] = f"Value '{val}' cannot be converted to a number."
                
        # Check categorical fields
        elif field in CATEGORICAL_ALLOWED_VALUES:
            allowed = CATEGORICAL_ALLOWED_VALUES[field]
            str_v = str(val).strip()
            if str_v not in allowed:
                field_errors[field] = f"Value '{str_v}' is not in allowed choices {allowed}."
            else:
                sanitized[field] = str_v
        else:
            sanitized[field] = val
            
    is_valid = len(field_errors) == 0
    return is_valid, field_errors, sanitized
