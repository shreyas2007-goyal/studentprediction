"""
Exploratory Data Analysis (EDA) module for academic, personal, and family factors.
"""
from typing import Dict, Any, List, Tuple
import numpy as np
import pandas as pd
from scipy import stats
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
from utils.visualizations import (
    apply_academic_styling,
    plot_grade_distribution,
    plot_correlation_heatmap,
    plot_categorical_vs_grade,
    plot_scatter_with_trendline
)


def compute_statistical_summary(df: pd.DataFrame, columns: List[str] = None) -> pd.DataFrame:
    """Computes comprehensive descriptive statistics for numerical attributes."""
    if columns is None:
        columns = df.select_dtypes(include=["number"]).columns.tolist()
        
    stats_list = []
    for col in columns:
        if col in df.columns:
            s = df[col].dropna()
            stats_list.append({
                "Feature": col,
                "Count": int(len(s)),
                "Mean": round(float(s.mean()), 2),
                "Std Dev": round(float(s.std()), 2),
                "Median": round(float(s.median()), 2),
                "IQR": round(float(s.quantile(0.75) - s.quantile(0.25)), 2),
                "Min": round(float(s.min()), 2),
                "Max": round(float(s.max()), 2),
                "Skewness": round(float(s.skew()), 2),
                "Kurtosis": round(float(s.kurt()), 2),
            })
    return pd.DataFrame(stats_list)


def compute_correlations_with_target(df: pd.DataFrame, target: str = "G3") -> pd.DataFrame:
    """Computes Pearson correlation and p-values of all numerical features with target."""
    if target not in df.columns or not pd.api.types.is_numeric_dtype(df[target]):
        return pd.DataFrame(columns=["Feature", "Pearson r", "Abs Correlation", "p-value", "Significance"])
    excluded = {target, "passed", "_ml_target_binary", "_ml_target_reg"}
    num_cols = [c for c in df.select_dtypes(include=["number"]).columns if c not in excluded]
    
    records = []
    for col in num_cols:
        clean_pair = df[[col, target]].dropna()
        if len(clean_pair) > 2 and clean_pair[col].nunique() > 1 and clean_pair[target].nunique() > 1:
            r, p_val = stats.pearsonr(clean_pair[col], clean_pair[target])
            if np.isnan(r) or np.isnan(p_val):
                continue
            records.append({
                "Feature": col,
                "Pearson r": round(float(r), 4),
                "Abs Correlation": round(abs(float(r)), 4),
                "p-value": f"{p_val:.2e}" if p_val < 0.001 else f"{p_val:.4f}",
                "Significance": "p < 0.001 (Highly Sig.)" if p_val < 0.001 else ("p < 0.05 (Sig.)" if p_val < 0.05 else "Not Significant")
            })

    if not records:
        return pd.DataFrame(columns=["Feature", "Pearson r", "Abs Correlation", "p-value", "Significance"])

    corr_df = pd.DataFrame(records).sort_values(by="Pearson r", ascending=False)
    return corr_df


def generate_automated_observations(df: pd.DataFrame) -> List[str]:
    """
    Dynamically generates empirical observations from the active dataset.
    Maintains rigorous scientific integrity by avoiding causal claims.
    """
    obs = []
    
    # 1. Target distribution
    mean_g3 = df["G3"].mean()
    median_g3 = df["G3"].median()
    pass_pct = (df["G3"] >= config.ACADEMIC_PASS_THRESHOLD).mean() * 100
    obs.append(
        f"**Grade Distribution & Pass Rate**: The average final grade is **{mean_g3:.2f}/20** (median: **{median_g3:.1f}**). "
        f"Approximately **{pass_pct:.1f}%** of students met the passing threshold (≥10/20), while **{100 - pass_pct:.1f}%** are classified as failing."
    )
    
    # 2. Previous grades correlation (if present)
    if "G1" in df.columns and "G2" in df.columns:
        r_g2, _ = stats.pearsonr(df["G2"], df["G3"])
        r_g1, _ = stats.pearsonr(df["G1"], df["G3"])
        obs.append(
            f"**Interim Academic Continuity**: Prior term grades exhibit strong positive linear correlations with final grade G3 "
            f"(G2: **r = {r_g2:.2f}**, G1: **r = {r_g1:.2f}**). While highly predictive in later stages, relying solely on them "
            f"precludes proactive early-semester intervention."
        )
        
    # 3. Failures impact
    if "failures" in df.columns:
        zero_fail_g3 = df[df["failures"] == 0]["G3"].mean()
        multi_fail_g3 = df[df["failures"] > 0]["G3"].mean()
        obs.append(
            f"**Prior Academic Failure History**: Students with zero prior course failures average **{zero_fail_g3:.2f}/20** in G3, "
            f"compared to **{multi_fail_g3:.2f}/20** for students with one or more historical failures (an observed difference of **{zero_fail_g3 - multi_fail_g3:.2f}** points)."
        )
        
    # 4. Study time relationship
    if "studytime" in df.columns:
        st_low = df[df["studytime"] == 1]["G3"].mean()
        st_high = df[df["studytime"] == 4]["G3"].mean()
        r_st, _ = stats.pearsonr(df["studytime"], df["G3"])
        obs.append(
            f"**Weekly Study Duration**: Students dedicating >10 hours/week (level 4) average **{st_high:.2f}/20** compared to **{st_low:.2f}/20** "
            f"for those studying <2 hours/week (level 1). The correlation coefficient is **r = {r_st:+.2f}**."
        )
        
    # 5. Absences relationship
    if "absences" in df.columns:
        r_abs, _ = stats.pearsonr(df["absences"], df["G3"])
        obs.append(
            f"**Attendance & School Absences**: School absences exhibit a slight negative correlation with final grades (**r = {r_abs:+.2f}**). "
            f"Outliers with extreme absenteeism (>25 days) demonstrate higher variability in academic outcomes."
        )
        
    # 6. Parental Education
    if "Medu" in df.columns and "Fedu" in df.columns:
        higher_ed_g3 = df[df["Medu"] == 4]["G3"].mean()
        low_ed_g3 = df[df["Medu"] <= 1]["G3"].mean()
        obs.append(
            f"**Socioeconomic / Parental Education**: Students whose mothers attained higher education (Medu = 4) average **{higher_ed_g3:.2f}/20**, "
            f"versus **{low_ed_g3:.2f}/20** for students whose mothers completed primary education or less (Medu ≤ 1)."
        )
        
    # 7. Gender performance comparison
    if "sex" in df.columns:
        f_g3 = df[df["sex"] == "F"]["G3"].mean()
        m_g3 = df[df["sex"] == "M"]["G3"].mean()
        obs.append(
            f"**Demographic Gender Breakdown**: Female students average **{f_g3:.2f}/20** (pass rate: **{(df[df['sex']=='F']['G3']>=10).mean()*100:.1f}%**), "
            f"while male students average **{m_g3:.2f}/20** (pass rate: **{(df[df['sex']=='M']['G3']>=10).mean()*100:.1f}%**)."
        )
        
    obs.append(
        "⚠️ *Methodological Note*: The statistical associations and group differences identified above reflect empirical patterns in the sample dataset. "
        "Correlation does not imply causation, and individual student capabilities must never be predetermined by aggregate demographic factors."
    )
    
    return obs


def plot_absences_vs_grade(df: pd.DataFrame) -> go.Figure:
    """Visualizes absences versus final grade G3 with Pass/Fail coloring."""
    fig = px.scatter(
        df,
        x="absences",
        y="G3",
        color="passed",
        color_discrete_map={1: config.THEME_COLORS["success"], 0: config.THEME_COLORS["danger"]},
        labels={"passed": "Status", "absences": "Number of Absences", "G3": "Final Grade G3"},
        hover_data=["age", "studytime", "failures"],
        opacity=0.75
    )
    return apply_academic_styling(
        fig,
        title="School Absences vs Final Grade G3",
        x_label="Total Number of Absences",
        y_label="Final Grade (G3)"
    )


def plot_studytime_vs_grade(df: pd.DataFrame) -> go.Figure:
    """Visualizes study time categories versus final grade G3 with boxplot overlay."""
    studytime_labels = {1: "< 2 hrs/week", 2: "2 - 5 hrs/week", 3: "5 - 10 hrs/week", 4: "> 10 hrs/week"}
    plot_df = df.copy()
    plot_df["studytime_label"] = plot_df["studytime"].map(studytime_labels)
    
    fig = px.box(
        plot_df,
        x="studytime_label",
        y="G3",
        color="studytime_label",
        category_orders={"studytime_label": ["< 2 hrs/week", "2 - 5 hrs/week", "5 - 10 hrs/week", "> 10 hrs/week"]},
        labels={"studytime_label": "Weekly Study Time", "G3": "Final Grade G3"},
        points="all"
    )
    return apply_academic_styling(
        fig,
        title="Final Grade Distribution by Weekly Study Time Category",
        x_label="Weekly Study Time Category",
        y_label="Final Grade (G3)"
    )


def plot_gender_academic_performance(df: pd.DataFrame) -> go.Figure:
    """Violin and boxplot comparison of male vs female performance."""
    gender_map = {"F": "Female", "M": "Male"}
    plot_df = df.copy()
    plot_df["Gender"] = plot_df["sex"].map(gender_map)
    
    fig = px.violin(
        plot_df,
        x="Gender",
        y="G3",
        color="Gender",
        box=True,
        points="all",
        color_discrete_sequence=[config.THEME_COLORS["secondary"], config.THEME_COLORS["accent"]],
        labels={"G3": "Final Grade (G3)", "Gender": "Student Gender"}
    )
    return apply_academic_styling(
        fig,
        title="Academic Performance Distribution by Gender",
        x_label="Gender",
        y_label="Final Grade (G3)"
    )


def plot_parental_education_vs_grade(df: pd.DataFrame) -> go.Figure:
    """Bar chart comparing student average grades by Mother and Father education levels."""
    edu_labels = {0: "None", 1: "4th Grade", 2: "5th-9th Grade", 3: "Secondary", 4: "Higher Ed"}
    
    medu_avg = df.groupby("Medu")["G3"].mean().reset_index()
    medu_avg["Parent"] = "Mother's Education (Medu)"
    medu_avg["Level_Label"] = medu_avg["Medu"].map(edu_labels)
    medu_avg.rename(columns={"Medu": "Level"}, inplace=True)
    
    fedu_avg = df.groupby("Fedu")["G3"].mean().reset_index()
    fedu_avg["Parent"] = "Father's Education (Fedu)"
    fedu_avg["Level_Label"] = fedu_avg["Fedu"].map(edu_labels)
    fedu_avg.rename(columns={"Fedu": "Level"}, inplace=True)
    
    combined = pd.concat([medu_avg, fedu_avg], ignore_index=True)
    
    fig = px.bar(
        combined,
        x="Level_Label",
        y="G3",
        color="Parent",
        barmode="group",
        category_orders={"Level_Label": ["None", "4th Grade", "5th-9th Grade", "Secondary", "Higher Ed"]},
        labels={"Level_Label": "Attained Education Level", "G3": "Average Final Grade (G3)"},
        color_discrete_sequence=[config.THEME_COLORS["primary"], config.THEME_COLORS["accent"]]
    )
    return apply_academic_styling(
        fig,
        title="Impact of Parental Educational Attainment on Final Grade",
        x_label="Parental Education Level",
        y_label="Average Final Grade (G3)"
    )
