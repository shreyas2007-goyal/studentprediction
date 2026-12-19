"""
Ensemble Learning, Stratified Cross-Validation, and Feature Importance module.
Implements Random Forest Classifier vs Decision Tree with 5-Fold Stratified Cross-Validation.
"""
from typing import Dict, Any, List, Tuple
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.tree import DecisionTreeClassifier
from sklearn.model_selection import StratifiedKFold
from sklearn.inspection import permutation_importance
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score
)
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
from modules.data_cleaning import build_preprocessor_pipeline
from utils.visualizations import apply_academic_styling


def run_stratified_kfold_cv(
    model_type: str,
    df: pd.DataFrame,
    features: List[str],
    target: str = "passed",
    n_splits: int = 5,
    random_state: int = config.DEFAULT_RANDOM_STATE
) -> Dict[str, Any]:
    """
    Executes rigorous Stratified K-Fold Cross-Validation, calculating Mean ± Standard Deviation
    across accuracy, precision, recall (Fail class), and F1-score without data leakage.
    """
    excluded_targets = {target, "G3", "passed", "_ml_target_binary", "_ml_target_reg"}
    num_features = [f for f in features if f in df.select_dtypes(include=["number"]).columns and f not in excluded_targets]
    cat_features = [f for f in features if f in df.select_dtypes(exclude=["number"]).columns and f not in excluded_targets]
    
    clean_df = df[features + [target]].dropna(subset=[target])
    X = clean_df[features]
    y = clean_df[target].values.astype(int)
    
    _, counts = np.unique(y, return_counts=True)
    effective_splits = max(2, min(n_splits, int(np.min(counts)))) if len(counts) > 1 else 2
    skf = StratifiedKFold(n_splits=effective_splits, shuffle=True, random_state=random_state)
    
    accuracies = []
    precisions_fail = []
    recalls_fail = []
    f1s_fail = []
    f1s_macro = []
    roc_aucs = []
    train_accuracies = []
    
    for train_idx, val_idx in skf.split(X, y):
        X_train_f, X_val_f = X.iloc[train_idx], X.iloc[val_idx]
        y_train_f, y_val_f = y[train_idx], y[val_idx]

        # Bound per-fold training rows on huge datasets so 5-fold CV finishes rapidly on serverless
        if len(y_train_f) > 3000:
            rng = np.random.default_rng(random_state)
            sub_idx = rng.choice(len(y_train_f), size=3000, replace=False)
            X_train_f = X_train_f.iloc[sub_idx]
            y_train_f = y_train_f[sub_idx]

        # Fit preprocessor strictly on train fold
        preprocessor = build_preprocessor_pipeline(num_features, cat_features, scale_numeric=True)
        X_train_trans = preprocessor.fit_transform(X_train_f)
        X_val_trans = preprocessor.transform(X_val_f)
        
        if model_type == "random_forest":
            model = RandomForestClassifier(
                n_estimators=60,
                max_depth=6,
                min_samples_leaf=3,
                random_state=random_state
            )
        elif model_type == "decision_tree":
            model = DecisionTreeClassifier(
                max_depth=5,
                min_samples_leaf=4,
                random_state=random_state
            )
        elif model_type == "logistic_regression":
            model = LogisticRegression(
                max_iter=1000,
                random_state=random_state,
                solver="lbfgs"
            )
        else:
            raise ValueError(f"Unknown model_type '{model_type}'.")
            
        model.fit(X_train_trans, y_train_f)
        
        y_train_pred = model.predict(X_train_trans)
        y_val_pred = model.predict(X_val_trans)
        
        y_val_prob = model.predict_proba(X_val_trans)[:, 1] if hasattr(model, "predict_proba") else y_val_pred
        
        train_accuracies.append(accuracy_score(y_train_f, y_train_pred))
        accuracies.append(accuracy_score(y_val_f, y_val_pred))
        precisions_fail.append(precision_score(y_val_f, y_val_pred, pos_label=0, zero_division=0))
        recalls_fail.append(recall_score(y_val_f, y_val_pred, pos_label=0, zero_division=0))
        f1s_fail.append(f1_score(y_val_f, y_val_pred, pos_label=0, zero_division=0))
        f1s_macro.append(f1_score(y_val_f, y_val_pred, average="macro", zero_division=0))
        roc_aucs.append(roc_auc_score(y_val_f, y_val_prob) if len(np.unique(y_val_f)) > 1 else 0.5)
        
    cv_summary = {
        "model_type": model_type,
        "n_splits": n_splits,
        "train_accuracy_mean": round(float(np.mean(train_accuracies)), 4),
        "val_accuracy_mean": round(float(np.mean(accuracies)), 4),
        "val_accuracy_std": round(float(np.std(accuracies)), 4),
        "val_fail_precision_mean": round(float(np.mean(precisions_fail)), 4),
        "val_fail_precision_std": round(float(np.std(precisions_fail)), 4),
        "val_fail_recall_mean": round(float(np.mean(recalls_fail)), 4),
        "val_fail_recall_std": round(float(np.std(recalls_fail)), 4),
        "val_fail_f1_mean": round(float(np.mean(f1s_fail)), 4),
        "val_fail_f1_std": round(float(np.std(f1s_fail)), 4),
        "val_macro_f1_mean": round(float(np.mean(f1s_macro)), 4),
        "val_macro_f1_std": round(float(np.std(f1s_macro)), 4),
        "val_roc_auc_mean": round(float(np.mean(roc_aucs)), 4),
        "val_roc_auc_std": round(float(np.std(roc_aucs)), 4),
        "generalization_gap": round(float(np.mean(train_accuracies) - np.mean(accuracies)), 4),
        "fold_accuracies": [round(float(a), 4) for a in accuracies],
        "fold_fail_recalls": [round(float(r), 4) for r in recalls_fail],
    }
    
    return cv_summary


def train_ensemble_random_forest(
    df: pd.DataFrame,
    features: List[str],
    target: str = "passed",
    test_size: float = 0.20,
    random_state: int = config.DEFAULT_RANDOM_STATE
) -> Dict[str, Any]:
    """
    Trains a full Random Forest model bundle with feature importance extraction.
    """
    excluded_targets = {target, "G3", "passed", "_ml_target_binary", "_ml_target_reg"}
    num_features = [f for f in features if f in df.select_dtypes(include=["number"]).columns and f not in excluded_targets]
    cat_features = [f for f in features if f in df.select_dtypes(exclude=["number"]).columns and f not in excluded_targets]
    
    clean_df = df[features + [target]].dropna(subset=[target])
    X = clean_df[features]
    y = clean_df[target].values.astype(int)
    
    from sklearn.model_selection import train_test_split
    _, counts = np.unique(y, return_counts=True)
    stratify_arg = y if (len(counts) > 1 and np.min(counts) >= 2) else None
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=random_state, stratify=stratify_arg
    )
    
    preprocessor = build_preprocessor_pipeline(num_features, cat_features, scale_numeric=True)
    X_train_trans = preprocessor.fit_transform(X_train)
    X_test_trans = preprocessor.transform(X_test)
    
    rf = RandomForestClassifier(
        n_estimators=100,
        max_depth=6,
        min_samples_leaf=3,
        random_state=random_state
    )
    rf.fit(X_train_trans, y_train)
    
    y_pred_test = rf.predict(X_test_trans)
    y_prob_test = rf.predict_proba(X_test_trans)[:, 1]
    
    # Feature importances
    try:
        raw_feat_names = preprocessor.get_feature_names_out()
        cleaned_feat_names = [f.replace("num__", "").replace("cat__", "") for f in raw_feat_names]
        feat_imp_series = pd.Series(rf.feature_importances_, index=cleaned_feat_names).sort_values(ascending=False)
        feat_imp_df = pd.DataFrame({
            "Feature": feat_imp_series.index,
            "Importance (MDI)": feat_imp_series.values.round(4)
        })
    except Exception:
        feat_imp_df = pd.DataFrame({"Feature": [f"Feature_{i}" for i in range(len(rf.feature_importances_))], "Importance (MDI)": rf.feature_importances_})
        
    metrics = {
        "accuracy": round(float(accuracy_score(y_test, y_pred_test)), 4),
        "precision_fail": round(float(precision_score(y_test, y_pred_test, pos_label=0, zero_division=0)), 4),
        "recall_fail": round(float(recall_score(y_test, y_pred_test, pos_label=0, zero_division=0)), 4),
        "f1_fail": round(float(f1_score(y_test, y_pred_test, pos_label=0, zero_division=0)), 4),
        "f1_macro": round(float(f1_score(y_test, y_pred_test, average="macro", zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, y_prob_test)), 4),
        "train_accuracy": round(float(accuracy_score(y_train, rf.predict(X_train_trans))), 4),
    }
    
    return {
        "model": rf,
        "preprocessor": preprocessor,
        "features": features,
        "metrics": metrics,
        "feature_importances_df": feat_imp_df,
        "X_test": X_test,
        "y_test": y_test,
        "y_pred_test": y_pred_test,
        "y_prob_test": y_prob_test,
        "y_prob_fail_test": rf.predict_proba(X_test_trans)[:, 0],
    }


def plot_feature_importances(feat_imp_df: pd.DataFrame, top_n: int = 15) -> go.Figure:
    """Visualizes horizontal bar chart of top Random Forest feature importances."""
    plot_df = feat_imp_df.head(top_n).sort_values(by="Importance (MDI)", ascending=True)
    
    fig = px.bar(
        plot_df,
        x="Importance (MDI)",
        y="Feature",
        orientation="h",
        color="Importance (MDI)",
        color_continuous_scale="Viridis",
        labels={"Importance (MDI)": "Mean Decrease in Impurity (Gini Importance)"}
    )
    return apply_academic_styling(
        fig,
        title=f"Top {top_n} Most Important Predictors (Random Forest Ensemble)",
        x_label="Gini Importance Score",
        y_label="Feature"
    )
