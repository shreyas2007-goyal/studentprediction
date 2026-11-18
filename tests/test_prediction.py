"""
Unit tests for End-to-End Prediction, Database Persistence, and Report Exports.
"""
import pytest
import pandas as pd
import config
from modules.data_loader import load_dataset, get_dataset_metadata
from modules.classification import train_single_classifier
from modules.regression import train_multiple_linear_regression
from modules.prediction import predict_student_risk
from modules.database_manager import save_prediction, get_all_predictions, delete_prediction
from modules.report_generator import generate_pdf_report, export_complete_excel_workbook


@pytest.fixture(scope="module")
def trained_models():
    df, _ = load_dataset("Mathematics")
    clf = train_single_classifier("logistic_regression", df, features=config.EARLY_WARNING_FEATURES)
    reg = train_multiple_linear_regression(df, features=config.EARLY_WARNING_FEATURES)
    return df, clf, reg


def test_early_warning_prediction(trained_models):
    df, clf, reg = trained_models
    sample = df.iloc[0].to_dict()
    
    pred = predict_student_risk(
        student_data=sample,
        classification_bundle=clf,
        regression_bundle=reg,
        mode="early_warning"
    )
    
    assert 0.0 <= pred["predicted_grade"] <= 20.0
    assert 0.0 <= pred["fail_probability"] <= 1.0
    assert pred["risk_category"] in [config.RISK_LEVEL_LOW, config.RISK_LEVEL_MODERATE, config.RISK_LEVEL_HIGH]
    assert len(pred["explanation"]["narrative"]) > 20
    assert len(pred["recommendations"]) > 0


def test_database_lifecycle():
    # Insert test prediction
    rec_id = save_prediction(
        student_ref_id="STU_TEST_999",
        prediction_mode="early_warning",
        predicted_grade=14.5,
        predicted_pass=True,
        fail_probability=0.15,
        risk_category=config.RISK_LEVEL_LOW,
        model_used="Logistic Regression",
        input_features={"age": 17, "studytime": 3}
    )
    assert rec_id > 0
    
    # Query
    history_df = get_all_predictions(search_query="STU_TEST_999")
    assert len(history_df) >= 1
    assert history_df.iloc[0]["student_ref_id"] == "STU_TEST_999"
    
    # Delete
    deleted = delete_prediction(rec_id)
    assert deleted is True


def test_pdf_report_generation(trained_models):
    df, clf, reg = trained_models
    meta = get_dataset_metadata(df)
    
    pdf_bytes = generate_pdf_report(
        dataset_name="Mathematics",
        metadata=meta,
        classification_metrics=clf["metrics"],
        regression_metrics=reg["metrics"]
    )
    assert isinstance(pdf_bytes, bytes)
    assert len(pdf_bytes) > 2000


def test_excel_export(trained_models):
    df, clf, reg = trained_models
    meta = get_dataset_metadata(df)
    
    excel_bytes = export_complete_excel_workbook(
        dataset_name="Mathematics",
        metadata_df=meta["column_details_df"]
    )
    assert isinstance(excel_bytes, bytes)
    assert len(excel_bytes) > 1000
