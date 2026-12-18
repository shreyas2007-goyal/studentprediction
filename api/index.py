"""
Unified Vercel Serverless ASGI Entrypoint for Frontend API (/api/*).
Routes auth, telemetry, predictions, workspace sync, and ML/chart endpoints
in-process through FastAPI without requiring a sidecar Express server.
"""
import asyncio
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import config  # noqa: E402
from fastapi import FastAPI, Request  # noqa: E402
from fastapi.responses import JSONResponse, Response  # noqa: E402
from app import app as ml_app  # noqa: E402
from modules import auth_service  # noqa: E402
from modules.database_manager import get_all_predictions, delete_prediction  # noqa: E402

app = FastAPI(title="Student Performance Vercel API")


async def _call_ml_app(
    method: str,
    target_path: str,
    headers_in: Dict[str, str],
    query_string: bytes = b"",
    body: bytes = b"",
) -> Tuple[int, Dict[str, str], bytes]:
    """Dispatches a request directly into the core FastAPI ML ASGI app in-process."""
    raw_headers = []
    for k, v in headers_in.items():
        kl = k.lower()
        if kl in {"content-type", "x-workspace-id", "x-dataset-id", "x-dataset-version", "authorization"}:
            raw_headers.append((kl.encode("latin-1"), str(v).encode("latin-1")))

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "https",
        "path": target_path,
        "raw_path": target_path.encode("latin-1"),
        "query_string": query_string,
        "headers": raw_headers,
        "server": ("vercel", 443),
    }

    sent_body = False
    disconnect_event = asyncio.Event()

    async def receive():
        nonlocal sent_body
        if not sent_body:
            sent_body = True
            return {"type": "http.request", "body": body, "more_body": False}
        await disconnect_event.wait()
        return {"type": "http.disconnect"}

    status_code = 500
    resp_headers: Dict[str, str] = {}
    chunks = []

    async def send(message: Dict[str, Any]):
        nonlocal status_code, resp_headers
        if message["type"] == "http.response.start":
            status_code = int(message["status"])
            for hk, hv in message.get("headers", []):
                resp_headers[hk.decode("latin-1").lower()] = hv.decode("latin-1")
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))
            if not message.get("more_body", False):
                disconnect_event.set()

    try:
        await ml_app(scope, receive, send)
    finally:
        disconnect_event.set()
    return status_code, resp_headers, b"".join(chunks)


@app.middleware("http")
async def security_and_auth_middleware(request: Request, call_next):
    path = request.url.path
    public_exact = {
        "/api/health",
        "/api/auth/providers",
        "/api/auth/login",
        "/api/auth/register",
        "/api/auth/google",
        "/api/auth/google/send-otp",
        "/api/auth/google/verify-otp",
        "/api/auth/email/send-otp",
        "/api/auth/email/verify-otp",
        "/api/auth/phone/send-otp",
        "/api/auth/phone/verify-otp",
        "/api/auth/google/sandbox",
        "/api/auth/me",
    }
    if path == "/api/auth/google/config" and request.method == "GET":
        is_public = True
    elif path in public_exact:
        is_public = True
    elif not path.startswith("/api/"):
        is_public = True
    else:
        is_public = False

    if not is_public:
        auth_h = request.headers.get("authorization") or ""
        token = auth_h[7:].strip() if auth_h.lower().startswith("bearer ") else None
        decoded = auth_service.verify_token(token)
        if not decoded:
            return JSONResponse(
                status_code=401,
                content={"success": False, "error": "Authentication required. Please sign in."},
            )
        request.state.user = decoded

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if path.startswith("/api/auth/"):
        response.headers["Cache-Control"] = "no-store"
    return response


# =====================================================================
# HEALTH & WORKSPACE TELEMETRY
# =====================================================================
@app.get("/api/health")
async def health():
    return {
        "ok": True,
        "status": "healthy",
        "runtime": "vercel" if config.IS_SERVERLESS else "python-asgi",
    }


@app.get("/api/stats")
async def stats(request: Request):
    st_code, _, raw = await _call_ml_app("GET", "/api/state", dict(request.headers), request.url.query.encode("latin-1"))
    if st_code >= 400:
        try:
            err_body = json.loads(raw.decode("utf-8"))
        except Exception:
            err_body = {}
        return JSONResponse(status_code=st_code, content={"success": False, "code": err_body.get("code"), "error": err_body.get("message") or "Stats unavailable"})

    py_state = json.loads(raw.decode("utf-8"))
    hist_df = get_all_predictions()
    return {
        "success": True,
        "data": {
            "totalStudents": py_state.get("total_students", 0),
            "mathCount": 395,
            "porCount": 649,
            "highRiskCount": py_state.get("fail_count", 0),
            "modRiskCount": 0,
            "lowRiskCount": py_state.get("pass_count", 0),
            "totalPredictions": int(len(hist_df)),
            "activeCohort": py_state.get("active_dataset_name", "Mathematics"),
            "pythonState": py_state,
            "dbStatus": {"isConnected": True, "mode": "Stateless Workspace Engine"},
            "pythonStatus": "Online (Scikit-Learn)",
        },
    }


# =====================================================================
# AUTHENTICATION (/api/auth/*)
# =====================================================================
@app.get("/api/auth/google/config")
async def google_cfg_get():
    cid = auth_service.get_google_client_id()
    return {"success": True, "configured": bool(cid), "clientId": cid}


@app.get("/api/auth/providers")
async def auth_providers_status():
    return {"success": True, **auth_service.get_auth_providers_status()}


@app.post("/api/auth/google/config")
async def google_cfg_post(request: Request):
    auth_h = request.headers.get("authorization") or ""
    token = auth_h[7:].strip() if auth_h.lower().startswith("bearer ") else None
    decoded = auth_service.verify_token(token)
    if not decoded:
        return JSONResponse(status_code=401, content={"success": False, "error": "Admin authentication required."})
    if decoded.get("role") != "admin":
        return JSONResponse(status_code=403, content={"success": False, "error": "Admin privileges required to modify OAuth configuration."})

    body = await request.json()
    raw = str(body.get("clientId") or "").strip()
    if raw and ".apps.googleusercontent.com" not in raw:
        return JSONResponse(status_code=400, content={"success": False, "error": "Client ID must end with .apps.googleusercontent.com"})
    saved = auth_service.set_google_client_id(raw)
    return {"success": True, "configured": bool(saved), "clientId": saved}


@app.post("/api/auth/login")
async def auth_login(request: Request):
    body = await request.json()
    ident = str(body.get("identifier") or "").strip()
    pwd = str(body.get("password") or "")
    if not ident or not pwd or not pwd.strip():
        return JSONResponse(status_code=400, content={"success": False, "error": "User ID / Email and password are required."})
    res = auth_service.authenticate_local(ident, pwd)
    if not res:
        return JSONResponse(status_code=401, content={"success": False, "error": "Invalid credentials."})
    return res


@app.post("/api/auth/register")
async def auth_register(request: Request):
    body = await request.json()
    uid = str(body.get("user_id") or "").strip()
    email = str(body.get("email") or "").strip()
    name = str(body.get("name") or "").strip()
    pwd = str(body.get("password") or "")
    dept = str(body.get("department") or "Analytics")
    if not uid or not email or not name or not pwd:
        return JSONResponse(status_code=400, content={"success": False, "error": "All registration fields are required."})
    try:
        res = auth_service.register_local(uid, email, name, pwd, dept)
        return JSONResponse(status_code=201, content=res)
    except ValueError as e:
        status = 409 if "already" in str(e).lower() else 400
        return JSONResponse(status_code=status, content={"success": False, "error": str(e)})


def _get_client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for") or ""
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@app.post("/api/auth/google")
async def auth_google(request: Request):
    body = await request.json()
    try:
        return auth_service.request_google_otp(
            id_token=body.get("id_token"),
            access_token=body.get("access_token"),
            client_ip=_get_client_ip(request),
        )
    except auth_service.MailDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "code": "OTP_MAIL_UNCONFIGURED", "error": str(e)})
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except (PermissionError, ValueError) as e:
        return JSONResponse(status_code=401, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "Google verification service failed."})


@app.post("/api/auth/google/send-otp")
async def auth_google_send_otp(request: Request):
    body = await request.json()
    try:
        return auth_service.request_google_otp(
            email=body.get("email"),
            name=body.get("name"),
            id_token=body.get("id_token"),
            access_token=body.get("access_token"),
            client_ip=_get_client_ip(request),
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
        return JSONResponse(status_code=500, content={"success": False, "error": "Failed to deliver OTP verification email."})


@app.post("/api/auth/google/verify-otp")
async def auth_google_verify_otp(request: Request):
    body = await request.json()
    try:
        return auth_service.verify_google_otp(
            challenge_token=str(body.get("challenge_token") or ""),
            otp_code=str(body.get("otp") or ""),
        )
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except PermissionError as e:
        return JSONResponse(status_code=401, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "OTP verification failed."})


@app.post("/api/auth/email/send-otp")
async def auth_email_send_otp(request: Request):
    body = await request.json()
    try:
        return auth_service.request_google_otp(
            email=body.get("email"),
            name=body.get("name"),
            client_ip=_get_client_ip(request),
            require_gmail=False,
        )
    except auth_service.MailDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "code": "OTP_MAIL_UNCONFIGURED", "error": str(e)})
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "Failed to send verification OTP email."})


@app.post("/api/auth/email/verify-otp")
async def auth_email_verify_otp(request: Request):
    return await auth_google_verify_otp(request)


@app.post("/api/auth/phone/send-otp")
async def auth_phone_send_otp(request: Request):
    body = await request.json()
    try:
        return auth_service.request_phone_otp(
            phone=str(body.get("phone") or ""),
            name=body.get("name"),
            client_ip=_get_client_ip(request),
        )
    except auth_service.SmsDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "code": "SMS_UNCONFIGURED", "error": str(e)})
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "Failed to send SMS OTP."})


@app.post("/api/auth/phone/verify-otp")
async def auth_phone_verify_otp(request: Request):
    body = await request.json()
    try:
        return auth_service.verify_phone_otp(
            challenge_token=str(body.get("challenge_token") or ""),
            otp_code=str(body.get("otp") or ""),
        )
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except PermissionError as e:
        return JSONResponse(status_code=401, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "SMS OTP verification failed."})


@app.post("/api/auth/google/sandbox")
async def auth_google_sandbox_disabled():
    return JSONResponse(
        status_code=410,
        content={"success": False, "error": "Unverified Google sandbox login is disabled. Complete Gmail OTP verification."},
    )


@app.get("/api/auth/me")
async def auth_me(request: Request):
    auth_h = request.headers.get("authorization") or ""
    token = auth_h[7:] if auth_h.startswith("Bearer ") else None
    decoded = auth_service.verify_token(token)
    if not decoded:
        return JSONResponse(status_code=401, content={"success": False, "error": "Session expired or invalid."})
    return {
        "success": True,
        "user": {k: v for k, v in decoded.items() if k != "exp"},
    }


# =====================================================================
# PREDICTIONS (/api/predictions*)
# =====================================================================
@app.get("/api/predictions")
async def list_predictions(
    risk_tier: Optional[str] = None,
    search: Optional[str] = None,
    page: int = 1,
    limit: int = 50,
):
    risk_map = {
        "High Risk (At-Risk)": "High Risk",
        "Moderate Risk": "Moderate Risk",
        "Low Risk": "Low Risk",
    }
    df = get_all_predictions(search_query=search or None, risk_filter=risk_map.get(risk_tier, risk_tier))
    rows = []
    for _, r in df.iterrows():
        risk_lbl = str(r.get("risk_category", "Low Risk"))
        if risk_lbl == "High Risk":
            risk_lbl = "High Risk (At-Risk)"
        rows.append({
            "_id": int(r["id"]),
            "prediction_id": f"PRED-{int(r['id'])}",
            "student_id": r.get("student_ref_id", "REC"),
            "student_name": r.get("student_ref_id", "Record"),
            "mode": r.get("prediction_mode", "early_warning"),
            "cohort": "Active Dataset",
            "predicted_g3": r.get("predicted_grade", 0),
            "fail_probability": r.get("fail_probability", 0),
            "pass_probability": round(1.0 - float(r.get("fail_probability", 0)), 3),
            "classification": "Pass" if int(r.get("predicted_pass", 1)) == 1 else "Fail",
            "risk_tier": risk_lbl,
            "createdAt": r.get("timestamp") or datetime.now().isoformat(),
        })

    total = len(rows)
    p = max(1, page)
    lim = max(1, limit)
    paged = rows[(p - 1) * lim : p * lim]
    return {
        "success": True,
        "count": len(paged),
        "total": total,
        "page": p,
        "pages": max(1, (total + lim - 1) // lim),
        "data": paged,
    }


@app.post("/api/predictions")
async def create_prediction(request: Request):
    body = await request.json()
    mode = body.get("mode", "early_warning")
    student_id = body.get("student_id", "REC-001")
    student_name = body.get("student_name", "Custom Record")
    cohort = body.get("cohort", "Mathematics")
    inputs = body.get("inputs", {})

    infer_payload = json.dumps({"student_id": student_id, "mode": mode, "features": inputs}).encode("utf-8")
    st_code, _, raw = await _call_ml_app("POST", "/api/prediction/infer", dict(request.headers), b"", infer_payload)
    parsed = json.loads(raw.decode("utf-8"))
    if st_code >= 400:
        return JSONResponse(status_code=st_code, content={"success": False, "code": parsed.get("code"), "error": parsed.get("message") or parsed.get("errors") or "Inference failed"})

    raw_risk = parsed.get("risk_category", "Low Risk")
    risk_tier = "High Risk (At-Risk)" if "High" in raw_risk else ("Moderate Risk" if "Moderate" in raw_risk else "Low Risk")
    xai = [
        {
            "feature": c.get("feature"),
            "contribution": round(float(c.get("impact", 0)), 3),
            "direction": "positive" if float(c.get("impact", 0)) >= 0 else "negative",
            "description": c.get("direction", ""),
        }
        for c in (parsed.get("contributions") or [])[:8]
    ]

    return {
        "success": True,
        "data": {
            "_id": parsed.get("record_id"),
            "prediction_id": f"PRED-{parsed.get('record_id') or int(datetime.now().timestamp())}",
            "student_id": student_id,
            "student_name": student_name,
            "mode": mode,
            "cohort": cohort,
            "features": inputs,
            "predicted_g3": parsed.get("predicted_grade"),
            "target_col": parsed.get("target_col", "G3"),
            "pass_probability": parsed.get("pass_probability"),
            "fail_probability": parsed.get("fail_probability"),
            "classification": "Pass" if parsed.get("predicted_pass") else "Fail",
            "risk_tier": risk_tier,
            "model_used": parsed.get("model_used"),
            "recommended_actions": parsed.get("recommendations", []),
            "xai_explanations": xai,
            "createdAt": datetime.now().isoformat(),
        },
    }


@app.delete("/api/predictions/{record_id}")
async def remove_prediction(record_id: str):
    clean_id = str(record_id).replace("PRED-", "")
    try:
        ok = delete_prediction(int(clean_id))
    except ValueError:
        ok = False
    if not ok:
        return JSONResponse(status_code=404, content={"success": False, "error": "Prediction not found"})
    return {"success": True, "data": {"id": clean_id}}


# =====================================================================
# UNIFIED /api/ml/* ROUTER WRAPPING FASTAPI ML BACKEND
# =====================================================================
_ML_PATH_MAP = {
    "state": "/api/state",
    "dashboard-summary": "/api/analytics/dashboard_summary",
    "datasets/list": "/api/dataset/list",
    "dataset/records": "/api/dataset/records",
    "cohort/switch": "/api/dataset/switch",
    "dataset/random": "/api/dataset/random",
    "dataset/configure": "/api/dataset/configure",
    "dataset/upload": "/api/dataset/upload",
    "workspace/sync": "/api/workspace/sync",
    "cleaning/run": "/api/cleaning/run",
    "cleaning/reset": "/api/cleaning/reset",
    "train-all": "/api/train-all",
    "models/live-train": "/api/models/live-train",
    "models/saved": "/api/models/saved",
    "models/load": "/api/models/load",
    "eda": "/api/eda/overview",
    "charts/generate": "/api/charts/generate",
    "charts/download": "/api/charts/download",
    "regression/simple": "/api/regression/simple",
    "regression/multiple": "/api/regression/multiple",
    "classification/train": "/api/classification/train",
    "fairness/audit": "/api/fairness/audit",
    "clustering/run": "/api/clustering/run",
    "ensemble/cv": "/api/ensemble/cv",
    "export/pdf": "/api/export/pdf",
    "export/excel": "/api/export/excel",
    "export/cleaned-csv": "/api/export/cleaned_csv",
    "export/history-csv": "/api/export/history_csv",
}

_BINARY_ROUTES = {"charts/download", "export/pdf", "export/excel", "export/cleaned-csv", "export/history-csv"}


@app.api_route("/api/ml/{subpath:path}", methods=["GET", "POST", "PUT", "DELETE"])
async def proxy_ml(subpath: str, request: Request):
    headers_dict = dict(request.headers)
    qs_bytes = request.url.query.encode("latin-1")
    body_bytes = await request.body()

    if subpath == "datasets" and request.method == "GET":
        (s1, _, b1), (s2, _, b2) = await asyncio.gather(
            _call_ml_app("GET", "/api/dataset/details", headers_dict, qs_bytes),
            _call_ml_app("GET", "/api/dataset/compare", headers_dict, qs_bytes),
        )
        if s1 >= 400:
            err = json.loads(b1.decode("utf-8"))
            return JSONResponse(status_code=s1, content={"success": False, "code": err.get("code"), "error": err.get("message") or "Dataset details error"})
        d1 = json.loads(b1.decode("utf-8"))
        d2 = json.loads(b2.decode("utf-8")) if s2 < 400 else {}
        return {"success": True, "data": {**d1, "comparison_table": d2.get("comparison_table", [])}}

    if subpath.startswith("dataset/") and subpath not in _ML_PATH_MAP and request.method == "DELETE":
        target = f"/api/{subpath}"
    elif subpath.startswith("models/saved/") and request.method == "DELETE":
        target = f"/api/{subpath}"
    else:
        target = _ML_PATH_MAP.get(subpath)

    if not target:
        return JSONResponse(status_code=404, content={"success": False, "error": f"Unknown ML route: /api/ml/{subpath}"})

    # Normalize cohort switch aliases matching Express ml.js
    if subpath == "cohort/switch" and body_bytes:
        try:
            parsed_b = json.loads(body_bytes.decode("utf-8"))
            ds_choice = parsed_b.get("dataset_id") or parsed_b.get("cohort") or parsed_b.get("dataset_name") or "Mathematics"
            body_bytes = json.dumps({"dataset_id": ds_choice, "dataset_name": ds_choice}).encode("utf-8")
        except Exception:
            pass

    st_code, resp_hdrs, raw = await _call_ml_app(request.method, target, headers_dict, qs_bytes, body_bytes)

    if st_code >= 400:
        try:
            err_json = json.loads(raw.decode("utf-8"))
        except Exception:
            err_json = {"message": raw.decode("utf-8", errors="replace")}
        return JSONResponse(
            status_code=st_code,
            content={
                "success": False,
                "code": err_json.get("code"),
                "error": err_json.get("message") or err_json.get("detail") or "ML service error",
                "details": err_json,
            },
        )

    if subpath in _BINARY_ROUTES:
        out_hdrs = {}
        if "content-disposition" in resp_hdrs:
            out_hdrs["Content-Disposition"] = resp_hdrs["content-disposition"]
        return Response(
            content=raw,
            status_code=st_code,
            media_type=resp_hdrs.get("content-type", "application/octet-stream"),
            headers=out_hdrs,
        )

    return {"success": True, "data": json.loads(raw.decode("utf-8"))}
