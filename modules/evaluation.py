"""
Model Evaluation and Metrics Comparison module.
Provides multi-model comparison tables, metric ranking, and confusion matrix interpretation.
"""
from typing import Dict, Any, List
import pandas as pd
import numpy as np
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
from utils.visualizations import apply_academic_styling


def build_model_comparison_table(models_results: Dict[str, Dict[str, Any]]) -> pd.DataFrame:
    """
    Constructs a clean comparison table summarizing classification performance.
    """
    rows = []
    algo_names = {
        "logistic_regression": "Logistic Regression",
        "decision_tree": "Decision Tree Classifier",
        "svm": "Support Vector Machine (SVM)",
        "random_forest": "Random Forest (Ensemble)",
    }
    
    for algo_key, res in models_results.items():
        m = res["metrics"]
        name = algo_names.get(algo_key, algo_key.replace("_", " ").title())
        rows.append({
            "Model Name": name,
            "Accuracy": f"{m['accuracy'] * 100:.1f}%",
            "Fail Recall (At-Risk Catch)": f"{m['recall_fail'] * 100:.1f}%",
            "Fail Precision": f"{m['precision_fail'] * 100:.1f}%",
            "Fail F1-Score": f"{m['f1_fail'] * 100:.1f}%",
            "Macro F1-Score": f"{m['f1_macro'] * 100:.1f}%",
            "ROC-AUC": f"{m['roc_auc']:.3f}",
            "Train Accuracy": f"{m.get('train_accuracy', 0) * 100:.1f}%",
            "_raw_acc": m["accuracy"],
            "_raw_rec_fail": m["recall_fail"],
            "_raw_f1_fail": m["f1_fail"],
            "_raw_f1_macro": m["f1_macro"],
            "_raw_auc": m["roc_auc"],
        })
        
    return pd.DataFrame(rows)


def plot_metrics_comparison(comp_df: pd.DataFrame) -> go.Figure:
    """Visualizes comparative bar chart across models for core evaluation metrics."""
    # Reshape for grouped bar chart
    plot_data = []
    for _, row in comp_df.iterrows():
        name = row["Model Name"]
        plot_data.append({"Model": name, "Metric": "Accuracy", "Value": row["_raw_acc"] * 100})
        plot_data.append({"Model": name, "Metric": "Fail Recall (At-Risk)", "Value": row["_raw_rec_fail"] * 100})
        plot_data.append({"Model": name, "Metric": "Fail F1-Score", "Value": row["_raw_f1_fail"] * 100})
        plot_data.append({"Model": name, "Metric": "Macro F1", "Value": row["_raw_f1_macro"] * 100})
        plot_data.append({"Model": name, "Metric": "ROC-AUC (×100)", "Value": row["_raw_auc"] * 100})
        
    m_df = pd.DataFrame(plot_data)
    
    fig = px.bar(
        m_df,
        x="Metric",
        y="Value",
        color="Model",
        barmode="group",
        labels={"Value": "Score (%)", "Metric": "Evaluation Metric"},
        color_discrete_sequence=[
            config.THEME_COLORS["primary"],
            config.THEME_COLORS["secondary"],
            config.THEME_COLORS["accent"],
            config.THEME_COLORS["warning"]
        ]
    )
    return apply_academic_styling(
        fig,
        title="Multi-Model Classification Performance Comparison",
        x_label="Evaluation Metric",
        y_label="Metric Score (%)"
    )


def explain_educational_confusion_matrix(cm: np.ndarray) -> Dict[str, Any]:
    """
    Translates statistical confusion matrix cells into actionable educational early-warning concepts.
    Assumes Class 0 = Fail (<10), Class 1 = Pass (≥10).
    cm format:
       [[TN_fail, FP_fail],
        [FN_pass, TP_pass]]
    """
    tn = int(cm[0, 0])  # Actual Fail, Predicted Fail (Caught at-risk students)
    fp = int(cm[0, 1])  # Actual Fail, Predicted Pass (Missed at-risk students - high cost!)
    fn = int(cm[1, 0])  # Actual Pass, Predicted Fail (False alarm - low cost tutoring)
    tp = int(cm[1, 1])  # Actual Pass, Predicted Pass (Correctly identified passing)
    
    total = tn + fp + fn + tp
    
    return {
        "true_negatives": {
            "count": tn,
            "pct": round(tn / total * 100, 1) if total > 0 else 0,
            "term": "True Positives for Fail (At-Risk Successfully Identified)",
            "impact": "✅ Academic success: These students were accurately identified as needing early intervention before final exams."
        },
        "false_positives": {
            "count": fp,
            "pct": round(fp / total * 100, 1) if total > 0 else 0,
            "term": "False Negatives for Fail (Dangerous Missed At-Risk Students)",
            "impact": "❌ Severe Risk: The model predicted these students would pass, but they actually failed. They received no early warning."
        },
        "false_negatives": {
            "count": fn,
            "pct": round(fn / total * 100, 1) if total > 0 else 0,
            "term": "False Alarms (Over-flagged Passing Students)",
            "impact": "⚠️ Moderate Risk: Students flagged for tutoring who would have passed anyway. Consumes modest support resources but causes no academic harm."
        },
        "true_positives": {
            "count": tp,
            "pct": round(tp / total * 100, 1) if total > 0 else 0,
            "term": "True Passing Students (Accurately Confirmed)",
            "impact": "✅ Normal Progress: Students correctly predicted to pass without needing emergency intervention."
        }
    }
