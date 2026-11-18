"""
Page 1: Home Dashboard
Provides high-level academic performance metrics, KPI cards, grade distributions, and executive insights.
"""
import streamlit as st
import pandas as pd
import numpy as np
import plotly.express as px
import config
from utils.helpers import format_grade, format_percentage, get_risk_badge
from utils.visualizations import plot_grade_distribution, apply_academic_styling


def render():
    st.title("🎓 Student Performance Analytics & Early Warning Dashboard")
    st.markdown(
        "Institutional machine learning platform for monitoring academic trajectory, "
        "identifying students requiring intervention, and auditing algorithmic fairness."
    )
    
    # Retrieve active dataset
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please load or select a dataset from Dataset Management.")
        return
        
    st.info(f"📊 **Active Course Dataset:** {dataset_name} | **Total Records:** {len(df)} Students | **Pass Cutoff:** G3 ≥ {config.ACADEMIC_PASS_THRESHOLD}/20")
    
    # 1. KPI Cards Row
    total_students = len(df)
    avg_grade = df["G3"].mean()
    pass_count = (df["G3"] >= config.ACADEMIC_PASS_THRESHOLD).sum()
    fail_count = (df["G3"] < config.ACADEMIC_PASS_THRESHOLD).sum()
    pass_pct = (pass_count / total_students) * 100
    fail_pct = (fail_count / total_students) * 100
    
    # Estimate at-risk count (failures > 0 or absences > 10 or G3 < 10)
    high_risk_count = ((df["failures"] > 0) | (df["G3"] < 10)).sum()
    high_risk_pct = (high_risk_count / total_students) * 100
    
    col1, col2, col3, col4, col5 = st.columns(5)
    with col1:
        st.metric(label="Total Enrolled", value=f"{total_students}")
    with col2:
        st.metric(label="Average Final Grade", value=f"{avg_grade:.2f} / 20", delta=f"{avg_grade - 10.0:+.2f} vs Pass")
    with col3:
        st.metric(label="Pass Rate (G3 ≥ 10)", value=f"{pass_pct:.1f}%", delta=f"{pass_count} students")
    with col4:
        st.metric(label="Fail Rate (G3 < 10)", value=f"{fail_pct:.1f}%", delta=f"{fail_count} students", delta_color="inverse")
    with col5:
        st.metric(label="Identified At-Risk", value=f"{high_risk_count}", delta=f"{high_risk_pct:.1f}% total", delta_color="inverse")
        
    st.divider()
    
    # 2. Charts Row: Grade Distribution & Pass/Fail Pie
    left_col, right_col = st.columns([1.5, 1])
    with left_col:
        fig_dist = plot_grade_distribution(df, "G3")
        st.plotly_chart(fig_dist, use_container_width=True)
        
    with right_col:
        status_df = pd.DataFrame({
            "Status": ["Passed (G3 ≥ 10)", "Failed (G3 < 10)"],
            "Count": [pass_count, fail_count]
        })
        fig_pie = px.pie(
            status_df,
            names="Status",
            values="Count",
            color="Status",
            color_discrete_map={
                "Passed (G3 ≥ 10)": config.THEME_COLORS["success"],
                "Failed (G3 < 10)": config.THEME_COLORS["danger"]
            },
            hole=0.45
        )
        fig_pie = apply_academic_styling(fig_pie, "Academic Pass vs Fail Proportion")
        st.plotly_chart(fig_pie, use_container_width=True)
        
    # 3. Behavioral Insights Row
    c1, c2 = st.columns(2)
    with c1:
        # Study time vs average grade
        st_summary = df.groupby("studytime")["G3"].agg(["mean", "count"]).reset_index()
        study_map = {1: "< 2 hrs", 2: "2 - 5 hrs", 3: "5 - 10 hrs", 4: "> 10 hrs"}
        st_summary["Study Duration"] = st_summary["studytime"].map(study_map)
        
        fig_st = px.bar(
            st_summary,
            x="Study Duration",
            y="mean",
            text=st_summary["mean"].round(2),
            color="mean",
            color_continuous_scale="Blues",
            labels={"mean": "Average G3 Grade"}
        )
        fig_st = apply_academic_styling(fig_st, "Mean Grade by Weekly Study Time", "Weekly Study Category", "Mean Grade (G3)")
        st.plotly_chart(fig_st, use_container_width=True)
        
    with c2:
        # Failures history vs average grade
        fail_summary = df.groupby("failures")["G3"].agg(["mean", "count"]).reset_index()
        fig_fail = px.bar(
            fail_summary,
            x="failures",
            y="mean",
            text=fail_summary["mean"].round(2),
            color="mean",
            color_continuous_scale="Reds_r",
            labels={"mean": "Average G3 Grade", "failures": "Prior Course Failures"}
        )
        fig_fail = apply_academic_styling(fig_fail, "Impact of Prior Failures on Final Grade", "Past Failures Count", "Mean Grade (G3)")
        st.plotly_chart(fig_fail, use_container_width=True)
        
    # 4. Executive Action Summary
    st.markdown("### 📋 Executive Summary & Immediate Priorities")
    st.markdown(
        f"""
        1. **Early Warning Opportunity:** In the **{dataset_name}** cohort, **{fail_count} students ({fail_pct:.1f}%)** are currently projected or recorded below the pass cutoff (10/20).
        2. **Critical Risk Predictor:** Prior failures show an immediate step-drop in expected final score (from **{df[df['failures']==0]['G3'].mean():.2f}/20** for 0 failures down to **{df[df['failures']>0]['G3'].mean():.2f}/20** for ≥1 failures).
        3. **Recommended Immediate Action:** Navigate to **Student Risk Prediction** to run individual diagnostics, or open **Exploratory Data Analysis** for multi-factor demographic correlations.
        """
    )
