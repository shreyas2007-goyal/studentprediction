"""
Unit tests for Machine Learning models: Regression, Classification, Clustering, Ensembles, Fairness.
"""
import pytest
import pandas as pd
import numpy as np
import config
from modules.data_loader import load_dataset
from modules.regression import train_simple_linear_regression, train_multiple_linear_regression
from modules.classification import train_single_classifier
from modules.ensemble import train_ensemble_random_forest, run_stratified_kfold_cv
from modules.clustering import run_kmeans_clustering, run_hierarchical_clustering
from modules.fairness import evaluate_group_fairness, compute_fairness_disparities


@pytest.fixture(scope="module")
def math_data():
    df, _ = load_dataset("Mathematics")
    return df


def test_simple_linear_regression(math_data):
    res = train_simple_linear_regression(math_data, feature="studytime")
    assert "metrics" in res
    assert "test_r2" in res["metrics"]
    assert "test_mae" in res["metrics"]
    assert res["model"] is not None


def test_multiple_linear_regression(math_data):
    res = train_multiple_linear_regression(math_data, features=config.EARLY_WARNING_FEATURES)
    assert "metrics" in res
    assert res["metrics"]["encoded_features_count"] > 30
    assert len(res["coefficients_df"]) > 0


def test_classification_logistic_regression(math_data):
    res = train_single_classifier("logistic_regression", math_data, features=config.EARLY_WARNING_FEATURES)
    assert res["metrics"]["accuracy"] > 0.50
    assert "recall_fail" in res["metrics"]
    assert res["confusion_matrix"].shape == (2, 2)


def test_classification_decision_tree(math_data):
    res = train_single_classifier("decision_tree", math_data, features=config.EARLY_WARNING_FEATURES)
    assert res["metrics"]["accuracy"] > 0.50
    assert res["model"] is not None


def test_classification_svm(math_data):
    res = train_single_classifier("svm", math_data, features=config.EARLY_WARNING_FEATURES)
    assert res["metrics"]["accuracy"] > 0.50
    assert res["model"] is not None


def test_ensemble_random_forest(math_data):
    res = train_ensemble_random_forest(math_data, features=config.EARLY_WARNING_FEATURES)
    assert res["metrics"]["accuracy"] > 0.50
    assert len(res["feature_importances_df"]) > 0


def test_stratified_cross_validation(math_data):
    cv = run_stratified_kfold_cv("random_forest", math_data, features=config.EARLY_WARNING_FEATURES, n_splits=3)
    assert cv["val_accuracy_mean"] > 0.50
    assert len(cv["fold_accuracies"]) == 3


def test_kmeans_clustering(math_data):
    c_df, km, prof = run_kmeans_clustering(math_data, n_clusters=3)
    assert len(prof) == 3
    assert "Assigned Label" in prof.columns
    assert "Cluster_Name" in c_df.columns


def test_fairness_evaluation(math_data):
    clf = train_single_classifier("logistic_regression", math_data, features=config.EARLY_WARNING_FEATURES)
    fair_df = evaluate_group_fairness(
        df_test=clf["X_test"],
        y_true=clf["y_test"],
        y_pred=clf["y_pred_test"],
        demographic_col="sex"
    )
    assert len(fair_df) == 2
    disp = compute_fairness_disparities(fair_df)
    assert "disparate_impact_ratio" in disp
