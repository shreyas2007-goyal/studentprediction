"""
Page 5: Regression Analysis (Continuous Grade Prediction)
Implements Simple Linear Regression and Multiple Linear Regression with evaluation and residual diagnostics.
"""
import streamlit as st
import pandas as pd
import numpy as np
import config
from modules.regression import (
    train_simple_linear_regression,
    train_multiple_linear_regression,
    plot_actual_vs_predicted,
    plot_residuals,
    plot_feature_coefficients,
    save_regression_model
)


def render():
    st.title("📉 Module 5: Regression Analysis (Grade Prediction)")
    st.markdown(
        "Formulate and evaluate regression models to predict the continuous student final grade ($G3 \\in [0, 20]$). "
        "Examine univariate relationships and multivariate feature influence."
    )
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please select a dataset from Dataset Management.")
        return
        
    tab_slr, tab_mlr = st.tabs([
        "📏 Simple Linear Regression (Univariate)",
        "📊 Multiple Linear Regression (Multivariate)"
    ])
    
    # TAB 1: SIMPLE LINEAR REGRESSION
    with tab_slr:
        st.markdown("### 📏 Simple Linear Regression (OLS)")
        st.markdown(
            "Select a single continuous explanatory feature $X$ to estimate final grade $G3 = \\beta_0 + \\beta_1 X$."
        )
        
        num_candidates = [c for c in df.select_dtypes(include=["number"]).columns if c not in ["G3", "passed"]]
        default_idx = num_candidates.index("studytime") if "studytime" in num_candidates else 0
        
        c1, c2 = st.columns([2, 1])
        with c1:
            sel_feature = st.selectbox(
                "Select Explanatory Variable (X):",
                options=num_candidates,
                index=default_idx,
                format_func=lambda x: f"{x} - {config.FEATURE_DESCRIPTIONS.get(x, '')}"
            )
        with c2:
            test_size_slr = st.slider("Test Split Size:", 0.10, 0.40, 0.20, 0.05, key="slr_test_size")
            
        slr_res = train_simple_linear_regression(
            df=df,
            feature=sel_feature,
            test_size=test_size_slr,
            random_state=config.DEFAULT_RANDOM_STATE
        )
        m = slr_res["metrics"]
        
        # Display regression equation
        st.success(f"📐 **Fitted Ordinary Least Squares Line:** `{m['formula']}`")
        
        # KPI metrics row
        k1, k2, k3, k4 = st.columns(4)
        k1.metric("Test R² Score", f"{m['test_r2']:.4f}", delta=f"Train: {m['train_r2']:.4f}")
        k2.metric("Mean Absolute Error (MAE)", f"{m['test_mae']:.3f} pts")
        k3.metric("Root Mean Squared Error (RMSE)", f"{m['test_rmse']:.3f} pts")
        k4.metric("Regression Slope (β₁)", f"{m['slope']:.4f}")
        
        # Actual vs Predicted plot
        fig_slr_pred = plot_actual_vs_predicted(
            slr_res["y_test"],
            slr_res["y_pred_test"],
            title=f"Simple Linear Regression: Actual vs Predicted ({sel_feature} → G3)"
        )
        st.plotly_chart(fig_slr_pred, use_container_width=True)
        
    # TAB 2: MULTIPLE LINEAR REGRESSION
    with tab_mlr:
        st.markdown("### 📊 Multiple Linear Regression (Multivariate)")
        st.markdown(
            "Predict $G3$ utilizing an end-to-end Scikit-Learn `ColumnTransformer` preprocessing pipeline "
            "with `StandardScaler` for numeric features and `OneHotEncoder` for categorical factors."
        )
        
        stage_mode = st.radio(
            "Select Modeling Stage:",
            options=["Early Warning Mode (30 Features, strictly no G1/G2)", "Academic Performance Mode (32 Features, includes G1 & G2)", "Custom Feature Selection"],
            index=0,
            horizontal=True
        )
        
        if "Early Warning" in stage_mode:
            mlr_features = config.EARLY_WARNING_FEATURES
        elif "Academic Performance" in stage_mode:
            mlr_features = config.ACADEMIC_STAGE_FEATURES
        else:
            all_available = [c for c in df.columns if c not in ["G3", "passed"]]
            mlr_features = st.multiselect("Select Features for Multiple Regression:", all_available, default=config.BASE_NUMERICAL_FEATURES)
            
        test_size_mlr = st.slider("Test Split Size (MLR):", 0.10, 0.40, 0.20, 0.05, key="mlr_test_size")
        
        if st.button("🚀 Train Multiple Linear Regression Model", type="primary"):
            with st.spinner("Training regression pipeline and fitting coefficients..."):
                mlr_res = train_multiple_linear_regression(
                    df=df,
                    features=mlr_features,
                    test_size=test_size_mlr,
                    random_state=config.DEFAULT_RANDOM_STATE
                )
                st.session_state["active_mlr_bundle"] = mlr_res
                
        mlr_bundle = st.session_state.get("active_mlr_bundle")
        if mlr_bundle is not None:
            m_mlr = mlr_bundle["metrics"]
            
            k1, k2, k3, k4 = st.columns(4)
            k1.metric("Test R² Score", f"{m_mlr['test_r2']:.4f}", delta=f"Train: {m_mlr['train_r2']:.4f}")
            k2.metric("Mean Absolute Error (MAE)", f"{m_mlr['test_mae']:.3f} pts")
            k3.metric("Root Mean Squared Error (RMSE)", f"{m_mlr['test_rmse']:.3f} pts")
            k4.metric("Features Utilized", f"{m_mlr['features_count']} ({m_mlr['encoded_features_count']} Encoded)")
            
            col_left, col_right = st.columns(2)
            with col_left:
                fig_act_pred = plot_actual_vs_predicted(
                    mlr_bundle["y_test"],
                    mlr_bundle["y_pred_test"],
                    title="Actual vs Predicted Final Grades (G3)"
                )
                st.plotly_chart(fig_act_pred, use_container_width=True)
                
            with col_right:
                fig_res = plot_residuals(
                    mlr_bundle["y_pred_test"],
                    mlr_bundle["residuals"]
                )
                st.plotly_chart(fig_res, use_container_width=True)
                
            # Coefficients Bar Chart & Table
            st.markdown("#### ⚖️ Standardized Feature Coefficients (Influence on G3)")
            st.plotly_chart(plot_feature_coefficients(mlr_bundle["coefficients_df"], top_n=15), use_container_width=True)
            
            with st.expander("🔍 View Complete Feature Coefficients Table"):
                st.dataframe(mlr_bundle["coefficients_df"], use_container_width=True)
                
            # Save model button
            if st.button("💾 Save Trained Regression Model to Disk"):
                save_path = config.REGRESSION_MODELS_DIR / f"mlr_{dataset_name.lower()}_model.joblib"
                save_regression_model(mlr_bundle, save_path)
                st.success(f"Model and preprocessing pipeline saved successfully to `{save_path}`!")
