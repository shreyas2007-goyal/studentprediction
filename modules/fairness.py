"""
Bias and Fairness Analysis module.
Evaluates algorithmic fairness, demographic disparities, and ethical evaluation metrics.
"""
from typing import Dict, Any, List, Tuple
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, confusion_matrix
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


def evaluate_group_fairness(
    df_test: pd.DataFrame,
    y_true: np.ndarray,
    y_pred: np.ndarray,
    demographic_col: str
) -> pd.DataFrame:
    """
    Computes rigorous group-wise classification fairness metrics across demographic slices.
    """
    if demographic_col not in df_test.columns:
        raise ValueError(f"Column '{demographic_col}' not present in test data.")
        
    groups = df_test[demographic_col].unique()
    rows = []
    
    for g in groups:
        mask = (df_test[demographic_col] == g).values
        n_group = int(np.sum(mask))
        if n_group == 0:
            continue
            
        g_true = y_true[mask]
        g_pred = y_pred[mask]
        
        # Base counts
        cm = confusion_matrix(g_true, g_pred, labels=[0, 1])
        tn, fp, fn, tp = cm.ravel()
        
        acc = accuracy_score(g_true, g_pred)
        prec = precision_score(g_true, g_pred, zero_division=0)
        rec = recall_score(g_true, g_pred, zero_division=0)
        f1 = f1_score(g_true, g_pred, zero_division=0)
        
        # Selection rate (proportion predicted as Pass)
        selection_rate = np.mean(g_pred == 1)
        
        # FPR = FP / (FP + TN)
        fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
        # FNR = FN / (FN + TP)
        fnr = fn / (fn + tp) if (fn + tp) > 0 else 0.0
        
        # Fail recall (catching fails in this group)
        fail_rec = tn / (tn + fp) if (tn + fp) > 0 else 0.0
        
        rows.append({
            "Subgroup": str(g),
            "Sample Size (N)": n_group,
            "Proportion (%)": f"{n_group / len(y_true) * 100:.1f}%",
            "Selection Rate (Predicted Pass)": f"{selection_rate * 100:.1f}%",
            "Accuracy": f"{acc * 100:.1f}%",
            "Precision (Pass)": f"{prec * 100:.1f}%",
            "Recall (Pass)": f"{rec * 100:.1f}%",
            "Fail Recall (At-Risk Catch)": f"{fail_rec * 100:.1f}%",
            "F1-Score": f"{f1 * 100:.1f}%",
            "False Positive Rate (FPR)": f"{fpr * 100:.1f}%",
            "False Negative Rate (FNR)": f"{fnr * 100:.1f}%",
            "_raw_sel_rate": selection_rate,
            "_raw_acc": acc,
            "_raw_prec": prec,
            "_raw_rec": rec,
            "_raw_fail_rec": fail_rec,
            "_raw_fpr": fpr,
            "_raw_fnr": fnr,
        })
        
    return pd.DataFrame(rows)


def compute_fairness_disparities(fairness_df: pd.DataFrame) -> Dict[str, Any]:
    """
    Computes standard algorithmic fairness ratios and differences:
    - Disparate Impact Ratio: min(Selection Rate) / max(Selection Rate) (Four-Fifths Rule threshold: 0.80)
    - Equal Opportunity Difference: max(Recall) - min(Recall)
    - Predictive Parity Difference: max(Precision) - min(Precision)
    """
    if len(fairness_df) < 2:
        return {}
        
    max_sel = fairness_df["_raw_sel_rate"].max()
    min_sel = fairness_df["_raw_sel_rate"].min()
    disparate_impact_ratio = (min_sel / max_sel) if max_sel > 0 else 1.0
    
    max_rec = fairness_df["_raw_rec"].max()
    min_rec = fairness_df["_raw_rec"].min()
    equal_opp_diff = max_rec - min_rec
    
    max_prec = fairness_df["_raw_prec"].max()
    min_prec = fairness_df["_raw_prec"].min()
    predictive_parity_diff = max_prec - min_prec
    
    meets_four_fifths = bool(disparate_impact_ratio >= 0.80)
    
    return {
        "disparate_impact_ratio": round(float(disparate_impact_ratio), 3),
        "meets_four_fifths_rule": bool(meets_four_fifths),
        "equal_opportunity_difference": round(float(equal_opp_diff), 3),
        "predictive_parity_difference": round(float(predictive_parity_diff), 3),
        "interpretation": (
            "The model satisfies the standard EEOC 80% (4/5ths) rule for demographic parity."
            if meets_four_fifths else
            "Disparate impact ratio is below 0.80, indicating differential selection rates between subgroups."
        )
    }


def plot_fairness_metrics(fairness_df: pd.DataFrame, demographic_col: str) -> go.Figure:
    """Visualizes comparative subgroup performance across Accuracy, Recall, and FPR."""
    plot_data = []
    for _, row in fairness_df.iterrows():
        g = row["Subgroup"]
        plot_data.append({"Subgroup": g, "Metric": "Accuracy", "Value": row["_raw_acc"] * 100})
        plot_data.append({"Subgroup": g, "Metric": "Recall (Pass)", "Value": row["_raw_rec"] * 100})
        plot_data.append({"Subgroup": g, "Metric": "Fail Recall", "Value": row["_raw_fail_rec"] * 100})
        plot_data.append({"Subgroup": g, "Metric": "False Positive Rate", "Value": row["_raw_fpr"] * 100})
        
    m_df = pd.DataFrame(plot_data)
    
    fig = px.bar(
        m_df,
        x="Metric",
        y="Value",
        color="Subgroup",
        barmode="group",
        labels={"Value": "Rate (%)", "Metric": "Fairness Evaluation Metric"},
        color_discrete_sequence=[config.THEME_COLORS["primary"], config.THEME_COLORS["accent"], config.THEME_COLORS["warning"]]
    )
    return apply_academic_styling(
        fig,
        title=f"Subgroup Performance Breakdown by {demographic_col.capitalize()}",
        x_label="Fairness Metric",
        y_label="Percentage (%)"
    )


def get_fairness_guidelines_and_mitigation() -> List[Dict[str, str]]:
    """Returns ethical guidelines and concrete bias mitigation strategies for academic grading."""
    return [
        {
            "title": "1. Distinguishing Disparity from Malicious Discrimination",
            "body": "Observed differences in subgroup pass rates often reflect real-world socioeconomic disparities (e.g., parental education levels, urban vs. rural internet access) present in historical data. A predictive model that faithfully reflects existing distributions is exhibiting statistical alignment, not intentional algorithmic malice."
        },
        {
            "title": "2. Prohibition of Demographic Targeting",
            "body": "Sensitive demographic attributes (e.g., sex, address, family structure) must never serve as direct disqualifiers or automatic reasons to penalize an individual student. Early-warning systems should focus on actionable behavioral factors (study habits, tutoring, attendance) rather than demographic labels."
        },
        {
            "title": "3. Sample Size Asymmetries in Academic Datasets",
            "body": "In the UCI dataset, Gabriel Pereira ('GP') comprises ~88% of records, while Mousinho da Silveira ('MS') comprises only ~12%. Metrics computed on smaller demographic subgroups have wider confidence intervals and higher statistical variance."
        },
        {
            "title": "4. Actionable Bias Mitigation Strategies",
            "body": "- **Subgroup Threshold Calibration**: Adjust the decision threshold $P(Fail) \\ge \\theta_g$ independently for subgroups to equalize false positive or false negative rates.\n- **Feature Debiasing**: Remove or orthogonalize features that act purely as socioeconomic proxies without educational explanatory value.\n- **Support Distribution Equity**: Ensure academic interventions (tutoring, advising) are allocated based on proven learning difficulties, with affirmative support for underserved demographics."
        }
    ]
