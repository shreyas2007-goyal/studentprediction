"""
Regression modeling module for predicting final student grade (G3).
Implements Simple Linear Regression and Multiple Linear Regression.
"""
from typing import Dict, Any, List, Tuple, Optional
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
try:
    import plotly.express as px
    import plotly.graph_objects as go
except ImportError:
    from typing import Any as _Any
    class _GoStub:
        Figure = _Any
    px = None
    go = _GoStub()
import config
from modules.data_cleaning import build_preprocessor_pipeline
from utils.visualizations import apply_academic_styling


def train_simple_linear_regression(
    df: pd.DataFrame,
    feature: str,
    target: str = "G3",
    test_size: float = 0.20,
    random_state: int = config.DEFAULT_RANDOM_STATE
) -> Dict[str, Any]:
    """
    Trains a univariate Ordinary Least Squares (OLS) Linear Regression model.
    """
    clean_df = df[[feature, target]].dropna()
    X = pd.to_numeric(clean_df[feature], errors="coerce").fillna(0).values.reshape(-1, 1)
    y = pd.to_numeric(clean_df[target], errors="coerce").fillna(0).values
    
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=random_state
    )
    
    model = LinearRegression()
    model.fit(X_train, y_train)
    
    y_pred_train = model.predict(X_train)
    y_pred_test = model.predict(X_test)
    
    # Clip predictions to 0-20 only for standard UCI G3 grading scale
    y_pred_test_clipped = np.clip(y_pred_test, 0, 20) if target == "G3" else y_pred_test
    
    metrics = {
        "train_mae": round(float(mean_absolute_error(y_train, y_pred_train)), 3),
        "test_mae": round(float(mean_absolute_error(y_test, y_pred_test_clipped)), 3),
        "train_mse": round(float(mean_squared_error(y_train, y_pred_train)), 3),
        "test_mse": round(float(mean_squared_error(y_test, y_pred_test_clipped)), 3),
        "train_rmse": round(float(np.sqrt(mean_squared_error(y_train, y_pred_train))), 3),
        "test_rmse": round(float(np.sqrt(mean_squared_error(y_test, y_pred_test_clipped))), 3),
        "train_r2": round(float(r2_score(y_train, y_pred_train)), 4),
        "test_r2": round(float(r2_score(y_test, y_pred_test_clipped)), 4),
        "slope": round(float(model.coef_[0]), 4),
        "intercept": round(float(model.intercept_), 4),
        "formula": f"{target} = {model.intercept_:.2f} + ({model.coef_[0]:.2f} × {feature})"
    }
    
    return {
        "model": model,
        "feature": feature,
        "metrics": metrics,
        "X_train": X_train,
        "X_test": X_test,
        "y_train": y_train,
        "y_test": y_test,
        "y_pred_test": y_pred_test_clipped,
    }


def train_multiple_linear_regression(
    df: pd.DataFrame,
    features: List[str],
    target: str = "G3",
    test_size: float = 0.20,
    random_state: int = config.DEFAULT_RANDOM_STATE
) -> Dict[str, Any]:
    """
    Trains a Multivariate Linear Regression model using an end-to-end ColumnTransformer pipeline.
    """
    # Separate numeric and categorical features excluding target leakage
    excluded_targets = {target, "passed", "_ml_target_binary", "_ml_target_reg"}
    num_features = [f for f in features if f in df.select_dtypes(include=["number"]).columns and f not in excluded_targets]
    cat_features = [f for f in features if f in df.select_dtypes(exclude=["number"]).columns and f not in excluded_targets]
    
    clean_df = df[features + [target]].dropna(subset=[target])
    X = clean_df[features]
    y = pd.to_numeric(clean_df[target], errors="coerce").values
    
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=random_state
    )
    
    preprocessor = build_preprocessor_pipeline(num_features, cat_features, scale_numeric=True)
    X_train_trans = preprocessor.fit_transform(X_train)
    X_test_trans = preprocessor.transform(X_test)
    
    model = LinearRegression()
    model.fit(X_train_trans, y_train)
    
    y_pred_train = model.predict(X_train_trans)
    y_pred_test = model.predict(X_test_trans)
    
    y_pred_test_clipped = np.clip(y_pred_test, 0, 20) if target == "G3" else y_pred_test
    
    # Extract feature names from preprocessor
    try:
        encoded_feature_names = preprocessor.get_feature_names_out()
        cleaned_feature_names = [f.replace("num__", "").replace("cat__", "") for f in encoded_feature_names]
        coef_series = pd.Series(model.coef_, index=cleaned_feature_names).sort_values()
        coef_df = pd.DataFrame({
            "Feature": coef_series.index,
            "Coefficient": coef_series.values.round(4),
            "Abs Impact": np.abs(coef_series.values).round(4)
        }).sort_values(by="Abs Impact", ascending=False)
    except Exception:
        coef_df = pd.DataFrame({"Feature": [f"Feature_{i}" for i in range(len(model.coef_))], "Coefficient": model.coef_})
        
    metrics = {
        "train_mae": round(float(mean_absolute_error(y_train, y_pred_train)), 3),
        "test_mae": round(float(mean_absolute_error(y_test, y_pred_test_clipped)), 3),
        "train_mse": round(float(mean_squared_error(y_train, y_pred_train)), 3),
        "test_mse": round(float(mean_squared_error(y_test, y_pred_test_clipped)), 3),
        "train_rmse": round(float(np.sqrt(mean_squared_error(y_train, y_pred_train))), 3),
        "test_rmse": round(float(np.sqrt(mean_squared_error(y_test, y_pred_test_clipped))), 3),
        "train_r2": round(float(r2_score(y_train, y_pred_train)), 4),
        "test_r2": round(float(r2_score(y_test, y_pred_test_clipped)), 4),
        "features_count": len(features),
        "encoded_features_count": X_train_trans.shape[1],
    }
    
    return {
        "model": model,
        "preprocessor": preprocessor,
        "features": features,
        "target": target,
        "metrics": metrics,
        "coefficients_df": coef_df,
        "y_test": y_test,
        "y_pred_test": y_pred_test_clipped,
        "residuals": y_test - y_pred_test_clipped,
    }


def plot_actual_vs_predicted(y_true: np.ndarray, y_pred: np.ndarray, title: str = "Actual vs Predicted Grades") -> go.Figure:
    """Plots actual vs predicted target values with the ideal 45-degree reference line."""
    fig = go.Figure()
    
    # Scatter points
    fig.add_trace(go.Scatter(
        x=y_true,
        y=y_pred,
        mode="markers",
        marker=dict(size=8, color=config.THEME_COLORS["secondary"], opacity=0.7),
        name="Student Predictions"
    ))
    
    # Perfect prediction line (x = y)
    min_val = min(float(np.min(y_true)), float(np.min(y_pred)), 0.0)
    max_val = max(float(np.max(y_true)), float(np.max(y_pred)), 20.0)
    fig.add_trace(go.Scatter(
        x=[min_val, max_val],
        y=[min_val, max_val],
        mode="lines",
        line=dict(color=config.THEME_COLORS["danger"], dash="dash", width=2),
        name="Perfect Prediction (y = x)"
    ))
    
    return apply_academic_styling(
        fig,
        title=title,
        x_label="Actual True Grade (G3)",
        y_label="Predicted Grade (G3)"
    )


def plot_residuals(y_pred: np.ndarray, residuals: np.ndarray) -> go.Figure:
    """Residual plot: residuals vs predicted values and horizontal zero error line."""
    fig = go.Figure()
    
    fig.add_trace(go.Scatter(
        x=y_pred,
        y=residuals,
        mode="markers",
        marker=dict(size=8, color=config.THEME_COLORS["accent"], opacity=0.7),
        name="Residuals (Error)"
    ))
    
    # Zero line
    fig.add_hline(y=0, line_dash="dash", line_color="red", line_width=1.5)
    
    return apply_academic_styling(
        fig,
        title="Residual Plot (Prediction Errors)",
        x_label="Predicted Grade (G3)",
        y_label="Residuals (Actual - Predicted)"
    )


def plot_feature_coefficients(coef_df: pd.DataFrame, top_n: int = 15) -> go.Figure:
    """Plots horizontal bar chart of top regression feature coefficients."""
    plot_df = coef_df.head(top_n).sort_values(by="Coefficient")
    
    fig = px.bar(
        plot_df,
        x="Coefficient",
        y="Feature",
        orientation="h",
        color="Coefficient",
        color_continuous_scale="RdBu",
        labels={"Coefficient": "Standardized Linear Coefficient (Beta)"}
    )
    return apply_academic_styling(
        fig,
        title=f"Top {top_n} Feature Coefficients (Impact on Final Grade G3)",
        x_label="Regression Coefficient (Beta)",
        y_label="Feature"
    )


def save_regression_model(model_bundle: Dict[str, Any], filepath: Path) -> str:
    """Serializes regression model and pipeline using joblib with HMAC integrity signature."""
    from modules.model_store import sign_model_file
    filepath.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model_bundle, filepath)
    sign_model_file(filepath)
    return str(filepath)


def load_regression_model(filepath: Path) -> Dict[str, Any]:
    """Verifies HMAC signature before deserializing saved regression model bundle."""
    from modules.model_store import verify_model_file
    if not verify_model_file(filepath):
        raise ValueError("Model integrity verification failed: missing or invalid HMAC signature.")
    return joblib.load(filepath)
