"""
Page 6: Classification Analysis (Pass / Fail Prediction)
Implements Logistic Regression, Decision Tree Classifier, and Support Vector Machine (SVM).
"""
import streamlit as st
import pandas as pd
import numpy as np
import config
from modules.classification import (
    train_single_classifier,
    train_all_classifiers,
    save_classification_model
)
from utils.visualizations import plot_confusion_matrix, plot_roc_curves


def render():
    st.title("⚖️ Module 6: Classification Analysis (Pass / Fail)")
    st.markdown(
        "Classify students into **Pass** ($G3 \\ge 10$) and **Fail** ($G3 < 10$) categories. "
        "Train and evaluate three distinct algorithmic paradigms: Linear Probabilistic (Logistic Regression), "
        "Non-linear Rule-based (Decision Trees), and Maximum-Margin Hyperplanes (Support Vector Machines)."
    )
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please select a dataset from Dataset Management.")
        return
        
    c_mode, c_split = st.columns([2, 1])
    with c_mode:
        stage_mode = st.radio(
            "Feature Availability Stage:",
            options=["Early Warning Mode (30 Features, strictly no G1/G2)", "Academic Performance Mode (32 Features, includes G1 & G2)"],
            index=0,
            horizontal=True
        )
    with c_split:
        test_size = st.slider("Stratified Test Split:", 0.10, 0.40, 0.20, 0.05, key="clf_test_size")
        
    features = config.EARLY_WARNING_FEATURES if "Early Warning" in stage_mode else config.ACADEMIC_STAGE_FEATURES
    
    tab_single, tab_compare_three = st.tabs([
        "🔬 Individual Classifier Training & Diagnostics",
        "⚖️ Tri-Model Side-by-Side Comparison"
    ])
    
    # TAB 1: INDIVIDUAL CLASSIFIER
    with tab_single:
        st.markdown("### 🔬 Train Individual Classifier")
        
        algo_choice = st.selectbox(
            "Select Classification Algorithm:",
            options=["logistic_regression", "decision_tree", "svm"],
            format_func=lambda x: {
                "logistic_regression": "Logistic Regression (L2 Regularized)",
                "decision_tree": "Decision Tree Classifier (CART)",
                "svm": "Support Vector Machine (RBF Kernel)"
            }.get(x, x)
        )
        
        c_param1, c_param2 = st.columns(2)
        with c_param1:
            balanced_weights = st.checkbox("Apply Class Weight Balancing (Balanced Weights)", value=True)
            class_weight = "balanced" if balanced_weights else None
        with c_param2:
            tree_depth = st.slider("Tree Max Depth (if Decision Tree):", 2, 12, 5) if algo_choice == "decision_tree" else 5
            svm_kernel = st.selectbox("SVM Kernel (if SVM):", ["rbf", "linear", "poly"]) if algo_choice == "svm" else "rbf"
            
        if st.button("🚀 Train Selected Classifier", type="primary"):
            with st.spinner("Fitting preprocessing pipeline and training classifier..."):
                res = train_single_classifier(
                    algorithm=algo_choice,
                    df=df,
                    features=features,
                    test_size=test_size,
                    random_state=config.DEFAULT_RANDOM_STATE,
                    class_weight=class_weight,
                    tree_max_depth=tree_depth,
                    svm_kernel=svm_kernel
                )
                st.session_state["active_single_clf"] = res
                
        single_res = st.session_state.get("active_single_clf")
        if single_res is not None:
            m = single_res["metrics"]
            
            # Metrics KPIs
            k1, k2, k3, k4, k5 = st.columns(5)
            k1.metric("Overall Accuracy", f"{m['accuracy'] * 100:.1f}%", delta=f"Train: {m['train_accuracy']*100:.1f}%")
            k2.metric("Fail Recall (Catch Rate)", f"{m['recall_fail'] * 100:.1f}%", help="Proportion of actual failing students caught")
            k3.metric("Fail Precision", f"{m['precision_fail'] * 100:.1f}%")
            k4.metric("Fail F1-Score", f"{m['f1_fail'] * 100:.1f}%")
            k5.metric("ROC-AUC", f"{m['roc_auc']:.3f}")
            
            c_cm, c_rep = st.columns([1, 1.2])
            with c_cm:
                st.plotly_chart(
                    plot_confusion_matrix(single_res["confusion_matrix"]),
                    use_container_width=True
                )
            with c_rep:
                st.markdown("#### 📋 Detailed Classification Report")
                rep_df = pd.DataFrame(single_res["classification_report"]).transpose()
                st.dataframe(rep_df.round(3), use_container_width=True)
                
            # Save model
            if st.button("💾 Save Trained Classifier Model"):
                save_path = config.CLASSIFICATION_MODELS_DIR / f"{algo_choice}_{dataset_name.lower()}_model.joblib"
                save_classification_model(single_res, save_path)
                st.success(f"Classifier saved successfully to `{save_path}`!")
                
    # TAB 2: TRI-MODEL COMPARISON
    with tab_compare_three:
        st.markdown("### ⚖️ Tri-Model Side-by-Side Comparison")
        st.markdown(
            "Train all three algorithms using identical stratified train-test splits and evaluate "
            "comparative ROC curves and confusion matrix balances."
        )
        
        if st.button("🚀 Train and Compare All 3 Classifiers", type="primary"):
            with st.spinner("Training Logistic Regression, Decision Tree, and SVM..."):
                all_res = train_all_classifiers(
                    df=df,
                    features=features,
                    test_size=test_size,
                    random_state=config.DEFAULT_RANDOM_STATE
                )
                st.session_state["all_classifiers_res"] = all_res
                
        all_res = st.session_state.get("all_classifiers_res")
        if all_res is not None:
            # Multi-model ROC Curves
            roc_dict = {
                "Logistic Regression": (all_res["logistic_regression"]["fpr"], all_res["logistic_regression"]["tpr"], all_res["logistic_regression"]["roc_auc"]),
                "Decision Tree": (all_res["decision_tree"]["fpr"], all_res["decision_tree"]["tpr"], all_res["decision_tree"]["roc_auc"]),
                "SVM (RBF)": (all_res["svm"]["fpr"], all_res["svm"]["tpr"], all_res["svm"]["roc_auc"]),
            }
            st.plotly_chart(plot_roc_curves(roc_dict), use_container_width=True)
            
            # Confusion matrix comparison
            c1, c2, c3 = st.columns(3)
            with c1:
                st.markdown("**Logistic Regression**")
                st.plotly_chart(plot_confusion_matrix(all_res["logistic_regression"]["confusion_matrix"]), use_container_width=True)
            with c2:
                st.markdown("**Decision Tree**")
                st.plotly_chart(plot_confusion_matrix(all_res["decision_tree"]["confusion_matrix"]), use_container_width=True)
            with c3:
                st.markdown("**Support Vector Machine**")
                st.plotly_chart(plot_confusion_matrix(all_res["svm"]["confusion_matrix"]), use_container_width=True)
                
            st.markdown("---")
            st.markdown(
                """
                > [!IMPORTANT]
                > **Why Prioritize Fail Recall in Academic Early Warning Systems?**
                > 
                > - **The Asymmetric Cost of Errors:** In early warning systems, a **False Negative for Fail** (a struggling student predicted to Pass) means the institution takes no action, and the student fails. Conversely, a **False Positive for Fail** (a passing student flagged as at-risk) merely results in extra tutoring or advisory check-ins, causing minimal harm.
                > - Therefore, models with higher **Fail Recall** (Sensitivity to failure) provide superior protective value, even if raw overall accuracy is slightly lower.
                """
            )
