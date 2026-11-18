"""
Data Cleaning, Imputation, Outlier Detection, and Scikit-Learn Preprocessing Pipelines.
"""
from typing import Dict, Any, Tuple, List, Optional
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
import config


def detect_missing_values(df: pd.DataFrame) -> pd.DataFrame:
    """Returns a DataFrame detailing missing count and percentage per column."""
    null_counts = df.isnull().sum()
    null_pct = (null_counts / len(df)) * 100
    missing_df = pd.DataFrame({
        "Column": df.columns,
        "Missing Count": null_counts.values,
        "Missing %": null_pct.round(2).values,
        "Data Type": [str(t) for t in df.dtypes.values]
    })
    return missing_df[missing_df["Missing Count"] > 0].sort_values(by="Missing Count", ascending=False)


def detect_duplicates(df: pd.DataFrame) -> Tuple[int, pd.DataFrame]:
    """Identifies duplicate rows in the dataset."""
    dup_mask = df.duplicated(keep="first")
    dup_count = int(dup_mask.sum())
    dup_rows = df[dup_mask]
    return dup_count, dup_rows


def detect_outliers_iqr(df: pd.DataFrame, columns: Optional[List[str]] = None) -> Dict[str, Dict[str, Any]]:
    """
    Detects outliers using the Interquartile Range (IQR) method:
    Outlier if value < Q1 - 1.5*IQR or value > Q3 + 1.5*IQR.
    """
    if columns is None:
        columns = df.select_dtypes(include=["number"]).columns.tolist()
        
    outlier_report = {}
    for col in columns:
        if col in df.columns:
            s = df[col].dropna()
            q1 = s.quantile(0.25)
            q3 = s.quantile(0.75)
            iqr = q3 - q1
            lower_bound = q1 - 1.5 * iqr
            upper_bound = q3 + 1.5 * iqr
            outliers = s[(s < lower_bound) | (s > upper_bound)]
            outlier_report[col] = {
                "count": len(outliers),
                "percentage": round((len(outliers) / len(df)) * 100, 2),
                "q1": round(float(q1), 2),
                "q3": round(float(q3), 2),
                "iqr": round(float(iqr), 2),
                "lower_bound": round(float(lower_bound), 2),
                "upper_bound": round(float(upper_bound), 2),
                "sample_values": outliers.head(5).tolist(),
            }
    return outlier_report


def detect_outliers_zscore(df: pd.DataFrame, threshold: float = 3.0, columns: Optional[List[str]] = None) -> Dict[str, Dict[str, Any]]:
    """
    Detects outliers using the Z-Score method (|Z| > threshold).
    """
    if columns is None:
        columns = df.select_dtypes(include=["number"]).columns.tolist()
        
    outlier_report = {}
    for col in columns:
        if col in df.columns:
            s = df[col].dropna()
            mean = s.mean()
            std = s.std()
            if std == 0:
                continue
            z_scores = (s - mean) / std
            outliers = s[z_scores.abs() > threshold]
            outlier_report[col] = {
                "count": len(outliers),
                "percentage": round((len(outliers) / len(df)) * 100, 2),
                "mean": round(float(mean), 2),
                "std": round(float(std), 2),
                "sample_values": outliers.head(5).tolist(),
            }
    return outlier_report


def clean_dataset(
    df: pd.DataFrame,
    drop_duplicates: bool = True,
    impute_numerical_strategy: str = "median",
    impute_categorical_strategy: str = "most_frequent",
    cap_outliers: bool = False,
    outlier_cols: Optional[List[str]] = None
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Executes a thorough, reproducible data cleaning pass without mutating the original dataframe.
    """
    cleaned_df = df.copy()
    initial_rows = len(cleaned_df)
    initial_nulls = int(cleaned_df.isnull().sum().sum())
    initial_dups = int(cleaned_df.duplicated().sum())
    
    # 1. Deduplication
    dups_removed = 0
    if drop_duplicates and initial_dups > 0:
        cleaned_df = cleaned_df.drop_duplicates()
        dups_removed = initial_dups
        
    # 2. Imputation
    num_cols = cleaned_df.select_dtypes(include=["number"]).columns.tolist()
    cat_cols = cleaned_df.select_dtypes(exclude=["number"]).columns.tolist()
    
    if num_cols and cleaned_df[num_cols].isnull().sum().sum() > 0:
        num_imputer = SimpleImputer(strategy=impute_numerical_strategy)
        cleaned_df[num_cols] = num_imputer.fit_transform(cleaned_df[num_cols])
        
    if cat_cols and cleaned_df[cat_cols].isnull().sum().sum() > 0:
        cat_imputer = SimpleImputer(strategy=impute_categorical_strategy)
        cleaned_df[cat_cols] = cat_imputer.fit_transform(cleaned_df[cat_cols])
        
    # 3. Optional Outlier Capping (Winsorization at IQR fences)
    capped_counts = {}
    if cap_outliers and outlier_cols:
        for col in outlier_cols:
            if col in cleaned_df.columns and pd.api.types.is_numeric_dtype(cleaned_df[col]):
                q1 = cleaned_df[col].quantile(0.25)
                q3 = cleaned_df[col].quantile(0.75)
                iqr = q3 - q1
                lb = q1 - 1.5 * iqr
                ub = q3 + 1.5 * iqr
                # Record count before capping
                n_capped = int(((cleaned_df[col] < lb) | (cleaned_df[col] > ub)).sum())
                cleaned_df[col] = cleaned_df[col].clip(lower=lb, upper=ub)
                capped_counts[col] = n_capped
                
    # Re-ensure target column is synced if G3 exists
    if "G3" in cleaned_df.columns:
        cleaned_df["passed"] = (cleaned_df["G3"] >= config.ACADEMIC_PASS_THRESHOLD).astype(int)
        
    final_rows = len(cleaned_df)
    final_nulls = int(cleaned_df.isnull().sum().sum())
    final_dups = int(cleaned_df.duplicated().sum())
    
    summary = {
        "initial_rows": initial_rows,
        "final_rows": final_rows,
        "initial_nulls": initial_nulls,
        "final_nulls": final_nulls,
        "duplicates_removed": dups_removed,
        "remaining_duplicates": final_dups,
        "numerical_columns": len(num_cols),
        "categorical_columns": len(cat_cols),
        "capped_outliers": capped_counts,
    }
    
    return cleaned_df, summary


def build_preprocessor_pipeline(
    numerical_features: List[str],
    categorical_features: List[str],
    scale_numeric: bool = True
) -> ColumnTransformer:
    """
    Constructs an end-to-end Scikit-Learn ColumnTransformer pipeline
    with SimpleImputer, StandardScaler, and OneHotEncoder.
    """
    # Numerical pipeline
    num_steps = [("imputer", SimpleImputer(strategy="median"))]
    if scale_numeric:
        num_steps.append(("scaler", StandardScaler()))
    numerical_transformer = Pipeline(steps=num_steps)
    
    # Categorical pipeline
    categorical_transformer = Pipeline(steps=[
        ("imputer", SimpleImputer(strategy="most_frequent")),
        ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False))
    ])
    
    preprocessor = ColumnTransformer(
        transformers=[
            ("num", numerical_transformer, numerical_features),
            ("cat", categorical_transformer, categorical_features),
        ],
        remainder="drop"
    )
    return preprocessor
