"""
Classification modeling module for predicting student Pass/Fail status.
Implements Logistic Regression, Decision Tree Classifier, and Support Vector Machine (SVM).
"""
from typing import Dict, Any, List, Tuple, Optional
from pathlib import Path
import joblib
import warnings
warnings.filterwarnings("ignore", category=FutureWarning)
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.tree import DecisionTreeClassifier
from sklearn.svm import SVC
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    confusion_matrix,
    roc_curve,
    roc_auc_score,
    classification_report
)
from sklearn.model_selection import train_test_split
import config
from modules.data_cleaning import build_preprocessor_pipeline


def train_single_classifier(
    algorithm: str,
    df: pd.DataFrame,
    features: List[str],
    target: str = "passed",
    test_size: float = 0.20,
    random_state: int = config.DEFAULT_RANDOM_STATE,
    class_weight: Optional[str] = None,
    tree_max_depth: int = 5,
    svm_kernel: str = "rbf"
) -> Dict[str, Any]:
    """
    Trains one of the three core classification models inside an end-to-end preprocessing pipeline.
    
    Algorithms:
        - 'logistic_regression'
        - 'decision_tree'
        - 'svm'
    """
    excluded_targets = {target, "G3", "passed", "_ml_target_binary", "_ml_target_reg"}
    num_features = [f for f in features if f in df.select_dtypes(include=["number"]).columns and f not in excluded_targets]
    cat_features = [f for f in features if f in df.select_dtypes(exclude=["number"]).columns and f not in excluded_targets]
    
    clean_df = df[features + [target]].dropna(subset=[target])
    X = clean_df[features]
    y = clean_df[target].values.astype(int)
    
    # Stratified Train-Test Split when both classes have >= 2 members
    unique_cls, cls_counts = np.unique(y, return_counts=True)
    stratify_arg = y if (len(unique_cls) >= 2 and np.min(cls_counts) >= 2) else None
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=random_state, stratify=stratify_arg
    )
    
    preprocessor = build_preprocessor_pipeline(num_features, cat_features, scale_numeric=True)
    X_train_trans = preprocessor.fit_transform(X_train)
    X_test_trans = preprocessor.transform(X_test)
    
    # Initialize algorithm
    if algorithm == "logistic_regression":
        model = LogisticRegression(
            max_iter=1000,
            class_weight=class_weight,
            random_state=random_state,
            solver="lbfgs"
        )
    elif algorithm == "decision_tree":
        model = DecisionTreeClassifier(
            max_depth=tree_max_depth,
            min_samples_split=5,
            min_samples_leaf=4,
            class_weight=class_weight,
            random_state=random_state
        )
    elif algorithm == "svm":
        # RBF SVC with internal 5-fold Platt scaling is O(n^2–n^3); cap to stratified 1500 rows for fast responsive inference
        svm_max_rows = 1500
        if len(y_train) > svm_max_rows:
            _, X_fit, _, y_fit = train_test_split(
                X_train_trans,
                y_train,
                test_size=svm_max_rows,
                random_state=random_state,
                stratify=y_train if (len(np.unique(y_train)) >= 2 and np.min(np.unique(y_train, return_counts=True)[1]) >= 2) else None,
            )
        else:
            X_fit, y_fit = X_train_trans, y_train
        model = SVC(
            kernel=svm_kernel,
            probability=True,
            class_weight=class_weight,
            cache_size=200,
            random_state=random_state
        )
        model.fit(X_fit, y_fit)
    else:
        raise ValueError(f"Unsupported algorithm '{algorithm}'. Choose from 'logistic_regression', 'decision_tree', 'svm'.")

    if algorithm != "svm":
        model.fit(X_train_trans, y_train)
    
    y_pred_train = model.predict(X_train_trans)
    y_pred_test = model.predict(X_test_trans)
    
    # Probabilities for Fail (class 0) and Pass (class 1)
    if hasattr(model, "predict_proba") and len(np.unique(y_test)) > 1:
        y_prob_test = model.predict_proba(X_test_trans)[:, 1]  # Prob of Pass (class 1)
        y_prob_fail_test = model.predict_proba(X_test_trans)[:, 0]  # Prob of Fail (class 0)
        auc_score = round(float(roc_auc_score(y_test, y_prob_test)), 4)
        fpr, tpr, _ = roc_curve(y_test, y_prob_test)
    else:
        y_prob_test = None
        y_prob_fail_test = None
        auc_score = 0.5
        fpr, tpr = np.array([0, 1]), np.array([0, 1])
        
    cm = confusion_matrix(y_test, y_pred_test, labels=[0, 1])
    tn, fp, fn, tp = cm.ravel()
    
    # Metrics
    metrics = {
        "algorithm": algorithm,
        "accuracy": round(float(accuracy_score(y_test, y_pred_test)), 4),
        "precision_macro": round(float(precision_score(y_test, y_pred_test, average="macro", zero_division=0)), 4),
        "recall_macro": round(float(recall_score(y_test, y_pred_test, average="macro", zero_division=0)), 4),
        "f1_macro": round(float(f1_score(y_test, y_pred_test, average="macro", zero_division=0)), 4),
        "precision_fail": round(float(precision_score(y_test, y_pred_test, pos_label=0, zero_division=0)), 4),
        "recall_fail": round(float(recall_score(y_test, y_pred_test, pos_label=0, zero_division=0)), 4),  # Critical for at-risk
        "f1_fail": round(float(f1_score(y_test, y_pred_test, pos_label=0, zero_division=0)), 4),
        "precision_pass": round(float(precision_score(y_test, y_pred_test, pos_label=1, zero_division=0)), 4),
        "recall_pass": round(float(recall_score(y_test, y_pred_test, pos_label=1, zero_division=0)), 4),
        "f1_pass": round(float(f1_score(y_test, y_pred_test, pos_label=1, zero_division=0)), 4),
        "roc_auc": auc_score,
        "tn": int(tn),
        "fp": int(fp),
        "fn": int(fn),
        "tp": int(tp),
        "total_test": len(y_test),
        "train_accuracy": round(float(accuracy_score(y_train, y_pred_train)), 4),
    }
    
    report_dict = classification_report(
        y_test, y_pred_test, labels=[0, 1], target_names=["Fail (<Cutoff)", "Pass (≥Cutoff)"], output_dict=True, zero_division=0
    )
    
    return {
        "algorithm": algorithm,
        "model": model,
        "preprocessor": preprocessor,
        "features": features,
        "metrics": metrics,
        "confusion_matrix": cm,
        "fpr": fpr,
        "tpr": tpr,
        "roc_auc": auc_score,
        "classification_report": report_dict,
        "X_test": X_test,
        "y_test": y_test,
        "y_pred_test": y_pred_test,
        "y_prob_test": y_prob_test,
        "y_prob_fail_test": y_prob_fail_test,
    }


def train_all_classifiers(
    df: pd.DataFrame,
    features: List[str],
    target: str = "passed",
    test_size: float = 0.20,
    random_state: int = config.DEFAULT_RANDOM_STATE,
    precomputed: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Dict[str, Any]]:
    """Trains all three baseline classifiers for side-by-side comparison, reusing any precomputed bundle."""
    results = dict(precomputed or {})
    for algo in ["logistic_regression", "decision_tree", "svm"]:
        if algo in results and results[algo] is not None:
            continue
        results[algo] = train_single_classifier(
            algorithm=algo,
            df=df,
            features=features,
            target=target,
            test_size=test_size,
            random_state=random_state
        )
    return results


def save_classification_model(model_bundle: Dict[str, Any], filepath: Path) -> str:
    """Serializes classification model bundle using joblib with HMAC integrity signature."""
    from modules.model_store import sign_model_file
    filepath.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model_bundle, filepath)
    sign_model_file(filepath)
    return str(filepath)


def load_classification_model(filepath: Path) -> Dict[str, Any]:
    """Verifies HMAC signature before deserializing saved classification model bundle."""
    from modules.model_store import verify_model_file
    if not verify_model_file(filepath):
        raise ValueError("Model integrity verification failed: missing or invalid HMAC signature.")
    return joblib.load(filepath)
