"""
Unit tests for data loader, validation, and cleaning pipelines.
"""
import pytest
import pandas as pd
import numpy as np
import config
from modules.data_loader import load_dataset, get_dataset_metadata, compare_datasets
from modules.data_cleaning import clean_dataset, detect_outliers_iqr, build_preprocessor_pipeline
from utils.validation import validate_dataset_schema, validate_student_inputs


def test_load_math_dataset():
    df, err = load_dataset("Mathematics")
    assert err is None
    assert df is not None
    assert len(df) == 395
    assert "G3" in df.columns
    assert "passed" in df.columns


def test_load_portuguese_dataset():
    df, err = load_dataset("Portuguese")
    assert err is None
    assert df is not None
    assert len(df) == 649
    assert "G3" in df.columns
    assert "passed" in df.columns


def test_schema_validation_valid():
    df, _ = load_dataset("Mathematics")
    is_valid, errors, warnings, meta = validate_dataset_schema(df)
    assert is_valid is True
    assert len(errors) == 0


def test_schema_validation_invalid():
    bad_df = pd.DataFrame({"colA": [1, 2, 3], "colB": [4, 5, 6]})
    is_valid, errors, warnings, meta = validate_dataset_schema(bad_df)
    assert is_valid is False
    assert any("G3" in e for e in errors)


def test_clean_dataset():
    df, _ = load_dataset("Mathematics")
    cleaned_df, summary = clean_dataset(df, drop_duplicates=True)
    assert len(cleaned_df) == len(df)
    assert summary["final_nulls"] == 0
    assert summary["remaining_duplicates"] == 0


def test_outlier_detection_iqr():
    df, _ = load_dataset("Mathematics")
    outliers = detect_outliers_iqr(df, ["absences", "age"])
    assert "absences" in outliers
    assert outliers["absences"]["count"] >= 0


def test_preprocessor_pipeline():
    df, _ = load_dataset("Mathematics")
    preprocessor = build_preprocessor_pipeline(
        numerical_features=config.BASE_NUMERICAL_FEATURES,
        categorical_features=config.ALL_CATEGORICAL_FEATURES,
        scale_numeric=True
    )
    X_trans = preprocessor.fit_transform(df)
    assert X_trans.shape[0] == len(df)
    assert X_trans.shape[1] > len(config.BASE_NUMERICAL_FEATURES)


def test_validate_student_inputs():
    valid_inputs = {
        "school": "GP", "sex": "F", "age": 17, "address": "U", "famsize": "GT3",
        "Pstatus": "T", "Medu": 3, "Fedu": 3, "Mjob": "other", "Fjob": "other",
        "reason": "course", "guardian": "mother", "traveltime": 1, "studytime": 2,
        "failures": 0, "schoolsup": "no", "famsup": "yes", "paid": "no",
        "activities": "yes", "nursery": "yes", "higher": "yes", "internet": "yes",
        "romantic": "no", "famrel": 4, "freetime": 3, "goout": 3, "Dalc": 1,
        "Walc": 1, "health": 4, "absences": 4
    }
    is_valid, errors, sanitized = validate_student_inputs(valid_inputs, mode="early_warning")
    assert is_valid is True
    assert len(errors) == 0
