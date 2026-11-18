"""
Student Performance Prediction and Early Warning System
FastAPI Enterprise Application & Production Web Server.
Pure Python backend serving an executive, modern analytics dashboard.
"""
import io
import json
import base64
from pathlib import Path
from typing import Dict, Any, List, Optional
import numpy as np
import pandas as pd
from fastapi import FastAPI, Request, UploadFile, File, Form, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
import uvicorn

import config
from modules.data_loader import load_dataset, get_dataset_metadata, compare_datasets
from modules.data_cleaning import clean_dataset, detect_outliers_iqr, detect_outliers_zscore
from modules.eda import (
    compute_statistical_summary,
    compute_correlations_with_target,
    generate_automated_observations,
    plot_absences_vs_grade,
    plot_studytime_vs_grade,
    plot_gender_academic_performance,
    plot_parental_education_vs_grade
)
from modules.regression import (
    train_simple_linear_regression,
    train_multiple_linear_regression,
    plot_actual_vs_predicted,
    plot_residuals,
    plot_feature_coefficients
)
from modules.classification import (
    train_single_classifier,
    train_all_classifiers
)
from modules.evaluation import (
    build_model_comparison_table,
    explain_educational_confusion_matrix,
    plot_metrics_comparison
)
from modules.fairness import (
    evaluate_group_fairness,
    compute_fairness_disparities,
    plot_fairness_metrics,
    get_fairness_guidelines_and_mitigation
)
from modules.clustering import (
    prepare_clustering_data,
    compute_optimal_k_metrics,
    plot_elbow_and_silhouette,
    run_kmeans_clustering,
    run_hierarchical_clustering,
    plot_cluster_pca_scatter,
    generate_dendrogram_figure,
    DEFAULT_CLUSTER_FEATURES
)
from modules.ensemble import (
    run_stratified_kfold_cv,
    train_ensemble_random_forest,
    plot_feature_importances
)
from modules.prediction import predict_student_risk
from modules.explainability import plot_feature_contributions
from modules.database_manager import (
    save_prediction,
    get_all_predictions,
    delete_prediction,
    clear_all_predictions
)
from modules.report_generator import generate_pdf_report, export_complete_excel_workbook
from utils.validation import validate_dataset_schema, validate_student_inputs
from utils.visualizations import (
    plot_grade_distribution,
    plot_correlation_heatmap,
    plot_categorical_vs_grade,
    plot_confusion_matrix,
    plot_roc_curves
)
from utils.helpers import df_to_csv_bytes, df_to_excel_bytes

# Initialize FastAPI App
app = FastAPI(
    title=config.PROJECT_TITLE,
    description="Institutional Machine Learning Early Warning System",
    version=config.PROJECT_VERSION
)

# Static and Templates
TEMPLATES_DIR = config.BASE_DIR / "templates"
STATIC_DIR = config.BASE_DIR / "static"
TEMPLATES_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR.mkdir(parents=True, exist_ok=True)

templates = Jinja2Templates(directory=str(TEMPLATES_DIR))
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# In-Memory Session / State Cache
STATE: Dict[str, Any] = {
    "active_dataset_name": "Mathematics",
    "active_df": None,
    "custom_df": None,
    "cleaned_df": None,
    "cleaning_summary": None,
    "active_single_clf": None,
    "active_mlr_bundle": None,
    "rf_bundle": None,
    "all_classifiers_res": None,
    "kmeans_profiles": None,
    "last_prediction": None,
}


def get_current_df() -> pd.DataFrame:
    """Retrieves the active dataframe or loads Mathematics by default."""
    if STATE["active_df"] is None:
        df, _ = load_dataset("Mathematics")
        STATE["active_df"] = df
        STATE["active_dataset_name"] = "Mathematics"
    return STATE["active_df"]


def fig_to_dict(fig) -> dict:
    """Helper to convert Plotly figure into JSON-serializable dictionary."""
    if fig is None:
        return {}
    return json.loads(fig.to_json())


# =====================================================================
# HTML DASHBOARD ROUTE
# =====================================================================
@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    """Renders the executive modern dark-mode dashboard."""
    html_file = TEMPLATES_DIR / "index.html"
    return HTMLResponse(content=html_file.read_text(encoding="utf-8"))


# =====================================================================
# API: SYSTEM STATE & DATASET MANAGEMENT
# =====================================================================
@app.get("/api/state")
async def get_state():
    df = get_current_df()
    meta = get_dataset_metadata(df)
    
    total_students = len(df)
    avg_grade = float(df["G3"].mean())
    pass_count = int((df["G3"] >= config.ACADEMIC_PASS_THRESHOLD).sum())
    fail_count = int((df["G3"] < config.ACADEMIC_PASS_THRESHOLD).sum())
    pass_pct = round((pass_count / total_students) * 100, 1)
    fail_pct = round((fail_count / total_students) * 100, 1)
    high_risk_count = int(((df["failures"] > 0) | (df["G3"] < 10)).sum())
    
    return {
        "active_dataset_name": STATE["active_dataset_name"],
        "total_students": total_students,
        "avg_grade": round(avg_grade, 2),
        "pass_count": pass_count,
        "fail_count": fail_count,
        "pass_pct": pass_pct,
        "fail_pct": fail_pct,
        "high_risk_count": high_risk_count,
        "high_risk_pct": round((high_risk_count / total_students) * 100, 1),
        "numerical_columns_count": meta.get("numerical_column_count", 0),
        "categorical_columns_count": meta.get("categorical_column_count", 0),
        "missing_cells": meta.get("total_missing_cells", 0),
        "duplicate_rows": meta.get("duplicate_rows", 0),
        "columns_list": list(df.columns),
    }


@app.post("/api/dataset/switch")
async def switch_dataset(payload: Dict[str, str]):
    choice = payload.get("dataset_name", "Mathematics")
    if choice == "Custom" and STATE["custom_df"] is not None:
        STATE["active_df"] = STATE["custom_df"]
        STATE["active_dataset_name"] = "Custom"
    else:
        df, err = load_dataset(choice)
        if err:
            raise HTTPException(status_code=400, detail=err)
        STATE["active_df"] = df
        STATE["active_dataset_name"] = choice
        
    # Invalidate model caches
    for k in ["active_single_clf", "active_mlr_bundle", "rf_bundle", "all_classifiers_res", "kmeans_profiles"]:
        STATE[k] = None
        
    return {"status": "success", "active_dataset_name": STATE["active_dataset_name"], "total_rows": len(STATE["active_df"])}


@app.post("/api/dataset/upload")
async def upload_dataset(file: UploadFile = File(...)):
    contents = await file.read()
    buffer = io.BytesIO(contents)
    df, err = load_dataset("Custom", uploaded_file=buffer)
    if err:
        return JSONResponse(status_code=400, content={"status": "error", "message": err})
        
    is_valid, errors, warnings, meta = validate_dataset_schema(df)
    if not is_valid:
        return JSONResponse(status_code=400, content={"status": "error", "errors": errors, "warnings": warnings})
        
    STATE["custom_df"] = df
    STATE["active_df"] = df
    STATE["active_dataset_name"] = "Custom"
    
    return {
        "status": "success",
        "message": f"Dataset uploaded successfully ({len(df)} records).",
        "warnings": warnings,
        "metadata": meta
    }


@app.get("/api/dataset/details")
async def get_dataset_details():
    df = get_current_df()
    meta = get_dataset_metadata(df)
    sample_df = df.head(15).to_dict(orient="records")
    columns_table = meta["column_details_df"].to_dict(orient="records")
    return {
        "metadata": meta,
        "sample_records": sample_df,
        "columns_table": columns_table
    }


@app.get("/api/dataset/compare")
async def get_comparison():
    mat_df, _ = load_dataset("Mathematics")
    por_df, _ = load_dataset("Portuguese")
    comp_df = compare_datasets(mat_df, por_df)
    return {"comparison_table": comp_df.to_dict(orient="records")}


# =====================================================================
# API: DATA CLEANING & PREPROCESSING
# =====================================================================
@app.post("/api/cleaning/run")
async def run_cleaning_api(payload: Dict[str, Any]):
    df = get_current_df()
    drop_dups = payload.get("drop_duplicates", True)
    impute_strategy = payload.get("impute_numerical_strategy", "median")
    cap_outliers = payload.get("cap_outliers", False)
    
    cleaned_df, summary = clean_dataset(
        df,
        drop_duplicates=drop_dups,
        impute_numerical_strategy=impute_strategy,
        cap_outliers=cap_outliers,
        outlier_cols=["absences", "failures", "age"] if cap_outliers else None
    )
    STATE["cleaned_df"] = cleaned_df
    STATE["cleaning_summary"] = summary
    
    outliers_iqr = detect_outliers_iqr(df, ["absences", "failures", "age"])
    outliers_z = detect_outliers_zscore(df, threshold=3.0, columns=["absences", "failures", "age"])
    
    return {
        "status": "success",
        "summary": summary,
        "outliers_iqr": outliers_iqr,
        "outliers_z": outliers_z
    }


# =====================================================================
# API: EXPLORATORY DATA ANALYSIS (EDA)
# =====================================================================
@app.get("/api/eda/overview")
async def get_eda_overview():
    df = get_current_df()
    
    fig_dist = plot_grade_distribution(df, "G3")
    fig_study = plot_studytime_vs_grade(df)
    fig_abs = plot_absences_vs_grade(df)
    fig_gender = plot_gender_academic_performance(df)
    fig_parents = plot_parental_education_vs_grade(df)
    
    num_cols = df.select_dtypes(include=["number"]).columns.tolist()
    fig_corr = plot_correlation_heatmap(df, num_cols)
    
    stats_df = compute_statistical_summary(df)
    corr_df = compute_correlations_with_target(df, "G3")
    observations = generate_automated_observations(df)
    
    return {
        "fig_grade_distribution": fig_to_dict(fig_dist),
        "fig_studytime": fig_to_dict(fig_study),
        "fig_absences": fig_to_dict(fig_abs),
        "fig_gender": fig_to_dict(fig_gender),
        "fig_parents": fig_to_dict(fig_parents),
        "fig_correlation_heatmap": fig_to_dict(fig_corr),
        "stats_summary": stats_df.to_dict(orient="records"),
        "target_correlations": corr_df.to_dict(orient="records"),
        "automated_observations": observations
    }


# =====================================================================
# API: REGRESSION ANALYSIS
# =====================================================================
@app.post("/api/regression/simple")
async def run_simple_regression(payload: Dict[str, Any]):
    df = get_current_df()
    feature = payload.get("feature", "studytime")
    test_size = float(payload.get("test_size", 0.20))
    
    res = train_simple_linear_regression(df, feature=feature, test_size=test_size)
    fig_pred = plot_actual_vs_predicted(res["y_test"], res["y_pred_test"], title=f"OLS Regression: Actual vs Predicted ({feature} → G3)")
    
    return {
        "status": "success",
        "feature": feature,
        "metrics": res["metrics"],
        "fig_actual_vs_predicted": fig_to_dict(fig_pred)
    }


@app.post("/api/regression/multiple")
async def run_multiple_regression(payload: Dict[str, Any]):
    df = get_current_df()
    mode = payload.get("mode", "early_warning")
    test_size = float(payload.get("test_size", 0.20))
    
    features = config.EARLY_WARNING_FEATURES if mode == "early_warning" else config.ACADEMIC_STAGE_FEATURES
    res = train_multiple_linear_regression(df, features=features, test_size=test_size)
    STATE["active_mlr_bundle"] = res
    
    fig_pred = plot_actual_vs_predicted(res["y_test"], res["y_pred_test"], title="Multiple Linear Regression: Actual vs Predicted (G3)")
    fig_res = plot_residuals(res["y_pred_test"], res["residuals"])
    fig_coef = plot_feature_coefficients(res["coefficients_df"], top_n=15)
    
    return {
        "status": "success",
        "mode": mode,
        "metrics": res["metrics"],
        "coefficients": res["coefficients_df"].to_dict(orient="records"),
        "fig_actual_vs_predicted": fig_to_dict(fig_pred),
        "fig_residuals": fig_to_dict(fig_res),
        "fig_coefficients": fig_to_dict(fig_coef)
    }


# =====================================================================
# API: CLASSIFICATION ANALYSIS
# =====================================================================
@app.post("/api/classification/train")
async def run_classification(payload: Dict[str, Any]):
    df = get_current_df()
    algo = payload.get("algorithm", "logistic_regression")
    mode = payload.get("mode", "early_warning")
    test_size = float(payload.get("test_size", 0.20))
    class_weight = payload.get("class_weight", "balanced")
    
    features = config.EARLY_WARNING_FEATURES if mode == "early_warning" else config.ACADEMIC_STAGE_FEATURES
    
    res = train_single_classifier(
        algorithm=algo,
        df=df,
        features=features,
        test_size=test_size,
        class_weight=class_weight if class_weight != "none" else None
    )
    STATE["active_single_clf"] = res
    
    fig_cm = plot_confusion_matrix(res["confusion_matrix"])
    cm_interp = explain_educational_confusion_matrix(res["confusion_matrix"])
    
    # Train all 3 for ROC comparison
    all_res = train_all_classifiers(df, features, test_size=test_size)
    STATE["all_classifiers_res"] = all_res
    roc_dict = {
        "Logistic Regression": (all_res["logistic_regression"]["fpr"], all_res["logistic_regression"]["tpr"], all_res["logistic_regression"]["roc_auc"]),
        "Decision Tree": (all_res["decision_tree"]["fpr"], all_res["decision_tree"]["tpr"], all_res["decision_tree"]["roc_auc"]),
        "SVM (RBF)": (all_res["svm"]["fpr"], all_res["svm"]["tpr"], all_res["svm"]["roc_auc"]),
    }
    fig_roc = plot_roc_curves(roc_dict)
    leaderboard_df = build_model_comparison_table(all_res)
    
    return {
        "status": "success",
        "algorithm": algo,
        "metrics": res["metrics"],
        "classification_report": res["classification_report"],
        "fig_confusion_matrix": fig_to_dict(fig_cm),
        "fig_roc_curves": fig_to_dict(fig_roc),
        "confusion_interpretation": cm_interp,
        "leaderboard": leaderboard_df.to_dict(orient="records")
    }


# =====================================================================
# API: BIAS & FAIRNESS ANALYSIS
# =====================================================================
@app.post("/api/fairness/audit")
async def run_fairness_audit(payload: Dict[str, Any]):
    df = get_current_df()
    demographic_col = payload.get("demographic_col", "sex")
    
    clf = STATE["active_single_clf"]
    if clf is None:
        clf = train_single_classifier("logistic_regression", df, config.EARLY_WARNING_FEATURES, test_size=0.25)
        STATE["active_single_clf"] = clf
        
    fair_df = evaluate_group_fairness(
        df_test=clf["X_test"],
        y_true=clf["y_test"],
        y_pred=clf["y_pred_test"],
        demographic_col=demographic_col
    )
    disp = compute_fairness_disparities(fair_df)
    fig_fair = plot_fairness_metrics(fair_df, demographic_col)
    guidelines = get_fairness_guidelines_and_mitigation()
    
    return {
        "status": "success",
        "demographic_col": demographic_col,
        "fairness_table": fair_df.to_dict(orient="records"),
        "disparities": disp,
        "fig_fairness": fig_to_dict(fig_fair),
        "guidelines": guidelines
    }


# =====================================================================
# API: STUDENT CLUSTERING
# =====================================================================
@app.post("/api/clustering/run")
async def run_clustering_api(payload: Dict[str, Any]):
    df = get_current_df()
    n_clusters = int(payload.get("n_clusters", 3))
    method = payload.get("method", "kmeans")
    
    X_scaled, _, feats = prepare_clustering_data(df)
    k_diag = compute_optimal_k_metrics(X_scaled, max_k=8)
    fig_elbow = plot_elbow_and_silhouette(k_diag)
    
    if method == "kmeans":
        c_df, _, prof_df = run_kmeans_clustering(df, n_clusters=n_clusters)
        fig_pca = plot_cluster_pca_scatter(c_df)
        STATE["kmeans_profiles"] = prof_df
    else:
        c_df, _, prof_df = run_hierarchical_clustering(df, n_clusters=n_clusters)
        fig_pca = plot_cluster_pca_scatter(c_df)
        
    dendro_bytes = generate_dendrogram_figure(df, sample_size=40)
    dendro_b64 = base64.b64encode(dendro_bytes).decode("utf-8")
    
    return {
        "status": "success",
        "method": method,
        "n_clusters": n_clusters,
        "best_k_silhouette": k_diag["best_k_silhouette"],
        "profiles": prof_df.to_dict(orient="records"),
        "fig_elbow": fig_to_dict(fig_elbow),
        "fig_pca": fig_to_dict(fig_pca),
        "dendrogram_base64": f"data:image/png;base64,{dendro_b64}"
    }


# =====================================================================
# API: ENSEMBLE LEARNING & 5-FOLD CROSS-VALIDATION
# =====================================================================
@app.post("/api/ensemble/cv")
async def run_ensemble_cv(payload: Dict[str, Any]):
    df = get_current_df()
    n_splits = int(payload.get("n_splits", 5))
    model_type = payload.get("model_type", "random_forest")
    
    cv_res = run_stratified_kfold_cv(model_type, df, config.EARLY_WARNING_FEATURES, n_splits=n_splits)
    
    # Train full RF for feature importances
    rf_bundle = train_ensemble_random_forest(df, config.EARLY_WARNING_FEATURES)
    STATE["rf_bundle"] = rf_bundle
    fig_imp = plot_feature_importances(rf_bundle["feature_importances_df"], top_n=15)
    
    return {
        "status": "success",
        "cv_summary": cv_res,
        "rf_metrics": rf_bundle["metrics"],
        "fig_feature_importances": fig_to_dict(fig_imp),
        "feature_importances_table": rf_bundle["feature_importances_df"].to_dict(orient="records")
    }


# =====================================================================
# API: END-TO-END STUDENT RISK PREDICTION & XAI
# =====================================================================
@app.post("/api/prediction/infer")
async def run_student_prediction(payload: Dict[str, Any]):
    df = get_current_df()
    student_id = payload.get("student_id", "STU-001")
    mode = payload.get("mode", "early_warning")
    student_data = payload.get("features", {})
    
    # Model check
    clf = STATE["active_single_clf"]
    reg = STATE["active_mlr_bundle"]
    
    feats = config.EARLY_WARNING_FEATURES if mode == "early_warning" else config.ACADEMIC_STAGE_FEATURES
    
    if clf is None or len(clf["features"]) != len(feats):
        clf = train_single_classifier("logistic_regression", df, feats)
        STATE["active_single_clf"] = clf
    if reg is None or len(reg["features"]) != len(feats):
        reg = train_multiple_linear_regression(df, feats)
        STATE["active_mlr_bundle"] = reg
        
    is_valid, errors, sanitized = validate_student_inputs(student_data, mode=mode)
    if not is_valid:
        return JSONResponse(status_code=400, content={"status": "error", "errors": errors})
        
    pred = predict_student_risk(
        student_data=sanitized,
        classification_bundle=clf,
        regression_bundle=reg,
        mode=mode
    )
    STATE["last_prediction"] = pred
    
    fig_contrib = plot_feature_contributions(pred["explanation"]["contributions_df"], top_n=10)
    
    # Persist prediction
    rec_id = save_prediction(
        student_ref_id=student_id,
        prediction_mode=mode,
        predicted_grade=pred["predicted_grade"],
        predicted_pass=pred["predicted_pass"],
        fail_probability=pred["fail_probability"],
        risk_category=pred["risk_category"],
        model_used=pred["model_used"],
        input_features=sanitized
    )
    
    return {
        "status": "success",
        "record_id": rec_id,
        "student_id": student_id,
        "predicted_grade": pred["predicted_grade"],
        "predicted_pass": pred["predicted_pass"],
        "fail_probability": pred["fail_probability"],
        "pass_probability": pred["pass_probability"],
        "risk_category": pred["risk_category"],
        "narrative": pred["explanation"]["narrative"],
        "limitations": pred["explanation"]["limitations"],
        "recommendations": pred["recommendations"],
        "fig_contributions": fig_to_dict(fig_contrib)
    }


# =====================================================================
# API: PREDICTION AUDIT HISTORY
# =====================================================================
@app.get("/api/history/list")
async def list_history(search: Optional[str] = None, risk: Optional[str] = None):
    history_df = get_all_predictions(search_query=search, risk_filter=risk)
    return {"history": history_df.to_dict(orient="records")}


@app.delete("/api/history/delete/{record_id}")
async def delete_history_record(record_id: int):
    success = delete_prediction(record_id)
    return {"status": "success" if success else "not_found", "deleted_id": record_id}


@app.post("/api/history/clear")
async def clear_history_api():
    count = clear_all_predictions()
    return {"status": "success", "purged_count": count}


# =====================================================================
# API: REPORT EXPORTS (PDF, EXCEL, CSV)
# =====================================================================
@app.get("/api/export/pdf")
async def export_pdf():
    df = get_current_df()
    meta = get_dataset_metadata(df)
    clf = STATE.get("active_single_clf")
    reg = STATE.get("active_mlr_bundle")
    prof = STATE.get("kmeans_profiles")
    history_df = get_all_predictions()
    
    pdf_bytes = generate_pdf_report(
        dataset_name=STATE["active_dataset_name"],
        metadata=meta,
        classification_metrics=clf["metrics"] if clf else None,
        regression_metrics=reg["metrics"] if reg else None,
        clustering_profiles=prof,
        recent_predictions=history_df
    )
    
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=academic_report_{STATE['active_dataset_name'].lower()}.pdf"}
    )


@app.get("/api/export/excel")
async def export_excel():
    df = get_current_df()
    meta = get_dataset_metadata(df)
    history_df = get_all_predictions()
    
    excel_bytes = export_complete_excel_workbook(
        dataset_name=STATE["active_dataset_name"],
        metadata_df=meta["column_details_df"],
        predictions_df=history_df
    )
    
    return StreamingResponse(
        io.BytesIO(excel_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=student_analytics_{STATE['active_dataset_name'].lower()}.xlsx"}
    )


@app.get("/api/export/cleaned_csv")
async def export_cleaned_csv():
    df = STATE.get("cleaned_df", get_current_df())
    csv_bytes = df_to_csv_bytes(df)
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=cleaned_{STATE['active_dataset_name'].lower()}_data.csv"}
    )


@app.get("/api/export/history_csv")
async def export_history_csv():
    df = get_all_predictions()
    csv_bytes = df_to_csv_bytes(df)
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=prediction_history.csv"}
    )


if __name__ == "__main__":
    print("Starting Student Performance Prediction System (FastAPI server)...")
    uvicorn.run("app:app", host="0.0.0.0", port=8501, reload=False)
