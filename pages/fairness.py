"""
Page 7: Bias and Fairness Analysis Module
Audits algorithmic equity, demographic parity, error rate disparities, and ethical mitigation.
"""
import streamlit as st
import pandas as pd
import numpy as np
import config
from modules.classification import train_single_classifier
from modules.fairness import (
    evaluate_group_fairness,
    compute_fairness_disparities,
    plot_fairness_metrics,
    get_fairness_guidelines_and_mitigation
)


def render():
    st.title("⚖️ Module 7: Bias & Fairness Analysis")
    st.markdown(
        "Evaluate whether model predictions, error rates, and intervention triggers exhibit disparities "
        "across demographic and socioeconomic subgroups (Gender, School, Address, Family Background, Parental Education)."
    )
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please select a dataset from Dataset Management.")
        return
        
    # Get or train a classifier for auditing
    clf_bundle = st.session_state.get("active_single_clf")
    if clf_bundle is None:
        with st.spinner("Training baseline model for fairness evaluation..."):
            clf_bundle = train_single_classifier(
                algorithm="logistic_regression",
                df=df,
                features=config.EARLY_WARNING_FEATURES,
                test_size=0.25,
                random_state=config.DEFAULT_RANDOM_STATE
            )
            st.session_state["active_single_clf"] = clf_bundle
            
    st.info(f"Auditing Classifier: **{clf_bundle.get('algorithm', 'Logistic Regression').replace('_', ' ').title()}** | Test Cohort Size: **{len(clf_bundle['y_test'])}** students")
    
    tab_audit, tab_disparity, tab_guidelines = st.tabs([
        "🔍 Subgroup Demographic Audit",
        "📊 Disparity Metrics & Charts",
        "📜 Institutional Ethics & Bias Mitigation"
    ])
    
    # TAB 1: SUBGROUP AUDIT
    with tab_audit:
        st.markdown("### 🔍 Demographic & Socioeconomic Slicing")
        
        audit_col = st.selectbox(
            "Select Demographic Slicing Feature:",
            options=config.DEMOGRAPHIC_AUDIT_FEATURES,
            format_func=lambda x: f"{x} - {config.FEATURE_DESCRIPTIONS.get(x, '')}"
        )
        
        try:
            fairness_df = evaluate_group_fairness(
                df_test=clf_bundle["X_test"],
                y_true=clf_bundle["y_test"],
                y_pred=clf_bundle["y_pred_test"],
                demographic_col=audit_col
            )
            
            st.dataframe(
                fairness_df[[
                    "Subgroup", "Sample Size (N)", "Proportion (%)",
                    "Selection Rate (Predicted Pass)", "Accuracy",
                    "Fail Recall (At-Risk Catch)", "Recall (Pass)",
                    "False Positive Rate (FPR)", "False Negative Rate (FNR)"
                ]],
                use_container_width=True
            )
            
            st.plotly_chart(plot_fairness_metrics(fairness_df, audit_col), use_container_width=True)
            
        except Exception as e:
            st.error(f"Could not compute fairness audit for '{audit_col}': {str(e)}")
            
    # TAB 2: DISPARITY METRICS
    with tab_disparity:
        st.markdown("### 📊 Algorithmic Fairness Indices")
        st.markdown(
            "Quantitative evaluation against federal and institutional fairness standards: "
            "**Demographic Parity**, **Equal Opportunity (TPR Parity)**, and **Predictive Parity**."
        )
        
        try:
            disp_metrics = compute_fairness_disparities(fairness_df)
            
            k1, k2, k3 = st.columns(3)
            with k1:
                ratio = disp_metrics.get("disparate_impact_ratio", 1.0)
                meets_80 = disp_metrics.get("meets_four_fifths_rule", True)
                k1.metric(
                    "Disparate Impact Ratio",
                    f"{ratio:.3f}",
                    delta="Meets 80% Rule" if meets_80 else "Disparity Alert (<0.80)",
                    delta_color="normal" if meets_80 else "inverse"
                )
            with k2:
                k2.metric(
                    "Equal Opportunity Difference",
                    f"{disp_metrics.get('equal_opportunity_difference', 0.0):.3f}",
                    help="Difference in True Positive Rate between subgroups (0 = perfect equality)"
                )
            with k3:
                k3.metric(
                    "Predictive Parity Difference",
                    f"{disp_metrics.get('predictive_parity_difference', 0.0):.3f}",
                    help="Difference in Precision between subgroups"
                )
                
            st.markdown(f"**Interpretation:** {disp_metrics.get('interpretation', '')}")
            
        except Exception:
            st.info("Select a feature with at least two populated subgroups to view disparity indices.")
            
    # TAB 3: ETHICAL GUIDELINES
    with tab_guidelines:
        st.markdown("### 📜 Institutional Ethics & Bias Mitigation Guidelines")
        guidelines = get_fairness_guidelines_and_mitigation()
        for g in guidelines:
            st.markdown(f"#### {g['title']}")
            st.markdown(g["body"])
            st.divider()
