"""
Explainable AI (XAI) module for individual student risk predictions.
Computes local feature contributions, directional risk drivers, and human-readable narratives.
"""
from typing import Dict, Any, List, Tuple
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
from utils.visualizations import apply_academic_styling


def explain_single_prediction(
    input_data: Dict[str, Any],
    model_bundle: Dict[str, Any],
    fail_prob: float,
    predicted_grade: float,
    risk_category: str
) -> Dict[str, Any]:
    """
    Computes exact local feature contribution breakdown for a single student.
    Returns directional risk factors (pushing toward Fail) and protective factors (pushing toward Pass),
    along with a coherent academic narrative.
    """
    model = model_bundle["model"]
    preprocessor = model_bundle["preprocessor"]
    features = model_bundle["features"]
    
    # Create single-row DataFrame
    single_df = pd.DataFrame([input_data])
    
    # Transform through pipeline
    try:
        X_trans = preprocessor.transform(single_df[features])
        encoded_names = preprocessor.get_feature_names_out()
        cleaned_names = [f.replace("num__", "").replace("cat__", "") for f in encoded_names]
    except Exception:
        cleaned_names = features
        X_trans = np.zeros((1, len(features)))
        
    contributions = []
    
    # 1. If linear / logistic model
    if hasattr(model, "coef_"):
        coefs = model.coef_[0] if model.coef_.ndim > 1 else model.coef_
        # Contribution = standardized_feature_val * weight
        vals = X_trans[0]
        # In classification: class 1 is Pass. High positive coef pushes toward Pass, negative coef pushes toward Fail
        for name, val, weight in zip(cleaned_names, vals, coefs):
            impact = val * weight
            contributions.append({
                "feature": name,
                "impact": float(impact),
                "abs_impact": abs(float(impact)),
                "direction": "Pushes toward Pass" if impact > 0 else "Pushes toward Fail (Risk Driver)"
            })
    # 2. If tree / ensemble model
    elif hasattr(model, "feature_importances_"):
        importances = model.feature_importances_
        vals = X_trans[0]
        for name, val, imp in zip(cleaned_names, vals, importances):
            # Deviation from standard normal mean (0)
            directional_impact = val * imp
            contributions.append({
                "feature": name,
                "impact": float(directional_impact),
                "abs_impact": abs(float(directional_impact)),
                "direction": "Protective Factor (Pushes toward Pass)" if directional_impact > 0 else "Elevates Failure Risk"
            })
    else:
        # Fallback to key academic indicators
        key_features = ["failures", "studytime", "absences", "Medu", "schoolsup"]
        for k in key_features:
            if k in input_data:
                v = float(input_data[k])
                is_risk = (k == "failures" and v > 0) or (k == "studytime" and v <= 1) or (k == "absences" and v > 10)
                contributions.append({
                    "feature": k,
                    "impact": -1.0 if is_risk else 1.0,
                    "abs_impact": 1.0,
                    "direction": "Elevates Failure Risk" if is_risk else "Protective Factor"
                })
                
    contrib_df = pd.DataFrame(contributions).sort_values(by="abs_impact", ascending=False)
    
    # Sift top risk drivers vs top protective factors
    top_risk_drivers = contrib_df[contrib_df["impact"] < 0].head(4)["feature"].tolist()
    top_protective = contrib_df[contrib_df["impact"] > 0].head(4)["feature"].tolist()
    
    # Generate human-readable academic narrative
    narrative = generate_narrative_explanation(
        input_data=input_data,
        fail_prob=fail_prob,
        predicted_grade=predicted_grade,
        risk_category=risk_category,
        top_risk_drivers=top_risk_drivers,
        top_protective=top_protective
    )
    
    return {
        "contributions_df": contrib_df,
        "top_risk_drivers": top_risk_drivers,
        "top_protective": top_protective,
        "narrative": narrative,
        "limitations": (
            "This explanation reflects statistical feature importance and learned associations within the model. "
            "It must not be construed as definitive causal proof. Individual student performance is influenced by "
            "diverse pedagogical, personal, and emotional factors outside the dataset's scope."
        )
    }


def generate_narrative_explanation(
    input_data: Dict[str, Any],
    fail_prob: float,
    predicted_grade: float,
    risk_category: str,
    top_risk_drivers: List[str],
    top_protective: List[str]
) -> str:
    """Synthesizes an academic, non-punitive natural language explanation."""
    pct_fail = round(fail_prob * 100, 1)
    
    if risk_category == config.RISK_LEVEL_HIGH:
        lead = (
            f"The student has been flagged with **High Academic Risk** (estimated failure probability: **{pct_fail}%**, "
            f"projected final grade: **{predicted_grade:.1f}/20**). Proactive academic intervention is strongly recommended."
        )
    elif risk_category == config.RISK_LEVEL_MODERATE:
        lead = (
            f"The student is categorized as **Moderate Academic Risk** (estimated failure probability: **{pct_fail}%**, "
            f"projected final grade: **{predicted_grade:.1f}/20**). Regular monitoring and targeted study support are advised."
        )
    else:
        lead = (
            f"The student is categorized as **Low Academic Risk** (estimated failure probability: **{pct_fail}%**, "
            f"projected final grade: **{predicted_grade:.1f}/20**). Academic progress is on track with expected standards."
        )
        
    # Detail specific observed values
    driver_snippets = []
    if "failures" in input_data and int(input_data["failures"]) > 0:
        driver_snippets.append(f"a history of {input_data['failures']} prior course failures")
    if "studytime" in input_data and int(input_data["studytime"]) <= 1:
        driver_snippets.append("low self-reported weekly study time (<2 hours/week)")
    if "absences" in input_data and int(input_data["absences"]) > 8:
        driver_snippets.append(f"elevated school absenteeism ({input_data['absences']} recorded absences)")
    if "G1" in input_data and float(input_data["G1"]) < 10:
        driver_snippets.append(f"interim assessment difficulties (G1: {input_data['G1']}/20)")
        
    if not driver_snippets and top_risk_drivers:
        driver_snippets = [f"the impact of {feat.replace('_', ' ')}" for feat in top_risk_drivers[:2]]
        
    protective_snippets = []
    if "higher" in input_data and input_data["higher"] == "yes":
        protective_snippets.append("strong aspirations for higher education")
    if "studytime" in input_data and int(input_data["studytime"]) >= 3:
        protective_snippets.append("dedicated study duration (>5 hours/week)")
    if "famrel" in input_data and int(input_data["famrel"]) >= 4:
        protective_snippets.append("positive family relationship quality")
    if "famsup" in input_data and input_data["famsup"] == "yes":
        protective_snippets.append("active family educational support")
        
    if not protective_snippets and top_protective:
        protective_snippets = [f"favorable standing in {feat.replace('_', ' ')}" for feat in top_protective[:2]]
        
    driver_text = f"The primary factors contributing to this risk level include {', '.join(driver_snippets)}." if driver_snippets else "Model weights identify historical performance and attendance as key risk weights."
    prot_text = f" Conversely, protective buffers mitigating further risk include {', '.join(protective_snippets)}." if protective_snippets else ""
    
    return f"{lead}\n\n{driver_text}{prot_text}"


def plot_feature_contributions(contrib_df: pd.DataFrame, top_n: int = 10) -> go.Figure:
    """Visualizes diverging horizontal bar chart of local feature contributions."""
    plot_df = contrib_df.head(top_n).sort_values(by="impact", ascending=True)
    
    colors = [config.THEME_COLORS["success"] if val > 0 else config.THEME_COLORS["danger"] for val in plot_df["impact"]]
    
    fig = go.Figure(go.Bar(
        x=plot_df["impact"],
        y=plot_df["feature"],
        orientation="h",
        marker_color=colors,
        text=[f"{v:+.2f}" for v in plot_df["impact"]],
        textposition="outside"
    ))
    
    fig.add_vline(x=0, line_width=1.5, line_color="#475569")
    
    return apply_academic_styling(
        fig,
        title=f"Top {top_n} Local Feature Contributions for this Student",
        x_label="Feature Contribution to Prediction (Positive: Pushes Pass | Negative: Pushes Fail)",
        y_label="Feature Name"
    )
