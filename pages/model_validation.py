"""
Page 9: Ensemble Learning, Cross-Validation & Metric Auditing
Compares Random Forest vs Single Decision Tree, 5-Fold Stratified Cross-Validation, and Feature Importances.
"""
import streamlit as st
import pandas as pd
import numpy as np
import config
from modules.ensemble import (
    run_stratified_kfold_cv,
    train_ensemble_random_forest,
    plot_feature_importances
)
from modules.classification import train_all_classifiers
from modules.evaluation import (
    build_model_comparison_table,
    plot_metrics_comparison,
    explain_educational_confusion_matrix
)
from utils.visualizations import plot_confusion_matrix


def render():
    st.title("🏆 Modules 7 & 9: Model Comparison, Ensembles & Validation")
    st.markdown(
        "Evaluate ensemble learning (Random Forest vs Single Decision Tree), conduct **5-Fold Stratified Cross-Validation**, "
        "inspect feature importances, and rank models across educational performance metrics."
    )
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please select a dataset from Dataset Management.")
        return
        
    tab_ensemble, tab_cv, tab_leaderboard, tab_confusion = st.tabs([
        "🌲 Random Forest vs Decision Tree",
        "🔄 5-Fold Stratified Cross-Validation",
        "📊 Multi-Model Evaluation Leaderboard",
        "🎯 Educational Confusion Matrix Analysis"
    ])
    
    features = config.EARLY_WARNING_FEATURES
    
    # TAB 1: RANDOM FOREST ENSEMBLE
    with tab_ensemble:
        st.markdown("### 🌲 Random Forest Classifier (Bagging Ensemble)")
        st.markdown(
            "Random Forests aggregate 100 decorrelated decision trees, dramatically reducing variance "
            "and outperforming single decision trees on complex student behavioral interactions."
        )
        
        if st.button("🚀 Train Random Forest Ensemble", type="primary"):
            with st.spinner("Fitting 100 decision trees and calculating feature importances..."):
                rf_bundle = train_ensemble_random_forest(df, features)
                st.session_state["rf_bundle"] = rf_bundle
                
        rf_bundle = st.session_state.get("rf_bundle")
        if rf_bundle is not None:
            m = rf_bundle["metrics"]
            
            k1, k2, k3, k4, k5 = st.columns(5)
            k1.metric("Test Accuracy", f"{m['accuracy'] * 100:.1f}%", delta=f"Train: {m['train_accuracy']*100:.1f}%")
            k2.metric("Fail Recall (Catch Rate)", f"{m['recall_fail'] * 100:.1f}%")
            k3.metric("Fail Precision", f"{m['precision_fail'] * 100:.1f}%")
            k4.metric("Macro F1-Score", f"{m['f1_macro'] * 100:.1f}%")
            k5.metric("ROC-AUC", f"{m['roc_auc']:.3f}")
            
            st.plotly_chart(plot_feature_importances(rf_bundle["feature_importances_df"], top_n=15), use_container_width=True)
            
    # TAB 2: 5-FOLD STRATIFIED CROSS-VALIDATION
    with tab_cv:
        st.markdown("### 🔄 5-Fold Stratified Cross-Validation")
        st.markdown(
            "To prove model generalization without data leakage, we perform 5-fold cross-validation. "
            "Preprocessing pipelines are refit inside each fold."
        )
        
        c_algo, c_folds = st.columns([2, 1])
        with c_algo:
            cv_algo = st.selectbox("Select Model to Cross-Validate:", ["random_forest", "decision_tree"], format_func=lambda x: "Random Forest Ensemble" if x == "random_forest" else "Single Decision Tree")
        with c_folds:
            n_folds = st.slider("Folds (K):", 3, 10, 5)
            
        if st.button("🚀 Run Stratified Cross-Validation", type="primary"):
            with st.spinner(f"Running {n_folds}-Fold Stratified CV..."):
                cv_res = run_stratified_kfold_cv(cv_algo, df, features, n_splits=n_folds)
                st.session_state["active_cv_res"] = cv_res
                
        cv_res = st.session_state.get("active_cv_res")
        if cv_res is not None:
            k1, k2, k3, k4 = st.columns(4)
            k1.metric("Validation Accuracy", f"{cv_res['val_accuracy_mean']*100:.1f}% ± {cv_res['val_accuracy_std']*100:.1f}%")
            k2.metric("Validation Fail Recall", f"{cv_res['val_fail_recall_mean']*100:.1f}% ± {cv_res['val_fail_recall_std']*100:.1f}%")
            k3.metric("Validation Macro F1", f"{cv_res['val_macro_f1_mean']*100:.1f}% ± {cv_res['val_macro_f1_std']*100:.1f}%")
            k4.metric("Generalization Gap", f"{cv_res['generalization_gap']*100:.1f}%", help="Difference between train and val accuracy")
            
            # Folds breakdown table
            fold_df = pd.DataFrame({
                "Fold": [f"Fold {i+1}" for i in range(len(cv_res["fold_accuracies"]))],
                "Accuracy": [f"{a*100:.1f}%" for a in cv_res["fold_accuracies"]],
                "Fail Recall": [f"{r*100:.1f}%" for r in cv_res["fold_fail_recalls"]]
            })
            st.dataframe(fold_df, use_container_width=True)
            
    # TAB 3: MULTI-MODEL LEADERBOARD
    with tab_leaderboard:
        st.markdown("### 📊 Multi-Model Performance Leaderboard")
        st.markdown(
            "Comprehensive evaluation across all models on the identical stratified test holdout."
        )
        
        # Ensure classifiers are trained
        all_clf = st.session_state.get("all_classifiers_res")
        if all_clf is None:
            with st.spinner("Training baseline classifiers..."):
                all_clf = train_all_classifiers(df, features)
                st.session_state["all_classifiers_res"] = all_clf
                
        # Include random forest if trained
        models_for_eval = dict(all_clf)
        if rf_bundle is not None:
            models_for_eval["random_forest"] = rf_bundle
            
        leaderboard_df = build_model_comparison_table(models_for_eval)
        
        # Interactive metric sorting
        sort_metric = st.selectbox(
            "Sort Leaderboard By:",
            options=["Fail Recall (At-Risk Catch)", "Accuracy", "Fail F1-Score", "Macro F1-Score", "ROC-AUC"],
            index=0
        )
        
        metric_col_map = {
            "Fail Recall (At-Risk Catch)": "_raw_rec_fail",
            "Accuracy": "_raw_acc",
            "Fail F1-Score": "_raw_f1_fail",
            "Macro F1-Score": "_raw_f1_macro",
            "ROC-AUC": "_raw_auc"
        }
        sorted_leaderboard = leaderboard_df.sort_values(by=metric_col_map[sort_metric], ascending=False)
        
        display_cols = [c for c in sorted_leaderboard.columns if not c.startswith("_raw_")]
        st.dataframe(sorted_leaderboard[display_cols], use_container_width=True)
        
        st.plotly_chart(plot_metrics_comparison(leaderboard_df), use_container_width=True)
        
    # TAB 4: EDUCATIONAL CONFUSION MATRIX
    with tab_confusion:
        st.markdown("### 🎯 Educational Interpretation of Confusion Matrix")
        st.markdown(
            "Translate statistical TP, FP, TN, FN metrics into real-world pedagogical consequences."
        )
        
        ref_model = st.selectbox(
            "Inspect Confusion Matrix for:",
            options=list(models_for_eval.keys()),
            format_func=lambda x: x.replace("_", " ").title()
        )
        
        sel_cm = models_for_eval[ref_model]["metrics"]
        cm_matrix = models_for_eval[ref_model].get("confusion_matrix")
        
        if cm_matrix is None:
            # Reconstruct from metrics
            cm_matrix = np.array([
                [sel_cm.get("tn", 0), sel_cm.get("fp", 0)],
                [sel_cm.get("fn", 0), sel_cm.get("tp", 0)]
            ])
            
        st.plotly_chart(plot_confusion_matrix(cm_matrix), use_container_width=True)
        
        interp = explain_educational_confusion_matrix(cm_matrix)
        
        c1, c2 = st.columns(2)
        with c1:
            st.success(f"**{interp['true_negatives']['term']} ({interp['true_negatives']['count']} students / {interp['true_negatives']['pct']}%)**\n\n{interp['true_negatives']['impact']}")
            st.warning(f"**{interp['false_negatives']['term']} ({interp['false_negatives']['count']} students / {interp['false_negatives']['pct']}%)**\n\n{interp['false_negatives']['impact']}")
        with c2:
            st.error(f"**{interp['false_positives']['term']} ({interp['false_positives']['count']} students / {interp['false_positives']['pct']}%)**\n\n{interp['false_positives']['impact']}")
            st.info(f"**{interp['true_positives']['term']} ({interp['true_positives']['count']} students / {interp['true_positives']['pct']}%)**\n\n{interp['true_positives']['impact']}")
