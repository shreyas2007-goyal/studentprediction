"""
Master FastAPI Application for Student Performance & Dataset Analytics Workbench.
Supports multi-format dataset ingestion (.csv, .txt, .xlsx, .docx), dynamic cleaning,
and end-to-end scikit-learn regression, classification, fairness, clustering & inference.
"""
import contextvars
import hashlib
import io
import json
import base64
import os
import random
import re
import threading
import uuid
from pathlib import Path
from typing import Dict, Any, Optional, List, Tuple

from fastapi import FastAPI, Request, UploadFile, File, Form, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse, Response, StreamingResponse
try:
    from fastapi.staticfiles import StaticFiles
    from fastapi.templating import Jinja2Templates
except ImportError:
    StaticFiles = None
    Jinja2Templates = None
import pandas as pd
import numpy as np
try:
    import uvicorn
except ImportError:
    uvicorn = None

import config
from modules import auth_service, dataset_manager, model_store, telemetry_service
from modules.data_loader import (
    load_dataset,
    get_dataset_metadata,
    compare_datasets,
)
from modules.dataset_manager import (
    parse_uploaded_file,
    validate_student_performance_dataset,
    infer_default_target_config,
    register_uploaded_dataset,
    update_registered_dataset,
    delete_registered_dataset,
    list_all_datasets,
    list_kaggle_datasets,
    load_registered_dataset,
    prepare_modeling_dataframe,
    get_dynamic_input_schema,
)
from modules.chart_generator import generate_chart_image
from modules.model_store import (
    save_live_trained_model,
    load_saved_model,
    list_saved_models,
    delete_saved_model,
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
    title="Student Performance & Dataset Analytics API",
    description="Multi-Dataset Machine Learning & Student Performance Analytics Server",
    version=config.PROJECT_VERSION,
)

TEMPLATES_DIR = config.BASE_DIR / "templates"
STATIC_DIR = config.BASE_DIR / "static"
if not config.IS_SERVERLESS:
    TEMPLATES_DIR.mkdir(parents=True, exist_ok=True)
    STATIC_DIR.mkdir(parents=True, exist_ok=True)
    if StaticFiles and STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
templates = Jinja2Templates(directory=str(TEMPLATES_DIR)) if (Jinja2Templates and TEMPLATES_DIR.exists()) else None

# Per-Visitor Isolated Workspaces
_CURRENT_WS_ID: contextvars.ContextVar[str] = contextvars.ContextVar("app_ws_id", default="default")
_WORKSPACES: Dict[str, Dict[str, Any]] = {}
_MODEL_BUNDLE_CACHE: Dict[Tuple[str, str, str, str], Dict[str, Any]] = {}
_WS_LOCK = threading.Lock()


def _get_cached_bundles(mode: str) -> Optional[Dict[str, Any]]:
    ws_id = _CURRENT_WS_ID.get() or "default"
    ds_id = str(STATE.get("active_dataset_id") or "")
    ds_ver = str(STATE.get("dataset_version") or "")
    key = (ws_id if not ds_ver.startswith("preset:") else "__preset__", ds_id, ds_ver, mode)
    with _WS_LOCK:
        return _MODEL_BUNDLE_CACHE.get(key)


def _set_cached_bundles(mode: str, clf: Any, reg: Any) -> None:
    ws_id = _CURRENT_WS_ID.get() or "default"
    ds_id = str(STATE.get("active_dataset_id") or "")
    ds_ver = str(STATE.get("dataset_version") or "")
    key = (ws_id if not ds_ver.startswith("preset:") else "__preset__", ds_id, ds_ver, mode)
    with _WS_LOCK:
        if len(_MODEL_BUNDLE_CACHE) >= 24 and key not in _MODEL_BUNDLE_CACHE:
            _MODEL_BUNDLE_CACHE.pop(next(iter(_MODEL_BUNDLE_CACHE)), None)
        _MODEL_BUNDLE_CACHE[key] = {"clf": clf, "reg": reg}


def _new_workspace_dict() -> Dict[str, Any]:
    return {
        "active_dataset_id": "Mathematics",
        "active_dataset_name": "Mathematics",
        "filename": "student-mat.csv",
        "file_type": "csv",
        "dataset_version": "preset:Mathematics",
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


def _get_ws_dict() -> Dict[str, Any]:
    ws_id = _CURRENT_WS_ID.get() or "default"
    ws = _WORKSPACES.get(ws_id)
    if ws is not None:
        return ws
    with _WS_LOCK:
        ws = _WORKSPACES.get(ws_id)
        if ws is None:
            if len(_WORKSPACES) > 100:
                oldest_key = next((k for k in _WORKSPACES if k != "default"), None)
                if oldest_key is not None:
                    _WORKSPACES.pop(oldest_key, None)
            ws = _new_workspace_dict()
            _WORKSPACES[ws_id] = ws
        return ws


class _WorkspaceProxy:
    """Routes all STATE[...] reads and writes cleanly to the current visitor's isolated workspace."""
    def __getitem__(self, key: str) -> Any:
        return _get_ws_dict()[key]

    def __setitem__(self, key: str, value: Any) -> None:
        _get_ws_dict()[key] = value

    def get(self, key: str, default: Any = None) -> Any:
        return _get_ws_dict().get(key, default)

    def __contains__(self, key: str) -> bool:
        return key in _get_ws_dict()


STATE: Any = _WorkspaceProxy()


def _activate_preset_sync(choice: str) -> bool:
    if choice in ["Mathematics", "Portuguese"]:
        df, err = load_dataset(choice)
        if err or df is None:
            return False
        STATE["active_dataset_id"] = choice
        STATE["active_dataset_name"] = choice
        STATE["filename"] = "student-mat.csv" if choice == "Mathematics" else "student-por.csv"
        STATE["file_type"] = "csv"
        STATE["dataset_version"] = f"preset:{choice}"
        STATE["is_builtin"] = True
        STATE["active_df"] = df
        STATE["raw_df"] = df.copy()
        STATE["target_col"] = "G3"
        STATE["target_type"] = "numeric"
        STATE["cutoff"] = 10.0
        STATE["positive_label"] = ">= 10"
        STATE["excluded_cols"] = ["G1", "G2"]
        STATE["is_cleaned"] = False
        _reset_model_caches()
        return True

    df, meta, err = load_registered_dataset(choice)
    if err or df is None or meta is None:
        return False
    STATE["active_dataset_id"] = meta["id"]
    STATE["active_dataset_name"] = meta["name"]
    STATE["filename"] = meta.get("filename", f"{meta['id']}.csv")
    STATE["file_type"] = meta.get("file_type", "csv")
    STATE["dataset_version"] = meta.get("version") or (f"preset:{choice}" if choice.startswith("kaggle_") else f"custom:{choice}")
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
    saved = load_saved_model(STATE["active_dataset_id"])
    if saved:
        STATE["active_single_clf"] = saved.get("clf_bundle")
        STATE["active_mlr_bundle"] = saved.get("reg_bundle")
    return True


def _build_workspace_snapshot() -> Optional[Dict[str, Any]]:
    df = get_current_df()
    csv_buf = df.to_csv(index=False)
    if len(csv_buf.encode("utf-8")) > 3_500_000:
        return None
    return {
        "dataset_id": STATE["active_dataset_id"],
        "name": STATE["active_dataset_name"],
        "filename": STATE.get("filename") or f"{STATE['active_dataset_id']}.csv",
        "file_type": STATE.get("file_type") or "csv",
        "is_builtin": STATE["is_builtin"],
        "target_col": STATE["target_col"],
        "target_type": STATE["target_type"],
        "cutoff": float(STATE["cutoff"]),
        "positive_label": STATE["positive_label"],
        "excluded_cols": STATE["excluded_cols"],
        "is_cleaned": bool(STATE["is_cleaned"]),
        "version": STATE.get("dataset_version") or "v1",
        "csv_text": csv_buf,
    }


def _apply_ml_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups"
    return response


def _safe_dl_name(val: str, default: str = "dataset") -> str:
    clean = re.sub(r"[^A-Za-z0-9_-]", "_", str(val or default).lower()).strip("_")[:64]
    return clean or default


@app.middleware("http")
async def workspace_isolation_middleware(request: Request, call_next):
    raw_ws = (
        request.headers.get("X-Workspace-Id")
        or request.query_params.get("workspace_id")
        or "default"
    )
    client_ws = re.sub(r"[^A-Za-z0-9_-]", "", str(raw_ws))[:32] or "default"
    path = request.url.path
    public_paths = {
        "/api/health",
        "/api/auth/providers",
        "/api/auth/google/send-otp",
        "/api/auth/google/verify-otp",
        "/api/auth/email/send-otp",
        "/api/auth/email/verify-otp",
        "/api/auth/phone/send-otp",
        "/api/auth/phone/verify-otp",
        "/api/telemetry/track",
        "/api/telemetry/daily-digest",
    }
    decoded_user = None
    if path.startswith("/api/") and path not in public_paths:
        auth_h = request.headers.get("authorization") or ""
        token = auth_h[7:].strip() if auth_h.lower().startswith("bearer ") else (request.cookies.get("sp_session") or "").strip() or None
        decoded_user = auth_service.verify_token(token)
        if not decoded_user:
            return _apply_ml_security_headers(
                JSONResponse(
                    status_code=401,
                    content={"status": "error", "message": "Authentication required."},
                )
            )
        request.state.user = decoded_user

    # Bind workspace ID strictly to authenticated user_id so guessing X-Workspace-Id never crosses tenants
    if decoded_user and decoded_user.get("user_id"):
        u_hash = hashlib.sha256(str(decoded_user["user_id"]).encode("utf-8")).hexdigest()[:10]
        ws_id = f"u{u_hash}_{client_ws}"[:48]
    else:
        ws_id = client_ws

    t1 = _CURRENT_WS_ID.set(ws_id)
    t2 = dataset_manager.CURRENT_WS_ID.set(ws_id)
    t3 = model_store.CURRENT_MODEL_WS_ID.set(ws_id)
    try:
        skip_sync_paths = {
            "/api/workspace/sync",
            "/api/dataset/upload",
            "/api/dataset/switch",
            "/api/dataset/random",
            "/api/dataset/list",
            "/api/health",
            "/api/auth/providers",
            "/api/auth/google/send-otp",
            "/api/auth/google/verify-otp",
            "/api/auth/email/send-otp",
            "/api/auth/email/verify-otp",
            "/api/auth/phone/send-otp",
            "/api/auth/phone/verify-otp",
            "/api/telemetry/track",
            "/api/telemetry/summary",
            "/api/telemetry/export",
            "/api/telemetry/send-digest",
            "/api/telemetry/daily-digest",
            "/api/telemetry/logs",
        }
        req_ds_id = request.headers.get("X-Dataset-Id")
        req_ds_ver = request.headers.get("X-Dataset-Version")

        if (
            req_ds_id
            and path.startswith("/api/")
            and not path.startswith("/api/auth/")
            and path not in skip_sync_paths
        ):
            cur_id = STATE["active_dataset_id"]
            cur_ver = STATE.get("dataset_version")
            needs_ds = (cur_id != req_ds_id) or (STATE["active_df"] is None)
            needs_ver = bool(req_ds_ver and cur_ver != req_ds_ver)
            if needs_ds or needs_ver:
                is_preset_ver = not req_ds_ver or req_ds_ver.startswith("preset:")
                loaded_ok = False
                is_preset_id = req_ds_id in ("Mathematics", "Portuguese") or req_ds_id.startswith("kaggle_")
                if STATE["active_df"] is None or cur_id != req_ds_id:
                    if is_preset_ver and is_preset_id:
                        loaded_ok = _activate_preset_sync(req_ds_id)
                elif is_preset_ver and is_preset_id:
                    loaded_ok = True
                if not loaded_ok or (req_ds_ver and STATE.get("dataset_version") != req_ds_ver):
                    return _apply_ml_security_headers(
                        JSONResponse(
                            status_code=409,
                            content={
                                "status": "error",
                                "code": "WORKSPACE_SYNC_REQUIRED",
                                "dataset_id": req_ds_id,
                                "message": "Workspace dataset synchronization required.",
                            },
                        )
                    )
        response = await call_next(request)
        return _apply_ml_security_headers(response)
    finally:
        model_store.CURRENT_MODEL_WS_ID.reset(t3)
        dataset_manager.CURRENT_WS_ID.reset(t2)
        _CURRENT_WS_ID.reset(t1)


@app.post("/api/workspace/sync")
async def sync_workspace_dataset(payload: Dict[str, Any]):
    """Restores a visitor's uploaded or cleaned dataset seamlessly onto a cold serverless container."""
    csv_text = payload.get("csv_text")
    raw_ds_id = payload.get("dataset_id")
    if not raw_ds_id:
        return JSONResponse(status_code=400, content={"status": "error", "message": "dataset_id is required."})
    try:
        ds_id = dataset_manager._validate_safe_dataset_id(str(raw_ds_id))
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"status": "error", "message": str(exc)})

    if not csv_text:
        if _activate_preset_sync(ds_id):
            ver = STATE.get("dataset_version")
            return {
                "status": "success",
                "active_dataset_id": STATE["active_dataset_id"],
                "dataset_version": ver,
                "version": ver,
            }
        return JSONResponse(status_code=404, content={"status": "error", "message": "csv_text missing for custom sync."})

    df, _ = parse_uploaded_file(payload.get("filename") or "dataset.csv", csv_text.encode("utf-8"))
    is_preset_id = ds_id in ("Mathematics", "Portuguese") or ds_id.startswith("kaggle_")
    if not is_preset_id:
        try:
            validate_student_performance_dataset(df)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"status": "error", "message": str(exc)})
        entry = register_uploaded_dataset(
            name=payload.get("name") or ds_id,
            filename=payload.get("filename") or f"{ds_id}.csv",
            df=df,
            file_type=payload.get("file_type") or "csv",
            ds_id=ds_id,
            override_cfg=payload,
        )
    else:
        entry = payload

    STATE["active_dataset_id"] = ds_id
    STATE["active_dataset_name"] = entry.get("name") or payload.get("name") or ds_id
    STATE["filename"] = payload.get("filename") or f"{ds_id}.csv"
    STATE["file_type"] = payload.get("file_type") or "csv"
    STATE["is_builtin"] = ds_id in ("Mathematics", "Portuguese")
    STATE["active_df"] = df
    STATE["raw_df"] = df.copy()
    STATE["target_col"] = payload.get("target_col") or entry.get("target_col") or list(df.columns)[-1]
    STATE["target_type"] = payload.get("target_type") or entry.get("target_type") or "numeric"
    STATE["cutoff"] = float(payload.get("cutoff", entry.get("cutoff", 0.5)))
    STATE["positive_label"] = payload.get("positive_label") or entry.get("positive_label")
    STATE["excluded_cols"] = payload.get("excluded_cols") if payload.get("excluded_cols") is not None else entry.get("excluded_cols", [])
    STATE["is_cleaned"] = bool(payload.get("is_cleaned", False))
    STATE["dataset_version"] = payload.get("version") or f"custom:{uuid.uuid4().hex[:8]}"
    _reset_model_caches()
    return {
        "status": "success",
        "active_dataset_id": STATE["active_dataset_id"],
        "dataset_version": STATE["dataset_version"],
        "version": STATE["dataset_version"],
        "rows": len(df),
    }


def _reset_model_caches() -> None:
    for k in ["active_single_clf", "active_mlr_bundle", "rf_bundle", "all_classifiers_res", "kmeans_profiles"]:
        STATE[k] = None


def get_current_df() -> pd.DataFrame:
    """Retrieves the visitor workspace dataframe; defaults cleanly to Mathematics."""
    if STATE["active_df"] is None:
        df, _ = load_dataset("Mathematics")
        STATE["active_df"] = df
        STATE["raw_df"] = df.copy()
        STATE["active_dataset_id"] = "Mathematics"
        STATE["active_dataset_name"] = "Mathematics"
        STATE["filename"] = "student-mat.csv"
        STATE["file_type"] = "csv"
        STATE["dataset_version"] = "preset:Mathematics"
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


@app.post("/api/auth/google/send-otp")
async def py_google_send_otp(request: Request, payload: Dict[str, Any]):
    client_ip = request.client.host if request.client else "unknown"
    try:
        return auth_service.request_google_otp(
            email=payload.get("email"),
            name=payload.get("name"),
            id_token=payload.get("id_token"),
            access_token=payload.get("access_token"),
            client_ip=client_ip,
        )
    except auth_service.MailDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "code": "OTP_MAIL_UNCONFIGURED", "error": str(e)})
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except PermissionError as e:
        return JSONResponse(status_code=401, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "Failed to send verification OTP."})


@app.get("/api/auth/providers")
async def py_auth_providers():
    return {"success": True, **auth_service.get_auth_providers_status()}


@app.post("/api/auth/email/send-otp")
async def py_email_send_otp(request: Request, payload: Dict[str, Any]):
    client_ip = request.client.host if request.client else "unknown"
    try:
        return auth_service.request_google_otp(
            email=payload.get("email"),
            name=payload.get("name"),
            client_ip=client_ip,
            require_gmail=False,
        )
    except auth_service.MailDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "code": "OTP_MAIL_UNCONFIGURED", "error": str(e)})
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "Failed to send verification OTP."})


@app.post("/api/auth/email/verify-otp")
async def py_email_verify_otp(request: Request, payload: Dict[str, Any]):
    return await py_google_verify_otp(request, payload)


@app.post("/api/auth/phone/send-otp")
async def py_phone_send_otp(request: Request, payload: Dict[str, Any]):
    client_ip = request.client.host if request.client else "unknown"
    try:
        return auth_service.request_phone_otp(
            phone=str(payload.get("phone") or ""),
            name=payload.get("name"),
            client_ip=client_ip,
        )
    except auth_service.SmsDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "code": "SMS_UNCONFIGURED", "error": str(e)})
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "Failed to send SMS verification OTP."})


@app.post("/api/auth/phone/verify-otp")
async def py_phone_verify_otp(payload: Dict[str, Any]):
    try:
        return auth_service.verify_phone_otp(
            challenge_token=str(payload.get("challenge_token") or ""),
            otp_code=str(payload.get("otp") or ""),
        )
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except PermissionError as e:
        return JSONResponse(status_code=401, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "SMS verification failed."})


@app.get("/api/auth/profile")
async def py_auth_profile_get(request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        return JSONResponse(status_code=401, content={"success": False, "error": "Authentication required."})
    return {"success": True, "user": auth_service.get_user_profile_dict(user)}


@app.put("/api/auth/profile")
async def py_auth_profile_put(request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        return JSONResponse(status_code=401, content={"success": False, "error": "Authentication required."})
    try:
        body = await request.json()
    except Exception:
        body = {}
    try:
        return auth_service.update_user_profile(
            decoded_user=user,
            name=body.get("name") if "name" in body else None,
            phone=body.get("phone") if "phone" in body else None,
            department=body.get("department") if "department" in body else None,
            avatar=body.get("avatar") if "avatar" in body else "__KEEP__",
        )
    except (ValueError, PermissionError) as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "Failed to update profile."})


@app.post("/api/auth/google/verify-otp")
async def py_google_verify_otp(request: Request, payload: Dict[str, Any]):
    try:
        res = auth_service.verify_google_otp(
            challenge_token=str(payload.get("challenge_token") or ""),
            otp_code=str(payload.get("otp") or ""),
        )
        try:
            u = res.get("user") or {}
            telemetry_service.record_event(
                headers=dict(request.headers),
                client_host=request.client.host if request.client else None,
                event_type="login_success",
                page_or_tab="login",
                action_detail=f"Signed in via {u.get('authProvider', 'email')} OTP",
                user=u,
                session_id=payload.get("session_id") or request.headers.get("x-sp-session-id"),
                visitor_id=payload.get("visitor_id") or request.headers.get("x-sp-visitor-id"),
                client_meta=payload.get("client_meta") if isinstance(payload.get("client_meta"), dict) else {},
            )
        except Exception:
            pass
        return res
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except PermissionError as e:
        return JSONResponse(status_code=401, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "OTP verification failed."})


# =====================================================================
# API: VISITOR & ACTIVITY TELEMETRY (/api/telemetry/*)
# =====================================================================
@app.post("/api/telemetry/track")
async def py_telemetry_track(request: Request):
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    auth_h = request.headers.get("authorization") or ""
    token = auth_h[7:].strip() if auth_h.lower().startswith("bearer ") else None
    decoded_user = auth_service.verify_token(token) if token else None
    res = telemetry_service.record_event(
        headers=dict(request.headers),
        client_host=request.client.host if request.client else None,
        event_type=str(body.get("event_type") or "page_visit"),
        page_or_tab=str(body.get("page_or_tab") or "/"),
        action_detail=str(body.get("action_detail") or ""),
        dataset_name=str(body.get("dataset_name") or ""),
        session_id=body.get("session_id") or request.headers.get("x-sp-session-id"),
        visitor_id=body.get("visitor_id") or request.headers.get("x-sp-visitor-id"),
        user=decoded_user,
        client_meta=body.get("client_meta") if isinstance(body.get("client_meta"), dict) else {},
        enforce_rate_limit=True,
        trusted_server_event=False,
    )
    return {"success": True, "data": res}


@app.get("/api/telemetry/summary")
async def py_telemetry_summary(request: Request, date: Optional[str] = None, limit: int = 120):
    user = getattr(request.state, "user", None)
    if not auth_service.is_admin_user(user):
        return JSONResponse(status_code=403, content={"success": False, "error": "Restricted: administrator email access required."})
    return {"success": True, "data": telemetry_service.get_telemetry_summary(date_str=date, limit=min(500, max(10, limit)))}


@app.get("/api/telemetry/export")
async def py_telemetry_export(request: Request, date: Optional[str] = None):
    user = getattr(request.state, "user", None)
    if not auth_service.is_admin_user(user):
        return JSONResponse(status_code=403, content={"success": False, "error": "Restricted: administrator email access required."})
    csv_bytes = telemetry_service.export_telemetry_csv(date_str=date)
    fname = f"visitor_activity_{date or telemetry_service._today_ist_str()}.csv"
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={fname}"},
    )


@app.post("/api/telemetry/send-digest")
async def py_telemetry_send_digest(request: Request):
    user = getattr(request.state, "user", None)
    if not auth_service.is_admin_user(user):
        return JSONResponse(status_code=403, content={"success": False, "error": "Restricted: administrator email access required."})
    try:
        body = await request.json()
    except Exception:
        body = {}
    try:
        res = telemetry_service.send_daily_digest(date_str=(body or {}).get("date"), trigger_source="manual_admin")
        return {"success": True, "data": res}
    except auth_service.MailDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "error": str(e)})
    except Exception as e:
        return JSONResponse(status_code=500, content={"success": False, "error": f"Failed to send digest email: {e}"})


@app.get("/api/telemetry/daily-digest")
async def py_telemetry_daily_digest(request: Request, date: Optional[str] = None):
    import hmac, os
    auth_h = request.headers.get("authorization") or ""
    bearer = auth_h[7:].strip() if auth_h.lower().startswith("bearer ") else ""
    cron_secret = (os.environ.get("CRON_SECRET") or "").strip()
    authorized_cron = bool(cron_secret and bearer and hmac.compare_digest(bearer, cron_secret))
    decoded = auth_service.verify_token(bearer) if (bearer and not authorized_cron) else None
    authorized_admin = auth_service.is_admin_user(decoded)
    if not (authorized_cron or authorized_admin):
        return JSONResponse(status_code=401, content={"success": False, "error": "Valid cron secret or admin auth required."})
    try:
        res = telemetry_service.send_daily_digest(date_str=date, trigger_source="vercel_cron" if authorized_cron else "admin_api")
        return {"success": True, "data": res}
    except auth_service.MailDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "error": str(e)})
    except Exception as e:
        return JSONResponse(status_code=500, content={"success": False, "error": f"Digest error: {e}"})


@app.delete("/api/telemetry/logs")
async def py_telemetry_clear(request: Request, date: Optional[str] = None):
    user = getattr(request.state, "user", None)
    if not auth_service.is_admin_user(user):
        return JSONResponse(status_code=403, content={"success": False, "error": "Restricted: administrator email access required."})
    removed = telemetry_service.clear_telemetry_logs(date_str=date)
    return {"success": True, "removed": removed}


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

    saved_bundle = load_saved_model(STATE["active_dataset_id"])

    return {
        "active_dataset_id": STATE["active_dataset_id"],
        "active_dataset_name": STATE["active_dataset_name"],
        "dataset_version": STATE.get("dataset_version") or "preset:Mathematics",
        "is_builtin": STATE["is_builtin"],
        "is_kaggle": str(STATE["active_dataset_id"]).startswith("kaggle_"),
        "is_cleaned": STATE["is_cleaned"],
        "is_trained": saved_bundle is not None or STATE["active_single_clf"] is not None,
        "saved_model_info": saved_bundle["summary"] if saved_bundle else None,
        "kaggle_dir": str(config.KAGGLE_DATA_DIR),
        "trained_models_dir": str(config.TRAINED_MODELS_DIR),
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
        "kaggle_dir": str(config.KAGGLE_DATA_DIR),
        "trained_models_dir": str(config.TRAINED_MODELS_DIR),
        "datasets": list_all_datasets(),
        "saved_models": list_saved_models(),
    }


@app.post("/api/dataset/switch")
async def switch_dataset(payload: Dict[str, Any]):
    choice = payload.get("dataset_id") or payload.get("dataset_name") or "Mathematics"
    if not _activate_preset_sync(choice):
        raise HTTPException(status_code=404 if choice not in ["Mathematics", "Portuguese"] else 400, detail=f"Dataset '{choice}' not found.")

    saved = load_saved_model(STATE["active_dataset_id"])
    return {
        "status": "success",
        "active_dataset_id": STATE["active_dataset_id"],
        "active_dataset_name": STATE["active_dataset_name"],
        "dataset_version": STATE.get("dataset_version"),
        "total_rows": len(STATE["active_df"]),
        "is_trained": saved is not None,
    }


def _evaluate_sample_predictions(
    work_df: pd.DataFrame,
    valid_features: List[str],
    reg_target: str,
    clf_target: str,
    clf_bundle: Dict[str, Any],
    reg_bundle: Optional[Dict[str, Any]],
    sample_n: int = 8,
) -> List[Dict[str, Any]]:
    """Runs live inference on sampled rows from the dataset to verify actual vs predicted outputs."""
    if len(work_df) == 0:
        return []
    sample_rows = work_df.sample(n=min(sample_n, len(work_df)), random_state=random.randint(1, 9999))
    target_col = STATE["target_col"] if STATE["target_col"] in work_df.columns else reg_target
    out: List[Dict[str, Any]] = []

    X_clf = clf_bundle["preprocessor"].transform(sample_rows[clf_bundle["features"]])
    clf_preds = clf_bundle["model"].predict(X_clf)
    clf_probs = clf_bundle["model"].predict_proba(X_clf) if hasattr(clf_bundle["model"], "predict_proba") else None

    reg_preds = None
    if reg_bundle is not None:
        X_reg = reg_bundle["preprocessor"].transform(sample_rows[reg_bundle["features"]])
        reg_preds = reg_bundle["model"].predict(X_reg)

    for i, (orig_idx, row) in enumerate(sample_rows.iterrows()):
        pred_cls = int(clf_preds[i])
        fail_p = round(float(clf_probs[i][0]), 3) if clf_probs is not None else (0.15 if pred_cls == 1 else 0.85)
        actual_val = row.get(target_col, "--")
        if hasattr(actual_val, "item"):
            actual_val = actual_val.item()
        actual_cls = int(row[clf_target])
        pred_num = round(float(reg_preds[i]), 2) if reg_preds is not None else None
        if pred_num is not None and target_col == "G3":
            pred_num = round(float(np.clip(pred_num, 0.0, 20.0)), 2)

        row_ref = (
            row.get("Student_ID")
            or row.get("StudentID")
            or row.get("student_id")
            or row.get("Student_Name")
            or f"Row #{orig_idx + 1}"
        )
        risk = "High Risk" if fail_p >= config.RISK_THRESHOLD_HIGH else ("Moderate Risk" if fail_p >= config.RISK_THRESHOLD_MODERATE else "Low Risk")
        out.append({
            "record_ref": str(row_ref),
            "actual_target": actual_val,
            "predicted_value": pred_num if pred_num is not None else ("Pass" if pred_cls == 1 else "Fail"),
            "actual_outcome": "Pass" if actual_cls == 1 else "Fail",
            "predicted_outcome": "Pass" if pred_cls == 1 else "Fail",
            "match": actual_cls == pred_cls,
            "fail_probability": fail_p,
            "risk_category": risk,
        })
    return out


@app.post("/api/models/live-train")
async def live_train_active_dataset(payload: Dict[str, Any] = None):
    """Live-trains ML pipeline on currently active dataset, saves Joblib models to Trained_Models/, and returns predictions."""
    payload = payload or {}
    algorithm = payload.get("algorithm", "logistic_regression")
    mode = payload.get("mode", "early_warning")
    df = get_current_df()
    work_df, valid_features, reg_target, clf_target, reg_supported = _get_modeling_context(mode)

    if len(valid_features) < 1:
        return JSONResponse(status_code=400, content={"status": "error", "message": "Dataset requires at least 1 predictor feature."})

    # Train classifier
    if algorithm == "random_forest":
        clf_res = train_ensemble_random_forest(work_df, valid_features, target=clf_target)
        clf_res["algorithm"] = "Random Forest"
    else:
        clf_res = train_single_classifier(algorithm, work_df, valid_features, target=clf_target, test_size=0.20)
    STATE["active_single_clf"] = clf_res

    # Train regressor if numeric target has > 2 unique values
    reg_res = None
    reg_metrics = None
    if reg_supported and pd.api.types.is_numeric_dtype(work_df[reg_target]):
        reg_res = train_multiple_linear_regression(work_df, valid_features, target=reg_target, test_size=0.20)
        STATE["active_mlr_bundle"] = reg_res
        reg_metrics = reg_res["metrics"]

    # Sample live predictions
    sample_preds = _evaluate_sample_predictions(
        work_df=work_df,
        valid_features=valid_features,
        reg_target=reg_target,
        clf_target=clf_target,
        clf_bundle=clf_res,
        reg_bundle=reg_res,
        sample_n=8,
    )

    summary_payload = {
        "algorithm": clf_res.get("algorithm", algorithm),
        "mode": mode,
        "rows_trained": int(len(work_df)),
        "features_used": int(len(valid_features)),
        "feature_names": valid_features,
        "classification_metrics": clf_res["metrics"],
        "regression_metrics": reg_metrics,
        "sample_predictions": sample_preds,
    }

    saved_meta = save_live_trained_model(
        ds_id=STATE["active_dataset_id"],
        dataset_name=STATE["active_dataset_name"],
        target_col=STATE["target_col"],
        cutoff=float(STATE["cutoff"]),
        clf_bundle=clf_res,
        reg_bundle=reg_res,
        summary_payload=summary_payload,
    )

    return {
        "status": "success",
        "active_dataset_id": STATE["active_dataset_id"],
        "dataset_version": STATE.get("dataset_version"),
        "saved_folder": saved_meta["folder"],
        "summary": saved_meta,
        "saved_models": list_saved_models(),
    }


@app.post("/api/dataset/random")
async def pick_random_dataset(payload: Dict[str, Any] = None):
    """Picks a random dataset (from Kaggle_Datasets by default) and optionally live-trains & evaluates on it."""
    payload = payload or {}
    scope = payload.get("scope", "kaggle")  # 'kaggle' | 'all'
    auto_train = bool(payload.get("run_live", False))
    algorithm = payload.get("algorithm", "logistic_regression")

    all_ds = list_all_datasets()
    pool = [d for d in all_ds if d.get("is_kaggle")] if scope == "kaggle" else all_ds
    if not pool:
        pool = all_ds
    if len(pool) > 1:
        filtered = [d for d in pool if d["id"] != STATE["active_dataset_id"]]
        if filtered:
            pool = filtered

    chosen = random.choice(pool)
    await switch_dataset({"dataset_id": chosen["id"]})

    trained_result = None
    if auto_train:
        trained_result = await live_train_active_dataset({"algorithm": algorithm, "mode": "early_warning"})

    return {
        "status": "success",
        "chosen_dataset": chosen,
        "active_dataset_id": STATE["active_dataset_id"],
        "active_dataset_name": STATE["active_dataset_name"],
        "dataset_version": STATE.get("dataset_version"),
        "target_col": STATE["target_col"],
        "total_rows": len(get_current_df()),
        "auto_trained": auto_train,
        "live_result": trained_result,
    }


@app.get("/api/models/saved")
async def get_saved_models_api():
    return {
        "trained_models_dir": str(config.TRAINED_MODELS_DIR),
        "saved_models": list_saved_models(),
    }


@app.post("/api/models/load")
async def load_saved_model_api(payload: Dict[str, Any]):
    ds_id = payload.get("dataset_id") or STATE["active_dataset_id"]
    if ds_id != STATE["active_dataset_id"]:
        await switch_dataset({"dataset_id": ds_id})
    saved = load_saved_model(ds_id)
    if not saved:
        return JSONResponse(status_code=404, content={"status": "error", "message": f"No trained model saved for '{ds_id}'."})

    STATE["active_single_clf"] = saved.get("clf_bundle")
    STATE["active_mlr_bundle"] = saved.get("reg_bundle")
    work_df, valid_features, reg_target, clf_target, _ = _get_modeling_context(saved["summary"].get("mode", "early_warning"))
    fresh_samples = _evaluate_sample_predictions(
        work_df=work_df,
        valid_features=valid_features,
        reg_target=reg_target,
        clf_target=clf_target,
        clf_bundle=saved["clf_bundle"],
        reg_bundle=saved.get("reg_bundle"),
        sample_n=8,
    )
    out_summary = {**saved["summary"], "sample_predictions": fresh_samples}
    return {
        "status": "success",
        "active_dataset_id": STATE["active_dataset_id"],
        "dataset_version": STATE.get("dataset_version"),
        "loaded_from_disk": True,
        "summary": out_summary,
    }


@app.delete("/api/models/saved/{dataset_id}")
async def delete_saved_model_api(dataset_id: str):
    ok = delete_saved_model(dataset_id)
    if dataset_id == STATE["active_dataset_id"]:
        _reset_model_caches()
    return {"status": "success" if ok else "not_found", "dataset_id": dataset_id}


@app.post("/api/dataset/upload")
async def upload_dataset_multi(
    file: UploadFile = File(...),
    dataset_name: Optional[str] = Form(None),
    sheet_name: Optional[str] = Form(None),
):
    """Ingests ANY validated .csv, .txt, .xlsx, .xls, or .docx dataset, registers it persistently, and activates it."""
    contents = await file.read()
    if len(contents) > dataset_manager.MAX_UPLOAD_BYTES:
        return JSONResponse(status_code=413, content={"status": "error", "message": "Uploaded file exceeds 10 MB limit."})
    try:
        df, extra_meta = parse_uploaded_file(file.filename or "dataset.csv", contents, sheet_name=sheet_name)
        validate_student_performance_dataset(df, extra_meta.get("safe_filename") or file.filename or "")
    except Exception as e:
        return JSONResponse(status_code=400, content={"status": "error", "message": str(e)})

    safe_fname = extra_meta.get("safe_filename") or dataset_manager.sanitize_filename(file.filename)
    raw_ds_name = (dataset_name or "").strip() or Path(safe_fname).stem
    chosen_name = re.sub(r"[<>\"'`\r\n]", "", raw_ds_name)[:64].strip() or "Custom_Dataset"
    entry = register_uploaded_dataset(
        name=chosen_name,
        filename=safe_fname,
        df=df,
        file_type=extra_meta.get("file_type", "csv"),
    )

    # Activate immediately
    STATE["active_dataset_id"] = entry["id"]
    STATE["active_dataset_name"] = entry["name"]
    STATE["filename"] = file.filename or "dataset.csv"
    STATE["file_type"] = extra_meta.get("file_type", "csv")
    STATE["dataset_version"] = f"custom:{uuid.uuid4().hex[:8]}"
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
        "dataset_version": STATE["dataset_version"],
        "workspace_snapshot": _build_workspace_snapshot(),
        "extra_meta": extra_meta,
        "metadata": clean_meta,
        "sample_records": df.head(10).fillna("").to_dict(orient="records"),
    }


@app.delete("/api/dataset/{dataset_id}")
async def remove_uploaded_dataset(dataset_id: str):
    if dataset_id in ["Mathematics", "Portuguese"] or dataset_id.startswith("kaggle_"):
        return JSONResponse(status_code=400, content={"status": "error", "message": "Built-in and Kaggle preset datasets cannot be deleted."})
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
    STATE["dataset_version"] = f"custom:{uuid.uuid4().hex[:8]}"
    _reset_model_caches()

    if not STATE["is_builtin"]:
        update_registered_dataset(STATE["active_dataset_id"], {
            "target_col": target_col,
            "target_type": target_type,
            "cutoff": cutoff,
            "positive_label": STATE["positive_label"],
            "excluded_cols": excluded_cols,
        })

    st = await get_state()
    st["workspace_snapshot"] = _build_workspace_snapshot()
    return st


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
        pos_mask = work_df[clf_target] == 1
        neg_mask = work_df[clf_target] == 0
        pos = int(pos_mask.sum())
        neg = int(neg_mask.sum())
        tot = max(1, len(work_df))
        if pd.api.types.is_numeric_dtype(work_df[reg_target]) and reg_supported:
            mean_val = round(float(work_df[reg_target].mean()), 2)
            cut = float(STATE["cutoff"])
            upper = float(work_df[reg_target].quantile(0.70))
            if upper <= cut:
                upper = cut + max(1.0, float(work_df[reg_target].std()) * 0.5)
            strong = int((work_df[reg_target] >= upper).sum())
            borderline = max(0, pos - strong)
            strong_thresh = round(upper, 1)
        else:
            mean_val = round(pos / tot * 100, 1)
            strong = pos
            borderline = 0
            strong_thresh = None
        active_stats = {
            "total": len(work_df),
            "low_risk": strong,
            "moderate_risk": borderline,
            "high_risk": neg,
            "strong_threshold": strong_thresh,
            "mean_g3": mean_val,
            "pass_rate": round((pos / tot) * 100, 1),
            "fail_rate": round((neg / tot) * 100, 1),
        }

    # Build Horizontal Bars (Cohort comparisons if UCI, or Categorical Group Breakdown for Kaggle/custom!)
    cat_cols = [
        c for c in valid_features
        if not pd.api.types.is_numeric_dtype(work_df[c]) and 2 <= work_df[c].nunique(dropna=True) <= 6
    ]
    num_cols = [
        c for c in valid_features
        if pd.api.types.is_numeric_dtype(work_df[c]) and work_df[c].nunique(dropna=True) > 1
    ]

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
        palette = ["#8273F6", "#5267F2", "#F5A479", "#49C98E", "#38BDF8"]
        cohort_bars = []
        upper_cut = active_stats.get("strong_threshold")

        def build_sub_stats(sub_frame: pd.DataFrame):
            pos = int((sub_frame[clf_target] == 1).sum())
            neg = int((sub_frame[clf_target] == 0).sum())
            if upper_cut is not None and pd.api.types.is_numeric_dtype(sub_frame[reg_target]):
                strong_n = int((sub_frame[reg_target] >= float(upper_cut)).sum())
                mod_n = max(0, pos - strong_n)
            else:
                strong_n = pos
                mod_n = 0
            return {
                "total": len(sub_frame),
                "low_risk": strong_n,
                "moderate_risk": mod_n,
                "high_risk": neg,
                "mean_g3": round(float(sub_frame[reg_target].mean()), 2) if pd.api.types.is_numeric_dtype(sub_frame[reg_target]) else round(pos / max(1, len(sub_frame)) * 100, 1),
                "pass_rate": round(pos / max(1, len(sub_frame)) * 100, 1),
                "fail_rate": round(neg / max(1, len(sub_frame)) * 100, 1),
            }

        preferred_cat = next((c for c in ["Motivation_Level", "Parental_Involvement", "Access_to_Resources", "test preparation course"] if c in cat_cols), cat_cols[0] if cat_cols else None)
        if preferred_cat:
            top_vals = work_df[preferred_cat].value_counts().head(4).index.tolist()
            for idx, val in enumerate(top_vals):
                sub = work_df[work_df[preferred_cat] == val]
                cohort_bars.append({
                    "label": f"{preferred_cat.replace('_', ' ')}: {val}",
                    "color": palette[idx % len(palette)],
                    **build_sub_stats(sub),
                })
        else:
            cohort_bars.append({"label": STATE["active_dataset_name"], "color": "#8273F6", **active_stats})

        # Second subgroup comparison factor for bottom bar widget
        second_cat = next((c for c in cat_cols if c != preferred_cat), None)
        eff_bars = []
        if second_cat:
            for idx, val in enumerate(work_df[second_cat].value_counts().head(4).index.tolist()):
                sub = work_df[work_df[second_cat] == val]
                st = build_sub_stats(sub)
                eff_bars.append({
                    "label": f"{second_cat.replace('_', ' ')}: {val}",
                    "total": st["total"],
                    "pass_strong": st["low_risk"],
                    "borderline": st["moderate_risk"],
                    "at_risk": st["high_risk"],
                })
        else:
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

        # Generic 3-Group Vertical Stacked Columns prioritizing key tracking metrics
        preferred_nums = [c for c in ["Hours_Studied", "Attendance", "Previous_Scores", "Cumulative_GPA", "math score", "reading score", "writing score"] if c in num_cols]
        cols_to_split = (preferred_nums + [c for c in num_cols if c not in preferred_nums])[:3]
        period_cols = []
        for nc in cols_to_split:
            try:
                q_series = pd.qcut(work_df[nc].rank(method="first"), q=3, labels=["Low", "Med", "High"])
                cols_grp = []
                for lvl in ["Low", "Med", "High"]:
                    sub = work_df[q_series == lvl]
                    st = build_sub_stats(sub)
                    cols_grp.append({
                        "group": lvl,
                        "total": st["total"],
                        "low_risk": st["low_risk"],
                        "moderate_risk": st["moderate_risk"],
                        "high_risk": st["high_risk"],
                    })
                period_cols.append({"stage": nc.replace("_", " "), "columns": cols_grp})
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
        pref_radar = [
            c for c in [
                "Hours_Studied", "Attendance", "Previous_Scores", "Cumulative_GPA",
                "Class_Participation_Score", "Tutoring_Sessions", "Sleep_Hours", "Physical_Activity"
            ] if c in num_cols
        ]
        ordered_nums = pref_radar + [c for c in num_cols if c not in pref_radar]
        radar_cols_5 = ([target_col] if pd.api.types.is_numeric_dtype(work_df[target_col]) else []) + ordered_nums
        radar_cols_5 = list(dict.fromkeys(radar_cols_5))[:5]
        benchmark_5axis = {c: safe_norm_col(work_df, c) for c in radar_cols_5}
        radar_cols_8 = list(dict.fromkeys(ordered_nums + [target_col]))[:8]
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
        STATE["dataset_version"] = f"custom:{uuid.uuid4().hex[:8]}"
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
        "dataset_version": STATE.get("dataset_version"),
        "workspace_snapshot": _build_workspace_snapshot() if save_as_active else None,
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
        ds_id = STATE["active_dataset_id"]
        STATE["dataset_version"] = f"preset:{ds_id}" if (ds_id in ("Mathematics", "Portuguese") or ds_id.startswith("kaggle_")) else f"custom:{uuid.uuid4().hex[:8]}"
        _reset_model_caches()
    return {
        "status": "success",
        "rows": len(get_current_df()),
        "dataset_version": STATE.get("dataset_version"),
        "workspace_snapshot": _build_workspace_snapshot(),
    }


# =====================================================================
# API: EXPLORATORY DATA ANALYSIS (EDA)
# =====================================================================
@app.get("/api/eda/overview")
async def get_eda_overview(x_col: Optional[str] = None, cat_col: Optional[str] = None):
    df = get_current_df()
    work_df, valid_features, reg_target, clf_target, reg_supported = _get_modeling_context("academic_stage")
    target_col = STATE["target_col"] if STATE["target_col"] in work_df.columns else reg_target

    num_cols = [c for c in df.select_dtypes(include=["number"]).columns if c not in {"passed", "_ml_target_binary", "_ml_target_reg"} and df[c].nunique(dropna=True) > 1]
    feature_num_cols = [c for c in valid_features if c in num_cols]
    stats_cols = list(dict.fromkeys(([target_col] if target_col in num_cols else []) + feature_num_cols))
    stats_df = compute_statistical_summary(df, stats_cols).fillna(0)
    corr_cols = list(dict.fromkeys(feature_num_cols + ([reg_target] if reg_target in work_df.columns else [])))
    corr_df = compute_correlations_with_target(work_df[corr_cols], reg_target).fillna(0)

    # Target Histogram (discrete ints if UCI G3, binned if general numeric, or value counts if categorical)
    grade_hist = []
    if STATE["is_builtin"] and target_col == "G3":
        grade_counts = df["G3"].value_counts().reindex(range(0, 21), fill_value=0).to_dict()
        grade_hist = [{"label": str(g), "grade": int(g), "count": int(c), "status": "Pass" if g >= 10 else "Fail"} for g, c in grade_counts.items()]
    elif pd.api.types.is_numeric_dtype(work_df[target_col]):
        s = work_df[target_col].dropna()
        counts, edges = np.histogram(s, bins=min(14, max(4, int(s.nunique()))))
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

    heatmap_cols = stats_cols[:10]
    corr_mat = df[heatmap_cols].corr().fillna(0).round(2).to_dict() if len(heatmap_cols) >= 2 else {}

    # Scatter plot with OLS regression trendline for interactive EDA
    avail_x = [c for c in valid_features if c in num_cols and c != target_col]
    if not avail_x:
        avail_x = [c for c in num_cols if c != target_col]
    chosen_x = x_col if x_col in avail_x else None
    if chosen_x is None and not corr_df.empty:
        top_corr_feat = corr_df.iloc[0]["Feature"]
        if top_corr_feat in avail_x:
            chosen_x = top_corr_feat
    if chosen_x is None and avail_x:
        chosen_x = avail_x[0]

    scatter_plot = {"x_col": chosen_x, "y_col": target_col, "available_x": avail_x, "points": [], "r": 0.0, "slope": 0.0, "intercept": 0.0}
    if chosen_x and pd.api.types.is_numeric_dtype(work_df[reg_target]):
        pair = work_df[[chosen_x, reg_target]].apply(pd.to_numeric, errors="coerce").dropna()
        if len(pair) > 2:
            if len(pair) > 350:
                sample_pair = pair.sample(n=350, random_state=42)
            else:
                sample_pair = pair
            scatter_plot["points"] = [{"x": round(float(r_x), 2), "y": round(float(r_y), 2)} for r_x, r_y in zip(sample_pair[chosen_x], sample_pair[reg_target])]
            if pair[chosen_x].nunique() > 1:
                slope, intercept = np.polyfit(pair[chosen_x], pair[reg_target], 1)
                r_val = float(pair[chosen_x].corr(pair[reg_target]))
                scatter_plot["slope"] = round(float(slope), 4)
                scatter_plot["intercept"] = round(float(intercept), 4)
                scatter_plot["r"] = round(0.0 if np.isnan(r_val) else r_val, 3)

    # Categorical group performance breakdown
    avail_cats = [c for c in valid_features if not pd.api.types.is_numeric_dtype(work_df[c]) and 2 <= work_df[c].nunique(dropna=True) <= 10]
    chosen_cat = cat_col if cat_col in avail_cats else (avail_cats[0] if avail_cats else None)
    cat_breakdown = {"cat_col": chosen_cat, "available_cats": avail_cats, "groups": []}
    if chosen_cat:
        for val, grp in work_df.groupby(chosen_cat, observed=True):
            cnt = len(grp)
            pass_rate = round(float((grp[clf_target] == 1).mean() * 100), 1)
            mean_val = round(float(grp[reg_target].mean()), 2) if pd.api.types.is_numeric_dtype(grp[reg_target]) else pass_rate
            cat_breakdown["groups"].append({
                "label": str(val),
                "count": int(cnt),
                "mean_target": mean_val,
                "pass_rate": pass_rate,
            })

    return {
        "active_dataset": STATE["active_dataset_name"],
        "target_col": target_col,
        "stats_summary": stats_df.to_dict(orient="records"),
        "target_correlations": corr_df.to_dict(orient="records"),
        "grade_hist": grade_hist,
        "heatmap_cols": heatmap_cols,
        "corr_matrix": corr_mat,
        "scatter_plot": scatter_plot,
        "categorical_breakdown": cat_breakdown,
    }


# =====================================================================
# API: VISUAL CHART IMAGE GENERATOR (PNG & JPEG DOWNLOAD)
# =====================================================================
@app.post("/api/charts/generate")
async def generate_chart_image_api(payload: Dict[str, Any] = None):
    payload = payload or {}
    df = get_current_df()
    work_df, valid_features, reg_target, _, _ = _get_modeling_context("academic_stage")
    target_col = STATE["target_col"] if STATE["target_col"] in work_df.columns else reg_target

    img_res = generate_chart_image(
        df=work_df,
        dataset_name=STATE["active_dataset_name"],
        target_col=target_col,
        cutoff=float(STATE["cutoff"]),
        valid_features=valid_features,
        chart_type=payload.get("chart_type", "tracking_summary"),
        img_format=payload.get("format", "png"),
        x_col=payload.get("x_col"),
        cat_col=payload.get("cat_col"),
        custom_title=payload.get("custom_title"),
        record_index=int(payload.get("record_index", 0) or 0),
        dpi=int(payload.get("dpi", 125) or 125),
    )

    b64_str = base64.b64encode(img_res["bytes"]).decode("utf-8")
    num_opts = [c for c in valid_features if pd.api.types.is_numeric_dtype(work_df[c]) and work_df[c].nunique(dropna=True) > 1]
    cat_opts = [c for c in valid_features if not pd.api.types.is_numeric_dtype(work_df[c]) and 1 < work_df[c].nunique(dropna=True) <= 12]

    return {
        "status": "success",
        "chart_type": payload.get("chart_type", "tracking_summary"),
        "format": img_res["format"],
        "mime_type": img_res["mime_type"],
        "filename": img_res["filename"],
        "image_base64": f"data:{img_res['mime_type']};base64,{b64_str}",
        "x_col": img_res["x_col"],
        "cat_col": img_res["cat_col"],
        "available_x": num_opts,
        "available_cats": cat_opts,
    }


@app.get("/api/charts/download")
async def download_chart_image_api(
    chart_type: str = "tracking_summary",
    format: str = "png",
    x_col: Optional[str] = None,
    cat_col: Optional[str] = None,
    custom_title: Optional[str] = None,
    record_index: int = 0,
):
    df = get_current_df()
    work_df, valid_features, reg_target, _, _ = _get_modeling_context("academic_stage")
    target_col = STATE["target_col"] if STATE["target_col"] in work_df.columns else reg_target

    img_res = generate_chart_image(
        df=work_df,
        dataset_name=STATE["active_dataset_name"],
        target_col=target_col,
        cutoff=float(STATE["cutoff"]),
        valid_features=valid_features,
        chart_type=chart_type,
        img_format=format,
        x_col=x_col,
        cat_col=cat_col,
        custom_title=custom_title,
        record_index=record_index,
    )
    return StreamingResponse(
        io.BytesIO(img_res["bytes"]),
        media_type=img_res["mime_type"],
        headers={"Content-Disposition": f"attachment; filename={img_res['filename']}"},
    )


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
    reg_res = None
    reg_metrics = None
    if reg_supported and pd.api.types.is_numeric_dtype(work_df[reg_target]):
        reg_res = train_multiple_linear_regression(work_df, valid_features, target=reg_target, test_size=0.20)
        STATE["active_mlr_bundle"] = reg_res
        reg_metrics = reg_res["metrics"]

    # 3. 5-Fold Stratified CV Random Forest
    cv_summary = run_stratified_kfold_cv("random_forest", work_df, valid_features, target=clf_target, n_splits=5)
    rf_bundle = train_ensemble_random_forest(work_df, valid_features, target=clf_target)
    STATE["rf_bundle"] = rf_bundle

    sample_preds = _evaluate_sample_predictions(
        work_df=work_df,
        valid_features=valid_features,
        reg_target=reg_target,
        clf_target=clf_target,
        clf_bundle=all_clf["logistic_regression"],
        reg_bundle=reg_res,
        sample_n=8,
    )

    saved_meta = save_live_trained_model(
        ds_id=STATE["active_dataset_id"],
        dataset_name=STATE["active_dataset_name"],
        target_col=STATE["target_col"],
        cutoff=float(STATE["cutoff"]),
        clf_bundle=all_clf["logistic_regression"],
        reg_bundle=reg_res,
        summary_payload={
            "algorithm": "Logistic Regression + Ensemble",
            "mode": mode,
            "rows_trained": int(len(work_df)),
            "features_used": int(len(valid_features)),
            "feature_names": valid_features,
            "classification_metrics": all_clf["logistic_regression"]["metrics"],
            "regression_metrics": reg_metrics,
            "cv_summary": cv_summary,
            "sample_predictions": sample_preds,
        },
    )

    return {
        "status": "success",
        "dataset_name": STATE["active_dataset_name"],
        "target_col": STATE["target_col"],
        "features_used": len(valid_features),
        "saved_folder": saved_meta["folder"],
        "classification_metrics": all_clf["logistic_regression"]["metrics"],
        "leaderboard": leaderboard,
        "regression_metrics": reg_metrics,
        "cv_summary": cv_summary,
        "sample_predictions": sample_preds,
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

    precomputed = {algo: res} if class_weight == "none" else None
    all_res = train_all_classifiers(work_df, valid_features, target=clf_target, test_size=test_size, precomputed=precomputed)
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
    work_df, valid_features, reg_target, _, _ = _get_modeling_context("academic_stage")
    n_clusters = int(payload.get("n_clusters", 3))
    method = payload.get("method", "kmeans")

    cluster_feats = [
        f for f in valid_features
        if f in df.columns and pd.api.types.is_numeric_dtype(df[f]) and df[f].nunique(dropna=True) > 1
    ]
    if STATE["is_builtin"] and "G3" in df.columns:
        cluster_feats = None
    elif pd.api.types.is_numeric_dtype(work_df[reg_target]) and STATE["target_col"] in df.columns:
        cluster_feats = (cluster_feats + [STATE["target_col"]])[:12]

    X_scaled, _, resolved_feats = prepare_clustering_data(df, features=cluster_feats)
    k_diag = compute_optimal_k_metrics(X_scaled, max_k=min(8, max(3, len(X_scaled) - 1)))

    if method == "kmeans":
        c_df, _, prof_df = run_kmeans_clustering(df, n_clusters=n_clusters, features=resolved_feats)
        STATE["kmeans_profiles"] = prof_df
    else:
        c_df, _, prof_df = run_hierarchical_clustering(df, n_clusters=n_clusters, features=resolved_feats)

    dendro_bytes = generate_dendrogram_figure(df, sample_size=40, features=resolved_feats)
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
async def run_student_prediction(payload: Dict[str, Any], request: Request):
    user = getattr(request.state, "user", None) or {}
    df = get_current_df()
    student_id = payload.get("student_id", "REC-001")
    mode = payload.get("mode", "early_warning")
    student_data = payload.get("features", {})

    work_df, feats, reg_target, clf_target, reg_supported = _get_modeling_context(mode)

    cached = _get_cached_bundles(mode)
    clf = cached.get("clf") if cached else STATE["active_single_clf"]
    reg = cached.get("reg") if cached else STATE["active_mlr_bundle"]

    cache_dirty = False
    if clf is None or clf.get("features") != feats:
        clf = train_single_classifier("logistic_regression", work_df, feats, target=clf_target)
        STATE["active_single_clf"] = clf
        cache_dirty = True
    if reg_supported and (reg is None or reg.get("features") != feats):
        reg = train_multiple_linear_regression(work_df, feats, target=reg_target)
        STATE["active_mlr_bundle"] = reg
        cache_dirty = True
    elif not reg_supported:
        reg = None
    if cache_dirty or not cached:
        _set_cached_bundles(mode, clf, reg)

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
                mode_s = df[col].dropna().mode()
                fallback_cat = str(mode_s.iloc[0]) if not mode_s.empty else ""
                sanitized[col] = str(raw_v) if raw_v not in [None, ""] else fallback_cat

    try:
        pred = predict_student_risk(
            student_data=sanitized,
            classification_bundle=clf,
            regression_bundle=reg,
            mode=mode,
        )
    except KeyError as exc:
        return JSONResponse(status_code=400, content={"status": "error", "message": f"Missing required feature input: {exc}"})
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
        owner_user_id=str(user.get("user_id") or ""),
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
async def list_history(request: Request, search: Optional[str] = None, risk: Optional[str] = None):
    user = getattr(request.state, "user", None) or {}
    history_df = get_all_predictions(
        search_query=search,
        risk_filter=risk,
        owner_user_id=str(user.get("user_id") or ""),
        is_admin=auth_service.is_admin_user(user),
    )
    return {"history": history_df.to_dict(orient="records")}


@app.delete("/api/history/delete/{record_id}")
async def delete_history_record(record_id: int, request: Request):
    user = getattr(request.state, "user", None) or {}
    success = delete_prediction(
        record_id,
        owner_user_id=str(user.get("user_id") or ""),
        is_admin=auth_service.is_admin_user(user),
    )
    return {"status": "success" if success else "not_found", "deleted_id": record_id}


@app.post("/api/history/clear")
async def clear_history_api(request: Request):
    user = getattr(request.state, "user", None) or {}
    is_admin = auth_service.is_admin_user(user)
    count = clear_all_predictions(
        owner_user_id=str(user.get("user_id") or ""),
        is_admin=is_admin,
    )
    try:
        telemetry_service.record_event(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="tab_view",
            page_or_tab="history",
            action_detail=f"Cleared {count} prediction record(s) (admin={is_admin})",
            user=user,
        )
    except Exception:
        pass
    return {"status": "success", "purged_count": count}


# =====================================================================
# API: REPORT EXPORTS (PDF, EXCEL, CSV)
# =====================================================================
@app.get("/api/export/pdf")
async def export_pdf(request: Request):
    user = getattr(request.state, "user", None) or {}
    df = get_current_df()
    meta = get_dataset_metadata(df)
    clf = STATE.get("active_single_clf")
    reg = STATE.get("active_mlr_bundle")
    prof = STATE.get("kmeans_profiles")
    history_df = get_all_predictions(
        owner_user_id=str(user.get("user_id") or ""),
        is_admin=auth_service.is_admin_user(user),
    )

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
        headers={"Content-Disposition": f"attachment; filename=report_{_safe_dl_name(STATE['active_dataset_id'])}.pdf"},
    )


@app.get("/api/export/excel")
async def export_excel(request: Request):
    user = getattr(request.state, "user", None) or {}
    df = get_current_df()
    meta = get_dataset_metadata(df)
    history_df = get_all_predictions(
        owner_user_id=str(user.get("user_id") or ""),
        is_admin=auth_service.is_admin_user(user),
    )

    excel_bytes = export_complete_excel_workbook(
        dataset_name=STATE["active_dataset_name"],
        metadata_df=meta["column_details_df"],
        predictions_df=history_df,
    )

    return StreamingResponse(
        io.BytesIO(excel_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=analytics_{_safe_dl_name(STATE['active_dataset_id'])}.xlsx"},
    )


@app.get("/api/export/cleaned_csv")
async def export_cleaned_csv():
    df = get_current_df()
    export_cols = [c for c in df.columns if c not in {"passed", "_ml_target_binary", "_ml_target_reg"}]
    csv_bytes = df_to_csv_bytes(df[export_cols])
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename=cleaned_{_safe_dl_name(STATE['active_dataset_id'])}.csv"},
    )


@app.get("/api/export/history_csv")
async def export_history_csv(request: Request):
    user = getattr(request.state, "user", None) or {}
    df = get_all_predictions(
        owner_user_id=str(user.get("user_id") or ""),
        is_admin=auth_service.is_admin_user(user),
    )
    csv_bytes = df_to_csv_bytes(df)
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=prediction_history.csv"},
    )


if __name__ == "__main__":
    print("Starting Multi-Dataset Analytics Server (FastAPI)...")
    uvicorn.run("app:app", host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8501")), reload=False)
