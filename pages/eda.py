"""
Page 4: Exploratory Data Analysis (EDA) Dashboard
Analyzes academic, personal, and family factors with interactive visualizations and automated observations.
"""
import streamlit as st
import pandas as pd
import plotly.express as px
import config
from modules.eda import (
    compute_statistical_summary,
    compute_correlations_with_target,
    generate_automated_observations,
    plot_absences_vs_grade,
    plot_studytime_vs_grade,
    plot_gender_academic_performance,
    plot_parental_education_vs_grade
)
from utils.visualizations import (
    plot_grade_distribution,
    plot_correlation_heatmap,
    plot_categorical_vs_grade,
    plot_scatter_with_trendline,
    apply_academic_styling
)


def render():
    st.title("🔬 Exploratory Data Analysis (EDA)")
    st.markdown(
        "Analyze institutional trends, examine academic and socioeconomic determinants, "
        "and explore feature correlations across the student body."
    )
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please select a dataset from Dataset Management.")
        return
        
    tab_academic, tab_personal, tab_correlation, tab_observations = st.tabs([
        "📚 Academic Determinants",
        "👨‍👩‍👧 Personal & Family Factors",
        "🔥 Correlation Heatmap & Matrix",
        "💡 Dynamic Statistical Observations"
    ])
    
    # TAB 1: ACADEMIC FACTORS
    with tab_academic:
        st.markdown(f"### Academic Factors in **{dataset_name}**")
        
        c1, c2 = st.columns(2)
        with c1:
            st.plotly_chart(plot_studytime_vs_grade(df), use_container_width=True)
        with c2:
            st.plotly_chart(plot_absences_vs_grade(df), use_container_width=True)
            
        c3, c4 = st.columns(2)
        with c3:
            # Previous grades G1 vs G3
            if "G1" in df.columns:
                st.plotly_chart(
                    plot_scatter_with_trendline(df, x_col="G1", y_col="G3", color_col="passed"),
                    use_container_width=True
                )
        with c4:
            # Past failures boxplot
            st.plotly_chart(
                plot_categorical_vs_grade(df, cat_col="failures", grade_col="G3"),
                use_container_width=True
            )
            
        # Support systems
        st.markdown("#### 🏫 Impact of Institutional & Family Support Systems")
        support_cols = ["schoolsup", "famsup", "paid", "higher"]
        sel_support = st.selectbox("Select Support Factor to Compare:", support_cols, format_func=lambda x: config.FEATURE_DESCRIPTIONS.get(x, x))
        st.plotly_chart(plot_categorical_vs_grade(df, cat_col=sel_support, grade_col="G3"), use_container_width=True)
        
    # TAB 2: PERSONAL & FAMILY FACTORS
    with tab_personal:
        st.markdown("### Personal, Demographic & Socioeconomic Factors")
        
        col1, col2 = st.columns(2)
        with col1:
            st.plotly_chart(plot_gender_academic_performance(df), use_container_width=True)
        with col2:
            st.plotly_chart(plot_parental_education_vs_grade(df), use_container_width=True)
            
        col3, col4 = st.columns(2)
        with col3:
            # Home address type (Urban vs Rural)
            st.plotly_chart(plot_categorical_vs_grade(df, cat_col="address", grade_col="G3"), use_container_width=True)
        with col4:
            # Internet access at home
            st.plotly_chart(plot_categorical_vs_grade(df, cat_col="internet", grade_col="G3"), use_container_width=True)
            
        # Health and Lifestyle Factors
        st.markdown("#### 🏃 Lifestyle, Family Relations & Health Status")
        lifestyle_features = ["famrel", "freetime", "goout", "Dalc", "Walc", "health"]
        sel_life = st.selectbox("Select Lifestyle Dimension:", lifestyle_features, format_func=lambda x: f"{x} - {config.FEATURE_DESCRIPTIONS.get(x, '')}")
        st.plotly_chart(plot_categorical_vs_grade(df, cat_col=sel_life, grade_col="G3"), use_container_width=True)
        
    # TAB 3: CORRELATION MATRIX
    with tab_correlation:
        st.markdown("### 🔥 Pearson Correlation Heatmap")
        st.markdown(
            "Examine bivariate linear correlations between all numerical features. "
            "Hover over cells to inspect exact correlation values ($r \\in [-1, +1]$)."
        )
        
        num_cols = df.select_dtypes(include=["number"]).columns.tolist()
        st.plotly_chart(plot_correlation_heatmap(df, num_cols), use_container_width=True)
        
        st.markdown("#### 🏆 Ranked Correlation with Final Grade (G3)")
        corr_table = compute_correlations_with_target(df, target="G3")
        st.dataframe(corr_table, use_container_width=True)
        
    # TAB 4: AUTOMATED OBSERVATIONS
    with tab_observations:
        st.markdown("### 💡 Automated Empirical Observations")
        st.markdown(
            "These findings are dynamically computed from the active dataset. "
            "They synthesize high-impact patterns while strictly adhering to scientific reporting standards."
        )
        
        observations = generate_automated_observations(df)
        for i, obs in enumerate(observations, 1):
            st.markdown(f"**{i}.** {obs}")
            st.write("")
            
        st.info(
            "📌 **Academic Integrity Reminder:** While statistical correlations highlight significant associations "
            "(such as study time or failure histories), they do not prove causality. Models should be utilized as "
            "diagnostic early-warning instruments to assist faculty and advisors, not as automated arbiters of student potential."
        )
