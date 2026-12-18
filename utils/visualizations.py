"""
Visualization utilities for publication-grade, interactive Plotly figures.
"""
from typing import List, Optional
import numpy as np
import pandas as pd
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

PLOT_TEMPLATE = "plotly_white"
DEFAULT_COLORWAY = [
    config.THEME_COLORS["primary"],
    config.THEME_COLORS["secondary"],
    config.THEME_COLORS["accent"],
    config.THEME_COLORS["warning"],
    config.THEME_COLORS["danger"],
    config.THEME_COLORS["success"],
]


def apply_academic_styling(fig: go.Figure, title: str, x_label: str = "", y_label: str = "") -> go.Figure:
    """Applies clean academic styling and typography to any Plotly figure."""
    fig.update_layout(
        template=PLOT_TEMPLATE,
        title={
            "text": f"<b>{title}</b>",
            "x": 0.02,
            "xanchor": "left",
            "font": {"size": 16, "family": "Inter, Segoe UI, sans-serif", "color": "#0F172A"}
        },
        xaxis_title={"text": x_label, "font": {"size": 13, "color": "#334155"}},
        yaxis_title={"text": y_label, "font": {"size": 13, "color": "#334155"}},
        margin=dict(l=40, r=40, t=60, b=40),
        legend=dict(
            orientation="h",
            yanchor="bottom",
            y=1.02,
            xanchor="right",
            x=1,
            font=dict(size=11)
        ),
        font=dict(family="Inter, Segoe UI, sans-serif"),
        colorway=DEFAULT_COLORWAY,
    )
    fig.update_xaxes(showgrid=True, gridwidth=1, gridcolor="#E2E8F0")
    fig.update_yaxes(showgrid=True, gridwidth=1, gridcolor="#E2E8F0")
    return fig


def plot_grade_distribution(df: pd.DataFrame, grade_col: str = "G3") -> go.Figure:
    """Creates distribution plot for final grade G3 with Pass/Fail cutoff threshold."""
    fig = px.histogram(
        df,
        x=grade_col,
        nbins=21,
        marginal="box",
        color="passed" if "passed" in df.columns else None,
        color_discrete_map={1: config.THEME_COLORS["success"], 0: config.THEME_COLORS["danger"]},
        labels={"passed": "Status", grade_col: "Grade (0-20)"},
        opacity=0.85
    )
    # Add vertical reference line at G3=10
    fig.add_vline(
        x=config.ACADEMIC_PASS_THRESHOLD,
        line_width=2.5,
        line_dash="dash",
        line_color="#DC2626",
        annotation_text="Pass Threshold (10.0)",
        annotation_position="top right"
    )
    return apply_academic_styling(
        fig,
        title=f"Academic Grade Distribution ({grade_col}) with Pass/Fail Threshold",
        x_label=f"Grade Score on 0-20 Scale ({grade_col})",
        y_label="Student Count"
    )


def plot_correlation_heatmap(df: pd.DataFrame, columns: Optional[List[str]] = None) -> go.Figure:
    """Creates an annotated interactive correlation matrix heatmap."""
    if columns is None:
        columns = df.select_dtypes(include=["number"]).columns.tolist()
        
    corr = df[columns].corr().round(2)
    
    fig = go.Figure(data=go.Heatmap(
        z=corr.values,
        x=corr.columns,
        y=corr.index,
        colorscale="Blues",
        zmin=-1,
        zmax=1,
        text=corr.values,
        texttemplate="%{text}",
        textfont={"size": 10},
        hoverongaps=False
    ))
    return apply_academic_styling(
        fig,
        title="Pearson Correlation Heatmap of Numerical Features",
        x_label="Feature",
        y_label="Feature"
    )


def plot_categorical_vs_grade(df: pd.DataFrame, cat_col: str, grade_col: str = "G3") -> go.Figure:
    """Creates box and strip plots comparing grades across categorical factor levels."""
    fig = px.box(
        df,
        x=cat_col,
        y=grade_col,
        color=cat_col,
        points="outliers",
        labels={cat_col: cat_col.capitalize(), grade_col: f"Final Grade ({grade_col})"},
    )
    return apply_academic_styling(
        fig,
        title=f"Academic Performance ({grade_col}) by {cat_col.capitalize()}",
        x_label=cat_col.capitalize(),
        y_label=f"Final Grade ({grade_col})"
    )


def plot_scatter_with_trendline(df: pd.DataFrame, x_col: str, y_col: str = "G3", color_col: Optional[str] = None) -> go.Figure:
    """Scatter plot with Ordinary Least Squares (OLS) trendline."""
    fig = px.scatter(
        df,
        x=x_col,
        y=y_col,
        color=color_col,
        trendline="ols",
        opacity=0.75,
        labels={x_col: x_col.capitalize(), y_col: f"Grade ({y_col})"}
    )
    return apply_academic_styling(
        fig,
        title=f"{x_col.capitalize()} vs {y_col.capitalize()} (with OLS Trendline)",
        x_label=x_col.capitalize(),
        y_label=f"Grade ({y_col})"
    )


def plot_confusion_matrix(cm: np.ndarray, labels: List[str] = ["Fail", "Pass"]) -> go.Figure:
    """Visualizes a 2x2 confusion matrix with raw counts and cell percentages."""
    total = np.sum(cm)
    text = [
        [f"<b>TN: {cm[0,0]}</b><br>({cm[0,0]/total*100:.1f}%)", f"<b>FP: {cm[0,1]}</b><br>({cm[0,1]/total*100:.1f}%)"],
        [f"<b>FN: {cm[1,0]}</b><br>({cm[1,0]/total*100:.1f}%)", f"<b>TP: {cm[1,1]}</b><br>({cm[1,1]/total*100:.1f}%)"]
    ]
    
    fig = go.Figure(data=go.Heatmap(
        z=cm,
        x=[f"Predicted {l}" for l in labels],
        y=[f"Actual {l}" for l in labels],
        text=text,
        texttemplate="%{text}",
        colorscale="Blues",
        showscale=False
    ))
    return apply_academic_styling(
        fig,
        title="Classification Confusion Matrix",
        x_label="Predicted Label",
        y_label="Actual True Label"
    )


def plot_roc_curves(roc_dict: dict) -> go.Figure:
    """
    Plots multi-model ROC curves with AUC annotations.
    roc_dict format: {model_name: (fpr, tpr, roc_auc)}
    """
    fig = go.Figure()
    # Diagonal reference line
    fig.add_trace(go.Scatter(
        x=[0, 1], y=[0, 1],
        mode="lines",
        line=dict(dash="dash", color="gray", width=1.5),
        name="Random Chance (AUC = 0.50)"
    ))
    
    for name, (fpr, tpr, auc_val) in roc_dict.items():
        fig.add_trace(go.Scatter(
            x=fpr, y=tpr,
            mode="lines",
            name=f"{name} (AUC = {auc_val:.3f})",
            line=dict(width=2.5)
        ))
        
    return apply_academic_styling(
        fig,
        title="Receiver Operating Characteristic (ROC) Comparison",
        x_label="False Positive Rate (1 - Specificity)",
        y_label="True Positive Rate (Recall / Sensitivity)"
    )
