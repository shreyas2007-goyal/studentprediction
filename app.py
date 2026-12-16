"""
Master FastAPI Application for Student Performance & Dataset Analytics Workbench.
Supports multi-format dataset ingestion (.csv, .txt, .xlsx, .docx), dynamic cleaning,
and end-to-end scikit-learn regression, classification, fairness, clustering & inference.
"""
import io
import json
import base64
from pathlib import Path
from typing import Dict, Any, Optional, List

from fastapi import FastAPI, Request, UploadFile, File, Form, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
import pandas as pd
import numpy as np
import uvicorn

import config
from modules.data_loader import (
    load_dataset,
    get_dataset_metadata,
    compare_datasets,
)
from modules.dataset_manager import (
    parse_uploaded_file,
    infer_default_target_config,
    register_uploaded_dataset,
    update_registered_dataset,
    delete_registered_dataset,
    list_all_datasets,
    load_registered_dataset,
    prepare_modeling_dataframe,
    get_dynamic_input_schema,
)
from modules.data_cleaning import (
    detect_outliers_iqr,
    detect_outliers_zscore,
    clean_dataset,
)
from modules.eda import (
    compute_statistical_summary,
    compute_correlations_with_target,
    generate_automated_observations,
)
from modules.regression import (
    train_simple_linear_regression,
    train_multiple_linear_regression,
    plot_actual_vs_predicted,
    plot_residuals,
    plot_feature_coefficients,
)
from modules.classification import (
    train_single_classifier,
    train_all_classifiers,
)
from modules.evaluation import (
    build_model_comparison_table,
    explain_educational_confusion_matrix,
)
from modules.fairness import (
    evaluate_group_fairness,
    compute_fairness_disparities,
    plot_fairness_metrics,
    get_fairness_guidelines_and_mitigation,
)
from modules.clustering import (
    prepare_clustering_data,
    compute_optimal_k_metrics,
    plot_elbow_and_silhouette,
    run_kmeans_clustering,
    run_hierarchical_clustering,
    plot_cluster_pca_scatter,
    generate_dendrogram_figure,
)
from modules.ensemble import (
    run_stratified_kfold_cv,
    train_ensemble_random_forest,
    plot_feature_importances,
)
from modules.prediction import predict_student_risk
from modules.explainability import plot_feature_contributions
from modules.database_manager import (
    save_prediction,
    get_all_predictions,
    delete_prediction,
    clear_all_predictions,
)
from modules.report_generator import generate_pdf_report, export_complete_excel_workbook
from utils.validation import validate_student_inputs
from utils.visualizations import (
    plot_grade_distribution,
    plot_correlation_heatmap,
    plot_confusion_matrix,
    plot_roc_curves,
)
from utils.helpers import df_to_csv_bytes

app = FastAPI(
    title=config.PROJECT_TITLE,
    description="Multi-Dataset Machine Learning & Early Warning Analytics Server",
    version=config.PROJECT_VERSION,
)

TEMPLATES_DIR = config.BASE_DIR / "templates"
STATIC_DIR = config.BASE_DIR / "static"
TEMPLATES_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR.mkdir(parents=True, exist_ok=True)

templates = Jinja2Templates(directory=str(TEMPLATES_DIR))
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# Active Workspace State
STATE: Dict[str, Any] = {
    "active_dataset_id": "Mathematics",
    "active_dataset_name": "Mathematics",
    "is_builtin": True,
    "active_df": None,
    "raw_df": None,
    "target_col": "G3",
    "target_type": "numeric",
    "cutoff": 10.0,
    "positive_label": ">= 10",
    "excluded_cols": ["G1", "G2"],
    "is_cleaned": False,
    "cleaning_summary": None,
    "active_single_clf": None,
    "active_mlr_bundle": None,
    "rf_bundle": None,
    "all_classifiers_res": None,
    "kmeans_profiles": None,
    "last_prediction": None,
}


def _reset_model_caches() -> None:
    for k in ["active_single_clf", "active_mlr_bundle", "rf_bundle", "all_classifiers_res", "kmeans_profiles"]:
        STATE[k] = None


def get_current_df() -> pd.DataFrame:
    """Retrieves the active dataframe or loads Mathematics cohort by default."""
    if STATE["active_df"] is None:
        df, _ = load_dataset("Mathematics")
        STATE["active_df"] = df
        STATE["raw_df"] = df.copy()
        STATE["active_dataset_id"] = "Mathematics"
        STATE["active_dataset_name"] = "Mathematics"
        STATE["is_builtin"] = True
        STATE["target_col"] = "G3"
        STATE["target_type"] = "numeric"
        STATE["cutoff"] = 10.0
        STATE["positive_label"] = ">= 10"
        STATE["excluded_cols"] = ["G1", "G2"]
    return STATE["active_df"]


def _get_modeling_context(mode: str = "early_warning"):
    """Resolves clean dataframe, valid features, regression target, classification target cleanly."""
    df = get_current_df()
    if STATE["is_builtin"] and "G3" in df.columns:
        excluded = ["G1", "G2"] if mode == "early_warning" else []
    else:
        excluded = list(STATE.get("excluded_cols") or [])
    return prepare_modeling_dataframe(
        df=df,
        target_col=STATE["target_col"],
        cutoff=STATE["cutoff"],
        positive_label=STATE.get("positive_label"),
        excluded_cols=excluded,
    )


def fig_to_dict(fig) -> dict:
    if fig is None:
        return {}
    return json.loads(fig.to_json())


# =====================================================================
# HTML ROOT
# =====================================================================
@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    html_file = TEMPLATES_DIR / "index.html"
    if html_file.exists():
        return HTMLResponse(content=html_file.read_text(encoding="utf-8"))
    return HTMLResponse(content="<h1>ML Backend Active on Port 8501</h1>")


# =====================================================================
# API: SYSTEM STATE & MULTI-FORMAT DATASET MANAGEMENT
# =====================================================================
@app.get("/api/state")
async def get_state():
    df = get_current_df()
    meta = get_dataset_metadata(df)
    target_col = STATE["target_col"] if STATE["target_col"] in df.columns else list(df.columns)[-1]

    work_df, valid_features, reg_target, clf_target, reg_supported = _get_modeling_context()

    total_rows = len(work_df)
    pass_count = int((work_df[clf_target] == 1).sum())
    fail_count = int((work_df[clf_target] == 0).sum())
    pass_pct = round((pass_count / max(1, total_rows)) * 100, 1)
    fail_pct = round((fail_count / max(1, total_rows)) * 100, 1)

    if pd.api.types.is_numeric_dtype(work_df[target_col]):
        avg_val = round(float(work_df[target_col].mean()), 2)
        min_val = round(float(work_df[target_col].min()), 2)
        max_val = round(float(work_df[target_col].max()), 2)
    else:
        avg_val = 0.0
        min_val = 0.0
        max_val = 1.0

    input_schema = get_dynamic_input_schema(df, valid_features)
    numeric_cols = [c for c in df.select_dtypes(include=["number"]).columns if c not in {"passed", "_ml_target_binary", "_ml_target_reg"}]
    cat_cols = [c for c in df.select_dtypes(exclude=["number"]).columns]

    return {
        "active_dataset_id": STATE["active_dataset_id"],
        "active_dataset_name": STATE["active_dataset_name"],
        "is_builtin": STATE["is_builtin"],
        "is_cleaned": STATE["is_cleaned"],
        "target_col": target_col,
        "target_type": STATE["target_type"],
        "cutoff": STATE["cutoff"],
        "positive_label": STATE["positive_label"],
        "excluded_cols": STATE["excluded_cols"],
        "regression_supported": reg_supported,
        "total_students": len(df),
        "avg_grade": avg_val,
        "target_min": min_val,
        "target_max": max_val,
        "pass_count": pass_count,
        "fail_count": fail_count,
        "pass_pct": pass_pct,
        "fail_pct": fail_pct,
        "numerical_columns_count": meta.get("numerical_column_count", 0),
        "categorical_columns_count": meta.get("categorical_column_count", 0),
        "numerical_columns": numeric_cols,
        "categorical_columns": cat_cols,
        "missing_cells": meta.get("total_missing_cells", 0),
        "duplicate_rows": meta.get("duplicate_rows", 0),
        "columns_list": [c for c in df.columns if c not in {"passed", "_ml_target_binary", "_ml_target_reg"}],
        "features_list": valid_features,
        "input_schema": input_schema,
    }


@app.get("/api/dataset/list")
async def get_datasets_catalog():
    get_current_df()
    return {
        "active_dataset_id": STATE["active_dataset_id"],
        "datasets": list_all_datasets(),
    }


@app.post("/api/dataset/switch")
async def switch_dataset(payload: Dict[str, Any]):
    choice = payload.get("dataset_id") or payload.get("dataset_name") or "Mathematics"

    if choice in ["Mathematics", "Portuguese"]:
        df, err = load_dataset(choice)
        if err:
            raise HTTPException(status_code=400, detail=err)
        STATE["active_dataset_id"] = choice
        STATE["active_dataset_name"] = choice
        STATE["is_builtin"] = True
        STATE["active_df"] = df
        STATE["raw_df"] = df.copy()
        STATE["target_col"] = "G3"
        STATE["target_type"] = "numeric"
        STATE["cutoff"] = 10.0
        STATE["positive_label"] = ">= 10"
        STATE["excluded_cols"] = ["G1", "G2"]
        STATE["is_cleaned"] = False
    else:
        df, meta, err = load_registered_dataset(choice)
        if err or df is None:
            raise HTTPException(status_code=404, detail=err or "Dataset not found")
        STATE["active_dataset_id"] = meta["id"]
        STATE["active_dataset_name"] = meta["name"]
        STATE["is_builtin"] = False
        STATE["active_df"] = df
        STATE["raw_df"] = df.copy()
        STATE["target_col"] = meta.get("target_col", list(df.columns)[-1])
        STATE["target_type"] = meta.get("target_type", "numeric")
        STATE["cutoff"] = float(meta.get("cutoff", 0.5))
        STATE["positive_label"] = meta.get("positive_label")
        STATE["excluded_cols"] = meta.get("excluded_cols", [])
        STATE["is_cleaned"] = bool(meta.get("is_cleaned", False))

    _reset_model_caches()
    return {
        "status": "success",
        "active_dataset_id": STATE["active_dataset_id"],
        "active_dataset_name": STATE["active_dataset_name"],
        "total_rows": len(STATE["active_df"]),
    }


@app.post("/api/dataset/upload")
async def upload_dataset_multi(
    file: UploadFile = File(...),
    dataset_name: Optional[str] = Form(None),
    sheet_name: Optional[str] = Form(None),
):
    """Ingests ANY .csv, .txt, .xlsx, .xls, or .docx dataset, registers it persistently, and activates it."""
    contents = await file.read()
    try:
        df, extra_meta = parse_uploaded_file(file.filename or "dataset.csv", contents, sheet_name=sheet_name)
    except Exception as e:
        return JSONResponse(status_code=400, content={"status": "error", "message": str(e)})

    chosen_name = (dataset_name or "").strip() or Path(file.filename or "Custom_Dataset").stem
    entry = register_uploaded_dataset(
        name=chosen_name,
        filename=file.filename or "dataset.csv",
        df=df,
        file_type=extra_meta.get("file_type", "csv"),
    )

    # Activate immediately
    STATE["active_dataset_id"] = entry["id"]
    STATE["active_dataset_name"] = entry["name"]
    STATE["is_builtin"] = False
    STATE["active_df"] = df
    STATE["raw_df"] = df.copy()
    STATE["target_col"] = entry["target_col"]
    STATE["target_type"] = entry["target_type"]
    STATE["cutoff"] = float(entry["cutoff"])
    STATE["positive_label"] = entry["positive_label"]
    STATE["excluded_cols"] = entry["excluded_cols"]
    STATE["is_cleaned"] = False
    _reset_model_caches()

    meta = get_dataset_metadata(df)
    clean_meta = {k: v for k, v in meta.items() if k != "column_details_df"}
    return {
        "status": "success",
        "message": f"Loaded '{entry['name']}' ({len(df)} rows × {df.shape[1]} columns).",
        "dataset": entry,
        "extra_meta": extra_meta,
        "metadata": clean_meta,
        "sample_records": df.head(10).fillna("").to_dict(orient="records"),
    }


@app.delete("/api/dataset/{dataset_id}")
async def remove_uploaded_dataset(dataset_id: str):
    if dataset_id in ["Mathematics", "Portuguese"]:
        return JSONResponse(status_code=400, content={"status": "error", "message": "Built-in cohorts cannot be deleted."})
    ok = delete_registered_dataset(dataset_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Dataset not found")
    if STATE["active_dataset_id"] == dataset_id:
        await switch_dataset({"dataset_id": "Mathematics"})
    return {"status": "success", "deleted_id": dataset_id}


@app.post("/api/dataset/configure")
async def configure_active_dataset(payload: Dict[str, Any]):
    """Updates target column, binary threshold cutoff, positive class label, and excluded columns."""
    df = get_current_df()
    target_col = payload.get("target_col", STATE["target_col"])
    if target_col not in df.columns:
        return JSONResponse(status_code=400, content={"status": "error", "message": f"Column '{target_col}' does not exist."})

    is_num = pd.api.types.is_numeric_dtype(df[target_col])
    target_type = "numeric" if is_num else "categorical"
    cutoff = float(payload.get("cutoff", STATE["cutoff"])) if payload.get("cutoff") is not None else STATE["cutoff"]
    if is_num and payload.get("cutoff") is None and target_col != STATE["target_col"]:
        cutoff = round(float(df[target_col].median()), 2)

    positive_label = payload.get("positive_label")
    if not is_num and not positive_label:
        positive_label = str(df[target_col].dropna().mode().iloc[0])

    excluded_cols = payload.get("excluded_cols", STATE["excluded_cols"])
    excluded_cols = [c for c in excluded_cols if c != target_col and c in df.columns]

    STATE["target_col"] = target_col
    STATE["target_type"] = target_type
    STATE["cutoff"] = cutoff
    STATE["positive_label"] = positive_label if not is_num else f">= {cutoff}"
    STATE["excluded_cols"] = excluded_cols
    _reset_model_caches()

    if not STATE["is_builtin"]:
        update_registered_dataset(STATE["active_dataset_id"], {
            "target_col": target_col,
            "target_type": target_type,
            "cutoff": cutoff,
            "positive_label": STATE["positive_label"],
            "excluded_cols": excluded_cols,
        })

    return await get_state()


@app.get("/api/dataset/records")
async def get_active_records(page: int = 1, limit: int = 20, search: Optional[str] = None):
    """Returns paginated records for ANY active dataset (built-in or uploaded)."""
    df = get_current_df()
    display_cols = [c for c in df.columns if c not in {"passed", "_ml_target_binary", "_ml_target_reg"}]
    work_df = df[display_cols].copy()

    if search and search.strip():
        q = search.strip().lower()
        mask = work_df.astype(str).apply(lambda col: col.str.lower().str.contains(q, na=False)).any(axis=1)
        work_df = work_df[mask]

    total = len(work_df)
    p = max(1, page)
    lim = max(1, min(100, limit))
    start = (p - 1) * lim
    page_df = work_df.iloc[start:start + lim].fillna("")

    return {
        "total": total,
        "page": p,
        "pages": max(1, int(np.ceil(total / lim))),
        "columns": display_cols,
        "target_col": STATE["target_col"],
        "records": page_df.to_dict(orient="records"),
    }


@app.get("/api/analytics/dashboard_summary")
async def get_dashboard_summary():
    """Returns real dataset aggregations for dashboard tables, bars, donut, columns & radar charts."""
    df = get_current_df()
    mat_df, _ = load_dataset("Mathematics")
    por_df, _ = load_dataset("Portuguese")

    def build_uci_stats(frame: pd.DataFrame):
        low = int((frame["G3"] >= 12).sum())
        mod = int(((frame["G3"] >= 10) & (frame["G3"] < 12)).sum())
        high = int((frame["G3"] < 10).sum())
        total = max(1, len(frame))
        return {
            "total": len(frame),
            "low_risk": low,
            "moderate_risk": mod,
            "high_risk": high,
            "mean_g3": round(float(frame["G3"].mean()), 2),
            "pass_rate": round(((low + mod) / total) * 100, 1),
            "fail_rate": round((high / total) * 100, 1),
        }

    # For custom datasets OR built-in, build generic active cohort metrics
    work_df, valid_features, reg_target, clf_target, reg_supported = _get_modeling_context("academic_stage")
    target_col = STATE["target_col"] if STATE["target_col"] in work_df.columns else reg_target

    if STATE["is_builtin"] and "G3" in work_df.columns:
        active_stats = build_uci_stats(work_df)
    else:
        pos = int((work_df[clf_target] == 1).sum())
        neg = int((work_df[clf_target] == 0).sum())
        tot = max(1, len(work_df))
        mean_val = round(float(work_df[reg_target].mean()), 2) if pd.api.types.is_numeric_dtype(work_df[reg_target]) else round(pos / tot * 100, 1)
        active_stats = {
            "total": len(work_df),
            "low_risk": pos,
            "moderate_risk": 0,
            "high_risk": neg,
            "mean_g3": mean_val,
            "pass_rate": round((pos / tot) * 100, 1),
            "fail_rate": round((neg / tot) * 100, 1),
        }

    # Build Horizontal Bars (Cohort comparisons if UCI, or Top Categorical Group Breakdown if custom!)
    cat_cols = [c for c in valid_features if not pd.api.types.is_numeric_dtype(work_df[c])]
    num_cols = [c for c in valid_features if pd.api.types.is_numeric_dtype(work_df[c])]

    if STATE["is_builtin"] and "studytime" in work_df.columns:
        cohort_bars = [
            {"label": "Mathematics", "color": "#8273F6", **build_uci_stats(mat_df)},
            {"label": "Portuguese", "color": "#5B6EF5", **build_uci_stats(por_df)},
            {"label": "Combined", "color": "#F5A479", **build_uci_stats(pd.concat([mat_df, por_df], ignore_index=True))},
        ]
        eff_bars = []
        for label, mask in [
            ("Study <2h", work_df["studytime"] == 1),
            ("Study 2-5h", work_df["studytime"] == 2),
            ("Study >5h", work_df["studytime"] >= 3),
        ]:
            sub = work_df[mask]
            eff_bars.append({
                "label": label,
                "total": len(sub),
                "pass_strong": int((sub["G3"] >= 12).sum()),
                "borderline": int(((sub["G3"] >= 10) & (sub["G3"] < 12)).sum()),
                "at_risk": int((sub["G3"] < 10).sum()),
            })
        period_cols = []
        for col, title in [("G1", "Period 1 (G1)"), ("G2", "Period 2 (G2)"), ("G3", "Final Grade (G3)")]:
            cols_grp = []
            for s_label, mask in [("Low", work_df["studytime"] == 1), ("Med", work_df["studytime"] == 2), ("High", work_df["studytime"] >= 3)]:
                sub = work_df[mask]
                cols_grp.append({
                    "group": s_label,
                    "total": len(sub),
                    "low_risk": int((sub[col] >= 12).sum()),
                    "moderate_risk": int(((sub[col] >= 10) & (sub[col] < 12)).sum()),
                    "high_risk": int((sub[col] < 10).sum()),
                })
            period_cols.append({"stage": title, "columns": cols_grp})
    else:
        # Generic horizontal breakdown across first categorical feature or quantile bands of top numeric feature
        palette = ["#8273F6", "#5267F2", "#F5A479", "#49C98E"]
        cohort_bars = []
        if cat_cols:
            grp_col = cat_cols[0]
            top_vals = work_df[grp_col].value_counts().head(4).index.tolist()
            for idx, val in enumerate(top_vals):
                sub = work_df[work_df[grp_col] == val]
                pos = int((sub[clf_target] == 1).sum())
                neg = int((sub[clf_target] == 0).sum())
                cohort_bars.append({
                    "label": f"{grp_col}: {val}",
                    "color": palette[idx % len(palette)],
                    "total": len(sub),
                    "low_risk": pos,
                    "moderate_risk": 0,
                    "high_risk": neg,
                    "mean_g3": round(float(sub[reg_target].mean()), 2) if pd.api.types.is_numeric_dtype(sub[reg_target]) else round(pos / max(1, len(sub)) * 100, 1),
                    "pass_rate": round(pos / max(1, len(sub)) * 100, 1),
                    "fail_rate": round(neg / max(1, len(sub)) * 100, 1),
                })
        else:
            cohort_bars.append({"label": STATE["active_dataset_name"], "color": "#8273F6", **active_stats})

        eff_bars = [
            {
                "label": cb["label"],
                "total": cb["total"],
                "pass_strong": cb["low_risk"],
                "borderline": cb["moderate_risk"],
                "at_risk": cb["high_risk"],
            }
            for cb in cohort_bars[:3]
        ]

        # Generic 3-Group Vertical Stacked Columns by top numeric quantiles
        period_cols = []
        cols_to_split = num_cols[:3] if num_cols else []
        for nc in cols_to_split:
            try:
                q_series = pd.qcut(work_df[nc].rank(method="first"), q=3, labels=["Low", "Med", "High"])
                cols_grp = []
                for lvl in ["Low", "Med", "High"]:
                    sub = work_df[q_series == lvl]
                    pos = int((sub[clf_target] == 1).sum())
                    neg = int((sub[clf_target] == 0).sum())
                    cols_grp.append({
                        "group": lvl,
                        "total": len(sub),
                        "low_risk": pos,
                        "moderate_risk": 0,
                        "high_risk": neg,
                    })
                period_cols.append({"stage": nc, "columns": cols_grp})
            except Exception:
                continue

    # Dynamic Radar Benchmarks
    def safe_norm_col(frame: pd.DataFrame, col: str) -> float:
        s = pd.to_numeric(frame[col], errors="coerce").dropna()
        if s.empty or float(s.max()) == float(s.min()):
            return 50.0
        mean_n = (float(s.mean()) - float(s.min())) / (float(s.max()) - float(s.min())) * 100.0
        return round(max(5.0, min(100.0, mean_n)), 1)

    if STATE["is_builtin"] and all(c in work_df.columns for c in ["G1", "G2", "G3", "studytime", "absences"]):
        benchmark_5axis = {
            "G1 Midterm": round(float(work_df["G1"].mean()) / 20.0 * 100, 1),
            "G2 Midterm": round(float(work_df["G2"].mean()) / 20.0 * 100, 1),
            "Final G3": round(float(work_df["G3"].mean()) / 20.0 * 100, 1),
            "Study Focus": round(float(work_df["studytime"].mean()) / 4.0 * 100, 1),
            "Attendance": round(max(0.0, 100.0 - float(work_df["absences"].mean()) / 30.0 * 100), 1),
        }
        benchmark_8axis = {
            "Study Time": round(float(work_df["studytime"].mean()) / 4.0 * 100, 1),
            "Pass History": round(max(0.0, 100.0 - float(work_df["failures"].mean()) / 3.0 * 100), 1),
            "Attendance": round(max(0.0, 100.0 - float(work_df["absences"].mean()) / 30.0 * 100), 1),
            "Mother Ed": round(float(work_df["Medu"].mean()) / 4.0 * 100, 1),
            "Father Ed": round(float(work_df["Fedu"].mean()) / 4.0 * 100, 1),
            "Family Rel": round(float(work_df["famrel"].mean()) / 5.0 * 100, 1),
            "Health": round(float(work_df["health"].mean()) / 5.0 * 100, 1),
            "Low Alcohol": round(max(0.0, 100.0 - float(work_df["Walc"].mean()) / 5.0 * 100), 1),
        }
    else:
        radar_cols_5 = num_cols[:5] if len(num_cols) >= 3 else (num_cols + [reg_target])[:5]
        benchmark_5axis = {c: safe_norm_col(work_df, c) for c in radar_cols_5}
        radar_cols_8 = num_cols[:8] if len(num_cols) >= 5 else radar_cols_5
        benchmark_8axis = {c: safe_norm_col(work_df, c) for c in radar_cols_8}

    return {
        "active_dataset_id": STATE["active_dataset_id"],
        "active_cohort": STATE["active_dataset_name"],
        "is_builtin": STATE["is_builtin"],
        "target_col": target_col,
        "positive_label": STATE["positive_label"],
        "active_stats": active_stats,
        "cohorts": {
            "Mathematics": build_uci_stats(mat_df),
            "Portuguese": build_uci_stats(por_df),
            "Combined": build_uci_stats(pd.concat([mat_df, por_df], ignore_index=True)),
        },
        "cohort_completion_bars": cohort_bars,
        "studytime_bars": eff_bars,
        "period_difficulty_columns": period_cols,
        "benchmark_5axis": benchmark_5axis,
        "benchmark_8axis": benchmark_8axis,
    }


@app.get("/api/dataset/details")
async def get_dataset_details():
    df = get_current_df()
    meta = get_dataset_metadata(df)
    sample_df = df.head(15).fillna("").to_dict(orient="records")
    columns_table = meta["column_details_df"].to_dict(orient="records")
    clean_meta = {k: v for k, v in meta.items() if k != "column_details_df"}
    return {
        "metadata": clean_meta,
        "sample_records": sample_df,
        "columns_table": columns_table,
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
    base_df = STATE["raw_df"] if STATE["raw_df"] is not None else get_current_df()
    drop_dups = bool(payload.get("drop_duplicates", True))
    impute_strategy = payload.get("impute_numerical_strategy", "median")
    cap_outliers = bool(payload.get("cap_outliers", False))
    save_as_active = bool(payload.get("save_as_active", True))

    numeric_cols = [c for c in base_df.select_dtypes(include=["number"]).columns if c not in {"passed", "_ml_target_binary", "_ml_target_reg"}]

    cleaned_df, summary = clean_dataset(
        base_df,
        drop_duplicates=drop_dups,
        impute_numerical_strategy=impute_strategy,
        cap_outliers=cap_outliers,
        outlier_cols=numeric_cols if cap_outliers else None,
    )

    if save_as_active:
        STATE["active_df"] = cleaned_df
        STATE["is_cleaned"] = True
        _reset_model_caches()
        if not STATE["is_builtin"]:
            update_registered_dataset(STATE["active_dataset_id"], {"is_cleaned": True}, df=cleaned_df)

    STATE["cleaning_summary"] = summary

    # Audit outliers across active numeric columns (up to 12)
    audit_cols = numeric_cols[:12]
    outliers_iqr = detect_outliers_iqr(base_df, audit_cols)
    outliers_z = detect_outliers_zscore(base_df, threshold=3.0, columns=audit_cols)

    return {
        "status": "success",
        "dataset_name": STATE["active_dataset_name"],
        "is_cleaned": STATE["is_cleaned"],
        "summary": summary,
        "outliers_iqr": outliers_iqr,
        "outliers_z": outliers_z,
    }


@app.post("/api/cleaning/reset")
async def reset_to_raw():
    """Restores the uncleaned original snapshot of the currently active dataset."""
    if STATE["raw_df"] is not None:
        STATE["active_df"] = STATE["raw_df"].copy()
        STATE["is_cleaned"] = False
        _reset_model_caches()
    return {"status": "success", "rows": len(get_current_df())}


# =====================================================================
# API: EXPLORATORY DATA ANALYSIS (EDA)
# =====================================================================
@app.get("/api/eda/overview")
async def get_eda_overview():
    df = get_current_df()
    work_df, valid_features, reg_target, clf_target, reg_supported = _get_modeling_context("academic_stage")
    target_col = STATE["target_col"] if STATE["target_col"] in work_df.columns else reg_target

    num_cols = [c for c in df.select_dtypes(include=["number"]).columns if c not in {"passed", "_ml_target_binary", "_ml_target_reg"}]
    stats_df = compute_statistical_summary(df, num_cols)
    corr_df = compute_correlations_with_target(work_df, reg_target)

    # Target Histogram (discrete ints if UCI G3, binned if general numeric, or value counts if categorical)
    grade_hist = []
    if STATE["is_builtin"] and target_col == "G3":
        grade_counts = df["G3"].value_counts().reindex(range(0, 21), fill_value=0).to_dict()
        grade_hist = [{"label": str(g), "grade": int(g), "count": int(c), "status": "Pass" if g >= 10 else "Fail"} for g, c in grade_counts.items()]
    elif pd.api.types.is_numeric_dtype(work_df[target_col]):
        s = work_df[target_col].dropna()
        counts, edges = np.histogram(s, bins=min(12, max(4, int(s.nunique()))))
        cutoff = float(STATE["cutoff"])
        for i, cnt in enumerate(counts):
            mid = (edges[i] + edges[i + 1]) / 2.0
            grade_hist.append({
                "label": f"{edges[i]:.1f}–{edges[i+1]:.1f}",
                "grade": round(float(mid), 1),
                "count": int(cnt),
                "status": "Pass" if mid >= cutoff else "Fail",
            })
    else:
        vc = work_df[target_col].astype(str).value_counts().head(12)
        for label, cnt in vc.items():
            is_pos = str(label) == str(STATE["positive_label"])
            grade_hist.append({"label": str(label), "grade": str(label), "count": int(cnt), "status": "Pass" if is_pos else "Fail"})

    heatmap_cols = num_cols[:10]
    corr_mat = df[heatmap_cols].corr().fillna(0).round(2).to_dict() if len(heatmap_cols) >= 2 else {}

    return {
        "active_dataset": STATE["active_dataset_name"],
        "target_col": target_col,
        "stats_summary": stats_df.to_dict(orient="records"),
        "target_correlations": corr_df.to_dict(orient="records"),
        "grade_hist": grade_hist,
        "heatmap_cols": heatmap_cols,
        "corr_matrix": corr_mat,
    }


# =====================================================================
# API: ONE-CLICK TRAIN ALL MODELS ON ACTIVE DATASET
# =====================================================================
@app.post("/api/train-all")
async def train_all_on_active_dataset(payload: Dict[str, Any] = None):
    payload = payload or {}
    mode = payload.get("mode", "early_warning")
    work_df, valid_features, reg_target, clf_target, reg_supported = _get_modeling_context(mode)

    if len(valid_features) < 1:
        return JSONResponse(status_code=400, content={"status": "error", "message": "At least 1 input feature is required to train models."})

    # 1. Classification (Logistic, Tree, SVM)
    all_clf = train_all_classifiers(work_df, valid_features, target=clf_target, test_size=0.20)
    STATE["all_classifiers_res"] = all_clf
    STATE["active_single_clf"] = all_clf["logistic_regression"]
    leaderboard = build_model_comparison_table(all_clf).to_dict(orient="records")

    # 2. Regression
    reg_metrics = None
    if pd.api.types.is_numeric_dtype(work_df[reg_target]):
        reg_res = train_multiple_linear_regression(work_df, valid_features, target=reg_target, test_size=0.20)
        STATE["active_mlr_bundle"] = reg_res
        reg_metrics = reg_res["metrics"]

    # 3. 5-Fold Stratified CV Random Forest
    cv_summary = run_stratified_kfold_cv("random_forest", work_df, valid_features, target=clf_target, n_splits=5)
    rf_bundle = train_ensemble_random_forest(work_df, valid_features, target=clf_target)
    STATE["rf_bundle"] = rf_bundle

    return {
        "status": "success",
        "dataset_name": STATE["active_dataset_name"],
        "target_col": STATE["target_col"],
        "features_used": len(valid_features),
        "classification_metrics": all_clf["logistic_regression"]["metrics"],
        "leaderboard": leaderboard,
        "regression_metrics": reg_metrics,
        "cv_summary": cv_summary,
    }


# =====================================================================
# API: REGRESSION ANALYSIS
# =====================================================================
@app.post("/api/regression/simple")
async def run_simple_regression(payload: Dict[str, Any]):
    work_df, valid_features, reg_target, _, _ = _get_modeling_context("academic_stage")
    num_feats = [f for f in valid_features if pd.api.types.is_numeric_dtype(work_df[f])]
    feature = payload.get("feature")
    if feature not in num_feats and num_feats:
        feature = num_feats[0]
    if not feature:
        return JSONResponse(status_code=400, content={"status": "error", "message": "No numerical predictor features found."})

    test_size = float(payload.get("test_size", 0.20))
    res = train_simple_linear_regression(work_df, feature=feature, target=reg_target, test_size=test_size)
    scatter_pts = [{"actual": round(float(a), 2), "predicted": round(float(p), 2), "residual": round(float(a - p), 2)} for a, p in zip(res["y_test"], res["y_pred_test"])]

    return {
        "status": "success",
        "feature": feature,
        "target": STATE["target_col"],
        "numeric_features": num_feats,
        "metrics": res["metrics"],
        "scatter_points": scatter_pts,
    }


@app.post("/api/regression/multiple")
async def run_multiple_regression(payload: Dict[str, Any]):
    mode = payload.get("mode", "early_warning")
    test_size = float(payload.get("test_size", 0.20))
    work_df, valid_features, reg_target, _, _ = _get_modeling_context(mode)

    res = train_multiple_linear_regression(work_df, features=valid_features, target=reg_target, test_size=test_size)
    STATE["active_mlr_bundle"] = res
    scatter_pts = [{"actual": round(float(a), 2), "predicted": round(float(p), 2), "residual": round(float(a - p), 2)} for a, p in zip(res["y_test"], res["y_pred_test"])]

    return {
        "status": "success",
        "mode": mode,
        "target": STATE["target_col"],
        "metrics": res["metrics"],
        "coefficients": res["coefficients_df"].to_dict(orient="records"),
        "scatter_points": scatter_pts,
    }


# =====================================================================
# API: CLASSIFICATION ANALYSIS
# =====================================================================
@app.post("/api/classification/train")
async def run_classification(payload: Dict[str, Any]):
    algo = payload.get("algorithm", "logistic_regression")
    mode = payload.get("mode", "early_warning")
    test_size = float(payload.get("test_size", 0.20))
    class_weight = payload.get("class_weight", "balanced")

    work_df, valid_features, _, clf_target, _ = _get_modeling_context(mode)

    res = train_single_classifier(
        algorithm=algo,
        df=work_df,
        features=valid_features,
        target=clf_target,
        test_size=test_size,
        class_weight=class_weight if class_weight != "none" else None,
    )
    STATE["active_single_clf"] = res
    cm_interp = explain_educational_confusion_matrix(res["confusion_matrix"])

    all_res = train_all_classifiers(work_df, valid_features, target=clf_target, test_size=test_size)
    STATE["all_classifiers_res"] = all_res
    roc_dict = {
        "Logistic Regression": (all_res["logistic_regression"]["fpr"], all_res["logistic_regression"]["tpr"], all_res["logistic_regression"]["roc_auc"]),
        "Decision Tree": (all_res["decision_tree"]["fpr"], all_res["decision_tree"]["tpr"], all_res["decision_tree"]["roc_auc"]),
        "SVM (RBF)": (all_res["svm"]["fpr"], all_res["svm"]["tpr"], all_res["svm"]["roc_auc"]),
    }
    roc_series = {}
    for k, (fpr_arr, tpr_arr, auc_val) in roc_dict.items():
        roc_series[k] = {
            "auc": round(float(auc_val), 3),
            "points": [{"fpr": round(float(f), 3), "tpr": round(float(t), 3)} for f, t in zip(fpr_arr, tpr_arr)],
        }

    leaderboard_df = build_model_comparison_table(all_res)
    cm_matrix = res["confusion_matrix"].tolist() if hasattr(res["confusion_matrix"], "tolist") else res["confusion_matrix"]

    return {
        "status": "success",
        "algorithm": algo,
        "mode": mode,
        "target": STATE["target_col"],
        "metrics": res["metrics"],
        "confusion_matrix": cm_matrix,
        "classification_report": res["classification_report"],
        "roc_series": roc_series,
        "confusion_interpretation": cm_interp,
        "leaderboard": leaderboard_df.to_dict(orient="records"),
    }


# =====================================================================
# API: BIAS & FAIRNESS ANALYSIS
# =====================================================================
@app.post("/api/fairness/audit")
async def run_fairness_audit(payload: Dict[str, Any]):
    work_df, valid_features, _, clf_target, _ = _get_modeling_context("early_warning")

    clf = STATE["active_single_clf"]
    if clf is None or clf.get("features") != valid_features:
        clf = train_single_classifier("logistic_regression", work_df, valid_features, target=clf_target, test_size=0.25)
        STATE["active_single_clf"] = clf

    cat_candidates = [c for c in valid_features if not pd.api.types.is_numeric_dtype(work_df[c]) or work_df[c].nunique() <= 6]
    demographic_col = payload.get("demographic_col", "sex")
    if demographic_col not in clf["X_test"].columns:
        demographic_col = cat_candidates[0] if cat_candidates else valid_features[0]

    fair_df = evaluate_group_fairness(
        df_test=clf["X_test"],
        y_true=clf["y_test"],
        y_pred=clf["y_pred_test"],
        demographic_col=demographic_col,
    )
    disp = compute_fairness_disparities(fair_df)

    return {
        "status": "success",
        "demographic_col": demographic_col,
        "available_attributes": cat_candidates[:10],
        "fairness_table": fair_df.to_dict(orient="records"),
        "disparities": disp,
    }


# =====================================================================
# API: CLUSTERING
# =====================================================================
@app.post("/api/clustering/run")
async def run_clustering_api(payload: Dict[str, Any]):
    df = get_current_df()
    n_clusters = int(payload.get("n_clusters", 3))
    method = payload.get("method", "kmeans")

    X_scaled, _, _ = prepare_clustering_data(df)
    k_diag = compute_optimal_k_metrics(X_scaled, max_k=min(8, max(3, len(X_scaled) - 1)))

    if method == "kmeans":
        c_df, _, prof_df = run_kmeans_clustering(df, n_clusters=n_clusters)
        STATE["kmeans_profiles"] = prof_df
    else:
        c_df, _, prof_df = run_hierarchical_clustering(df, n_clusters=n_clusters)

    dendro_bytes = generate_dendrogram_figure(df, sample_size=40)
    dendro_b64 = base64.b64encode(dendro_bytes).decode("utf-8")

    k_diagnostics = [
        {"k": k, "inertia": round(iner, 1), "silhouette": sil}
        for k, iner, sil in zip(k_diag["k_range"], k_diag["inertias"], k_diag["silhouette_scores"])
    ]
    pca_points = [
        {
            "pca1": round(float(row["PCA1"]), 3),
            "pca2": round(float(row["PCA2"]), 3),
            "cluster": int(row["Cluster"]),
            "label": str(row.get("Cluster_Name", f"Cluster {row['Cluster']}")),
            "g3": float(row.get("G3", 0)),
        }
        for _, row in c_df.head(400).iterrows()
    ]

    return {
        "status": "success",
        "method": method,
        "n_clusters": n_clusters,
        "best_k_silhouette": k_diag["best_k_silhouette"],
        "k_diagnostics": k_diagnostics,
        "pca_points": pca_points,
        "profiles": prof_df.to_dict(orient="records"),
        "dendrogram_base64": f"data:image/png;base64,{dendro_b64}",
    }


# =====================================================================
# API: ENSEMBLE & STRATIFIED CROSS-VALIDATION
# =====================================================================
@app.post("/api/ensemble/cv")
async def run_ensemble_cv(payload: Dict[str, Any]):
    n_splits = int(payload.get("n_splits", 5))
    model_type = payload.get("model_type", "random_forest")
    mode = payload.get("mode", "early_warning")

    work_df, valid_features, _, clf_target, _ = _get_modeling_context(mode)

    cv_res = run_stratified_kfold_cv(model_type, work_df, valid_features, target=clf_target, n_splits=n_splits)
    rf_bundle = train_ensemble_random_forest(work_df, valid_features, target=clf_target)
    STATE["rf_bundle"] = rf_bundle

    return {
        "status": "success",
        "cv_summary": cv_res,
        "rf_metrics": rf_bundle["metrics"],
        "feature_importances_table": rf_bundle["feature_importances_df"].to_dict(orient="records"),
    }


# =====================================================================
# API: DYNAMIC OUTCOME INFERENCE
# =====================================================================
@app.post("/api/prediction/infer")
async def run_student_prediction(payload: Dict[str, Any]):
    df = get_current_df()
    student_id = payload.get("student_id", "REC-001")
    mode = payload.get("mode", "early_warning")
    student_data = payload.get("features", {})

    work_df, feats, reg_target, clf_target, _ = _get_modeling_context(mode)

    clf = STATE["active_single_clf"]
    reg = STATE["active_mlr_bundle"]

    if clf is None or clf.get("features") != feats:
        clf = train_single_classifier("logistic_regression", work_df, feats, target=clf_target)
        STATE["active_single_clf"] = clf
    if reg is None or reg.get("features") != feats:
        reg = train_multiple_linear_regression(work_df, feats, target=reg_target)
        STATE["active_mlr_bundle"] = reg

    # Coerce user values smoothly against dataset schema
    if STATE["is_builtin"] and "G3" in df.columns:
        is_valid, errors, sanitized = validate_student_inputs(student_data, mode=mode)
        if not is_valid:
            return JSONResponse(status_code=400, content={"status": "error", "errors": errors})
    else:
        sanitized = {}
        for col in feats:
            raw_v = student_data.get(col)
            if pd.api.types.is_numeric_dtype(df[col]):
                try:
                    sanitized[col] = float(raw_v) if raw_v not in [None, ""] else float(df[col].median())
                except Exception:
                    sanitized[col] = float(df[col].median())
            else:
                sanitized[col] = str(raw_v) if raw_v not in [None, ""] else str(df[col].dropna().mode().iloc[0])

    pred = predict_student_risk(
        student_data=sanitized,
        classification_bundle=clf,
        regression_bundle=reg,
        mode=mode,
    )
    STATE["last_prediction"] = pred
    contrib_records = pred["explanation"]["contributions_df"].head(12).to_dict(orient="records")

    rec_id = save_prediction(
        student_ref_id=student_id,
        prediction_mode=mode,
        predicted_grade=pred["predicted_grade"],
        predicted_pass=pred["predicted_pass"],
        fail_probability=pred["fail_probability"],
        risk_category=pred["risk_category"],
        model_used=pred["model_used"],
        input_features=sanitized,
    )

    return {
        "status": "success",
        "record_id": rec_id,
        "student_id": student_id,
        "target_col": STATE["target_col"],
        "predicted_grade": pred["predicted_grade"],
        "predicted_pass": pred["predicted_pass"],
        "fail_probability": pred["fail_probability"],
        "pass_probability": pred["pass_probability"],
        "risk_category": pred["risk_category"],
        "model_used": pred["model_used"],
        "recommendations": pred["recommendations"],
        "contributions": contrib_records,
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
        recent_predictions=history_df,
    )

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=report_{STATE['active_dataset_id'].lower()}.pdf"},
    )


@app.get("/api/export/excel")
async def export_excel():
    df = get_current_df()
    meta = get_dataset_metadata(df)
    history_df = get_all_predictions()

    excel_bytes = export_complete_excel_workbook(
        dataset_name=STATE["active_dataset_name"],
        metadata_df=meta["column_details_df"],
        predictions_df=history_df,
    )

    return StreamingResponse(
        io.BytesIO(excel_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=analytics_{STATE['active_dataset_id'].lower()}.xlsx"},
    )


@app.get("/api/export/cleaned_csv")
async def export_cleaned_csv():
    df = get_current_df()
    export_cols = [c for c in df.columns if c not in {"passed", "_ml_target_binary", "_ml_target_reg"}]
    csv_bytes = df_to_csv_bytes(df[export_cols])
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=cleaned_{STATE['active_dataset_id'].lower()}.csv"},
    )


@app.get("/api/export/history_csv")
async def export_history_csv():
    df = get_all_predictions()
    csv_bytes = df_to_csv_bytes(df)
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=prediction_history.csv"},
    )


if __name__ == "__main__":
    print("Starting Multi-Dataset Analytics Server (FastAPI)...")
    uvicorn.run("app:app", host="0.0.0.0", port=8501, reload=False)
