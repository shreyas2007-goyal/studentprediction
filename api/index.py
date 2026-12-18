"""
Unified Vercel Serverless ASGI Entrypoint for Frontend API (/api/*).
Routes auth, telemetry, predictions, workspace sync, and ML/chart endpoints
in-process through FastAPI without requiring a sidecar Express server.
"""
import asyncio
import hmac
import json
import os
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
from modules import auth_service, neon_db, telemetry_service  # noqa: E402

_LAZY_ML_APP = None


def _get_ml_app():
    global _LAZY_ML_APP
    if _LAZY_ML_APP is None:
        from app import app as imported_ml_app
        _LAZY_ML_APP = imported_ml_app
    return _LAZY_ML_APP

app = FastAPI(title="Student Performance Vercel API")


async def _call_ml_app(
    method: str,
    target_path: str,
    headers_in: Dict[str, str],
    query_string: bytes = b"",
    body: bytes = b"",
) -> Tuple[int, Dict[str, str], bytes]:
    """Dispatches a request directly into the core FastAPI ML ASGI app in-process (lazy-imported)."""
    ml_app = _get_ml_app()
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


_SESSION_COOKIE_NAME = "sp_session"


def _extract_token(request: Request) -> Optional[str]:
    auth_h = request.headers.get("authorization") or ""
    if auth_h.lower().startswith("bearer "):
        tok = auth_h[7:].strip()
        if tok:
            return tok
    cookie_tok = (request.cookies.get(_SESSION_COOKIE_NAME) or "").strip()
    return cookie_tok or None


def _apply_security_headers(response: Response, path: str) -> Response:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups"
    if path.startswith("/api/"):
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'none'; frame-ancestors 'none'",
        )
    if path.startswith("/api/auth/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def _attach_session_cookie(response: Response, token: Optional[str]) -> Response:
    if token:
        response.set_cookie(
            key=_SESSION_COOKIE_NAME,
            value=token,
            max_age=86400,
            httponly=True,
            secure=bool(config.IS_SERVERLESS),
            samesite="lax",
            path="/",
        )
    return response


def _clear_session_cookie(response: Response) -> Response:
    response.delete_cookie(key=_SESSION_COOKIE_NAME, path="/", samesite="lax")
    return response


def _headers_with_auth(request: Request) -> Dict[str, str]:
    hdrs = dict(request.headers)
    if not any(k.lower() == "authorization" for k in hdrs):
        tok = _extract_token(request)
        if tok:
            hdrs["authorization"] = f"Bearer {tok}"
    return hdrs


@app.middleware("http")
async def security_and_auth_middleware(request: Request, call_next):
    path = request.url.path
    public_exact = {
        "/api/health",
        "/api/auth/providers",
        "/api/auth/login",
        "/api/auth/register",
        "/api/auth/logout",
        "/api/auth/google",
        "/api/auth/google/send-otp",
        "/api/auth/google/verify-otp",
        "/api/auth/email/send-otp",
        "/api/auth/email/verify-otp",
        "/api/auth/phone/send-otp",
        "/api/auth/phone/verify-otp",
        "/api/auth/google/sandbox",
        "/api/auth/me",
        "/api/telemetry/track",
        "/api/telemetry/daily-digest",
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
        token = _extract_token(request)
        decoded = auth_service.verify_token(token)
        if not decoded:
            return _apply_security_headers(
                JSONResponse(
                    status_code=401,
                    content={"success": False, "error": "Authentication required. Please sign in."},
                ),
                path,
            )
        request.state.user = decoded

    response = await call_next(request)
    return _apply_security_headers(response, path)


# =====================================================================
# HEALTH & WORKSPACE TELEMETRY
# =====================================================================
@app.get("/api/health")
async def health():
    return {
        "ok": True,
        "status": "healthy",
        "runtime": "vercel" if config.IS_SERVERLESS else "python-asgi",
        "database": "neon-postgres" if neon_db.is_enabled() else "sqlite",
    }


@app.get("/api/stats")
async def stats(request: Request):
    st_code, _, raw = await _call_ml_app("GET", "/api/state", _headers_with_auth(request), request.url.query.encode("latin-1"))
    if st_code >= 400:
        try:
            err_body = json.loads(raw.decode("utf-8"))
        except Exception:
            err_body = {}
        return JSONResponse(status_code=st_code, content={"success": False, "code": err_body.get("code"), "error": err_body.get("message") or "Stats unavailable"})

    py_state = json.loads(raw.decode("utf-8"))
    from modules.database_manager import count_predictions
    user = getattr(request.state, "user", None) or {}
    db_mode = "Neon Serverless PostgreSQL" if neon_db.is_enabled() else "Stateless Workspace Engine"
    return {
        "success": True,
        "data": {
            "totalStudents": py_state.get("total_students", 0),
            "mathCount": 395,
            "porCount": 649,
            "highRiskCount": py_state.get("fail_count", 0),
            "modRiskCount": 0,
            "lowRiskCount": py_state.get("pass_count", 0),
            "totalPredictions": int(count_predictions(owner_user_id=user.get("user_id", ""), is_admin=_is_admin_user(user))),
            "activeCohort": py_state.get("active_dataset_name", "Mathematics"),
            "pythonState": py_state,
            "dbStatus": {"isConnected": True, "mode": db_mode},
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
    token = _extract_token(request)
    decoded = auth_service.verify_token(token)
    if not decoded:
        return JSONResponse(status_code=401, content={"success": False, "error": "Admin authentication required."})
    if not auth_service.is_admin_user(decoded):
        return JSONResponse(status_code=403, content={"success": False, "error": "Admin privileges required to modify OAuth configuration."})

    body = await request.json()
    raw = str(body.get("clientId") or "").strip()
    if raw and ".apps.googleusercontent.com" not in raw:
        return JSONResponse(status_code=400, content={"success": False, "error": "Client ID must end with .apps.googleusercontent.com"})
    saved = auth_service.set_google_client_id(raw)
    _safe_record_telemetry(
        headers=dict(request.headers),
        client_host=request.client.host if request.client else None,
        event_type="tab_view",
        page_or_tab="admin_oauth",
        action_detail="Updated Google OAuth Client ID" if saved else "Cleared Google OAuth Client ID",
        user=decoded,
    )
    return {"success": True, "configured": bool(saved), "clientId": saved}


async def _read_json_body(request: Request) -> Dict[str, Any]:
    try:
        raw = await request.json()
        return raw if isinstance(raw, dict) else {}
    except Exception:
        return {}


def _tracking_meta_from_req(request: Request, body: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "session_id": body.get("session_id") or request.headers.get("x-sp-session-id"),
        "visitor_id": body.get("visitor_id") or request.headers.get("x-sp-visitor-id"),
        "client_meta": body.get("client_meta") if isinstance(body.get("client_meta"), dict) else {},
    }


def _safe_record_telemetry(**kwargs: Any) -> None:
    try:
        telemetry_service.record_event(**kwargs)
    except Exception:
        pass


def _is_admin_user(user: Optional[Dict[str, Any]]) -> bool:
    return auth_service.is_admin_user(user)


@app.post("/api/auth/login")
async def auth_login(request: Request):
    if not auth_service.is_password_auth_enabled():
        return JSONResponse(
            status_code=410,
            content={"success": False, "error": "Password sign-in is disabled. Sign in with Email or Google OTP."},
        )
    body = await _read_json_body(request)
    meta = _tracking_meta_from_req(request, body)
    ident = str(body.get("identifier") or "").strip()
    pwd = str(body.get("password") or "")
    if not ident or not pwd or not pwd.strip():
        return JSONResponse(status_code=400, content={"success": False, "error": "User ID / Email and password are required."})
    try:
        res = auth_service.authenticate_local(ident, pwd, client_ip=_get_client_ip(request))
    except auth_service.RateLimitError as e:
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    if not res:
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="login_failed",
            page_or_tab="login",
            action_detail=f"Failed password login for {ident[:64]}",
            **meta,
        )
        return JSONResponse(status_code=401, content={"success": False, "error": "Invalid credentials."})
    _safe_record_telemetry(
        headers=dict(request.headers),
        client_host=request.client.host if request.client else None,
        event_type="login_success",
        page_or_tab="login",
        action_detail="Signed in with password",
        user=res.get("user"),
        **meta,
    )
    return _attach_session_cookie(JSONResponse(content=res), res.get("token"))


@app.post("/api/auth/register")
async def auth_register(request: Request):
    if not auth_service.is_password_auth_enabled():
        return JSONResponse(
            status_code=410,
            content={"success": False, "error": "Password registration is disabled. Sign in with Email or Google OTP."},
        )
    body = await _read_json_body(request)
    meta = _tracking_meta_from_req(request, body)
    uid = str(body.get("user_id") or "").strip()
    email = str(body.get("email") or "").strip()
    name = str(body.get("name") or "").strip()
    pwd = str(body.get("password") or "")
    dept = str(body.get("department") or "Analytics")
    if not uid or not email or not name or not pwd:
        return JSONResponse(status_code=400, content={"success": False, "error": "All registration fields are required."})
    try:
        res = auth_service.register_local(uid, email, name, pwd, dept)
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="register",
            page_or_tab="login",
            action_detail=f"Registered account ({res['user']['user_id']})",
            user=res.get("user"),
            **meta,
        )
        return _attach_session_cookie(JSONResponse(status_code=201, content=res), res.get("token"))
    except ValueError as e:
        status = 409 if "already" in str(e).lower() else 400
        return JSONResponse(status_code=status, content={"success": False, "error": str(e)})


@app.post("/api/auth/logout")
async def auth_logout(request: Request):
    token = _extract_token(request)
    decoded = auth_service.verify_token(token) if token else None
    if token:
        auth_service.revoke_token(token)
    if decoded:
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="logout",
            page_or_tab="logout",
            action_detail="Signed out and revoked session token",
            user=decoded,
        )
    return _clear_session_cookie(JSONResponse(content={"success": True, "message": "Signed out."}))


def _get_client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for") or ""
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@app.post("/api/auth/google")
async def auth_google(request: Request):
    body = await _read_json_body(request)
    meta = _tracking_meta_from_req(request, body)
    try:
        res = auth_service.request_google_otp(
            id_token=body.get("id_token"),
            access_token=body.get("access_token"),
            client_ip=_get_client_ip(request),
        )
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="otp_requested",
            page_or_tab="login",
            action_detail=f"Requested Google OAuth OTP ({res.get('masked_email', '')})",
            **meta,
        )
        return res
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
    body = await _read_json_body(request)
    meta = _tracking_meta_from_req(request, body)
    try:
        res = auth_service.request_google_otp(
            email=body.get("email"),
            name=body.get("name"),
            id_token=body.get("id_token"),
            access_token=body.get("access_token"),
            client_ip=_get_client_ip(request),
        )
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="otp_requested",
            page_or_tab="login",
            action_detail=f"Requested Gmail OTP ({res.get('masked_email', '')})",
            **meta,
        )
        return res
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
    body = await _read_json_body(request)
    meta = _tracking_meta_from_req(request, body)
    try:
        res = auth_service.verify_google_otp(
            challenge_token=str(body.get("challenge_token") or ""),
            otp_code=str(body.get("otp") or ""),
        )
        u = res.get("user") or {}
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="login_success",
            page_or_tab="login",
            action_detail=f"Signed in via {u.get('authProvider', 'email')} OTP",
            user=u,
            **meta,
        )
        return _attach_session_cookie(JSONResponse(content=res), res.get("token"))
    except auth_service.RateLimitError as e:
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="login_failed",
            page_or_tab="login",
            action_detail=f"OTP rate-limited: {str(e)[:80]}",
            **meta,
        )
        return JSONResponse(status_code=429, content={"success": False, "error": str(e)})
    except PermissionError as e:
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="login_failed",
            page_or_tab="login",
            action_detail=f"OTP rejected: {str(e)[:80]}",
            **meta,
        )
        return JSONResponse(status_code=401, content={"success": False, "error": str(e)})
    except ValueError as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "OTP verification failed."})


@app.post("/api/auth/email/send-otp")
async def auth_email_send_otp(request: Request):
    body = await _read_json_body(request)
    meta = _tracking_meta_from_req(request, body)
    try:
        res = auth_service.request_google_otp(
            email=body.get("email"),
            name=body.get("name"),
            client_ip=_get_client_ip(request),
            require_gmail=False,
        )
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="otp_requested",
            page_or_tab="login",
            action_detail=f"Requested Email OTP ({res.get('masked_email', '')})",
            **meta,
        )
        return res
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
    body = await _read_json_body(request)
    meta = _tracking_meta_from_req(request, body)
    try:
        res = auth_service.request_phone_otp(
            phone=str(body.get("phone") or ""),
            name=body.get("name"),
            client_ip=_get_client_ip(request),
        )
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="otp_requested",
            page_or_tab="login",
            action_detail=f"Requested SMS OTP ({res.get('masked_phone', '')})",
            **meta,
        )
        return res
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
    body = await _read_json_body(request)
    meta = _tracking_meta_from_req(request, body)
    try:
        res = auth_service.verify_phone_otp(
            challenge_token=str(body.get("challenge_token") or ""),
            otp_code=str(body.get("otp") or ""),
        )
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="login_success",
            page_or_tab="login",
            action_detail="Signed in via Phone SMS OTP",
            user=res.get("user"),
            **meta,
        )
        return _attach_session_cookie(JSONResponse(content=res), res.get("token"))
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
    token = _extract_token(request)
    decoded = auth_service.verify_token(token)
    if not decoded:
        return JSONResponse(status_code=401, content={"success": False, "error": "Session expired or invalid."})
    return {
        "success": True,
        "user": auth_service.get_user_profile_dict(decoded),
    }


@app.get("/api/auth/profile")
async def auth_profile_get(request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        return JSONResponse(status_code=401, content={"success": False, "error": "Authentication required."})
    return {"success": True, "user": auth_service.get_user_profile_dict(user)}


@app.put("/api/auth/profile")
async def auth_profile_put(request: Request):
    user = getattr(request.state, "user", None)
    if not user:
        return JSONResponse(status_code=401, content={"success": False, "error": "Authentication required."})
    body = await _read_json_body(request)
    try:
        res = auth_service.update_user_profile(
            decoded_user=user,
            name=body.get("name") if "name" in body else None,
            phone=body.get("phone") if "phone" in body else None,
            department=body.get("department") if "department" in body else None,
            avatar=body.get("avatar") if "avatar" in body else "__KEEP__",
        )
        _safe_record_telemetry(
            headers=dict(request.headers),
            client_host=request.client.host if request.client else None,
            event_type="tab_view",
            page_or_tab="profile",
            action_detail="Updated user profile (name/contact/photo)",
            user=res.get("user"),
            **_tracking_meta_from_req(request, body),
        )
        return _attach_session_cookie(JSONResponse(content=res), res.get("token"))
    except (ValueError, PermissionError) as e:
        return JSONResponse(status_code=400, content={"success": False, "error": str(e)})
    except Exception:
        return JSONResponse(status_code=500, content={"success": False, "error": "Failed to update profile."})


# =====================================================================
# VISITOR & ACTIVITY TELEMETRY (/api/telemetry/*)
# =====================================================================
@app.post("/api/telemetry/track")
async def telemetry_track(request: Request):
    body = await _read_json_body(request)
    token = _extract_token(request)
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
async def telemetry_summary(request: Request, date: Optional[str] = None, limit: int = 120):
    user = getattr(request.state, "user", None)
    if not _is_admin_user(user):
        return JSONResponse(status_code=403, content={"success": False, "error": "Owner admin privileges required."})
    return {"success": True, "data": telemetry_service.get_telemetry_summary(date_str=date, limit=min(500, max(10, limit)))}


@app.get("/api/telemetry/export")
async def telemetry_export(request: Request, date: Optional[str] = None):
    user = getattr(request.state, "user", None)
    if not _is_admin_user(user):
        return JSONResponse(status_code=403, content={"success": False, "error": "Owner admin privileges required."})
    csv_bytes = telemetry_service.export_telemetry_csv(date_str=date)
    fname = f"visitor_activity_{date or telemetry_service._today_ist_str()}.csv"
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={fname}"},
    )


@app.post("/api/telemetry/send-digest")
async def telemetry_send_digest_manual(request: Request):
    user = getattr(request.state, "user", None)
    if not _is_admin_user(user):
        return JSONResponse(status_code=403, content={"success": False, "error": "Owner admin privileges required."})
    body = await _read_json_body(request)
    try:
        res = telemetry_service.send_daily_digest(date_str=body.get("date"), trigger_source="manual_admin")
        return {"success": True, "data": res}
    except auth_service.MailDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "error": str(e)})
    except Exception as e:
        return JSONResponse(status_code=500, content={"success": False, "error": f"Failed to send digest email: {e}"})


@app.get("/api/telemetry/daily-digest")
async def telemetry_daily_digest_cron(request: Request, date: Optional[str] = None):
    auth_h = request.headers.get("authorization") or ""
    bearer = auth_h[7:].strip() if auth_h.lower().startswith("bearer ") else ""
    cron_secret = (os.environ.get("CRON_SECRET") or "").strip()

    authorized_cron = bool(cron_secret and bearer and hmac.compare_digest(bearer, cron_secret))
    decoded_user = auth_service.verify_token(bearer) if (bearer and not authorized_cron) else None
    authorized_admin = _is_admin_user(decoded_user)

    if not (authorized_cron or authorized_admin):
        return JSONResponse(status_code=401, content={"success": False, "error": "Valid cron secret or admin authentication required."})

    try:
        res = telemetry_service.send_daily_digest(
            date_str=date,
            trigger_source="vercel_cron" if authorized_cron else "admin_api",
        )
        return {"success": True, "data": res}
    except auth_service.MailDeliveryNotConfiguredError as e:
        return JSONResponse(status_code=503, content={"success": False, "error": str(e)})
    except Exception as e:
        return JSONResponse(status_code=500, content={"success": False, "error": f"Daily digest dispatch failed: {e}"})


@app.delete("/api/telemetry/logs")
async def telemetry_clear(request: Request, date: Optional[str] = None):
    user = getattr(request.state, "user", None)
    if not _is_admin_user(user):
        return JSONResponse(status_code=403, content={"success": False, "error": "Owner admin privileges required."})
    removed = telemetry_service.clear_telemetry_logs(date_str=date)
    return {"success": True, "removed": removed}


# =====================================================================
# PREDICTIONS (/api/predictions*)
# =====================================================================
@app.get("/api/predictions")
async def list_predictions(
    request: Request,
    risk_tier: Optional[str] = None,
    search: Optional[str] = None,
    page: int = 1,
    limit: int = 50,
):
    from modules.database_manager import get_all_predictions
    user = getattr(request.state, "user", None) or {}
    risk_map = {
        "High Risk (At-Risk)": "High Risk",
        "Moderate Risk": "Moderate Risk",
        "Low Risk": "Low Risk",
    }
    df = get_all_predictions(
        search_query=search or None,
        risk_filter=risk_map.get(risk_tier, risk_tier),
        owner_user_id=user.get("user_id", ""),
        is_admin=_is_admin_user(user),
    )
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
    st_code, _, raw = await _call_ml_app("POST", "/api/prediction/infer", _headers_with_auth(request), b"", infer_payload)
    parsed = json.loads(raw.decode("utf-8"))
    if st_code >= 400:
        return JSONResponse(status_code=st_code, content={"success": False, "code": parsed.get("code"), "error": parsed.get("message") or parsed.get("errors") or "Inference failed"})

    raw_risk = parsed.get("risk_category", "Low Risk")
    _safe_record_telemetry(
        headers=dict(request.headers),
        client_host=request.client.host if request.client else None,
        event_type="prediction",
        page_or_tab="predictor",
        action_detail=f"Predicted {student_id} ({raw_risk})",
        dataset_name=str(cohort or ""),
        session_id=request.headers.get("x-sp-session-id"),
        visitor_id=request.headers.get("x-sp-visitor-id"),
        user=getattr(request.state, "user", None),
    )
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
async def remove_prediction(record_id: str, request: Request):
    from modules.database_manager import delete_prediction
    user = getattr(request.state, "user", None) or {}
    clean_id = str(record_id).replace("PRED-", "")
    try:
        ok = delete_prediction(
            int(clean_id),
            owner_user_id=user.get("user_id", ""),
            is_admin=_is_admin_user(user),
        )
    except ValueError:
        ok = False
    if not ok:
        return JSONResponse(status_code=404, content={"success": False, "error": "Prediction not found"})
    _safe_record_telemetry(
        headers=dict(request.headers),
        client_host=request.client.host if request.client else None,
        event_type="tab_view",
        page_or_tab="history",
        action_detail=f"Deleted prediction record PRED-{clean_id}",
        user=user,
    )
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


_TRACKED_ML_ACTIONS = {
    "dataset/upload": ("dataset_upload", "Uploaded custom dataset"),
    "cohort/switch": ("dataset_switch", "Switched active dataset"),
    "dataset/random": ("dataset_switch", "Picked random Kaggle dataset"),
    "cleaning/run": ("ml_train", "Ran data cleaning pipeline"),
    "models/live-train": ("ml_train", "Live-trained student ML models"),
    "regression/simple": ("ml_train", "Trained simple linear regression"),
    "regression/multiple": ("ml_train", "Trained multiple linear regression"),
    "classification/train": ("ml_train", "Trained classification models"),
    "fairness/audit": ("ml_train", "Ran bias & fairness audit"),
    "clustering/run": ("ml_train", "Ran student clustering"),
    "ensemble/cv": ("ml_train", "Ran stratified K-fold validation"),
    "charts/generate": ("export", "Generated Seaborn chart visualization"),
    "charts/download": ("export", "Downloaded chart image"),
    "export/pdf": ("export", "Exported PDF analytics report"),
    "export/excel": ("export", "Exported Excel analytics workbook"),
    "export/cleaned-csv": ("export", "Exported cleaned CSV dataset"),
    "export/history-csv": ("export", "Exported prediction history CSV"),
}


@app.api_route("/api/ml/{subpath:path}", methods=["GET", "POST", "PUT", "DELETE"])
async def proxy_ml(subpath: str, request: Request):
    headers_dict = _headers_with_auth(request)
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

    if st_code < 400 and (subpath in _TRACKED_ML_ACTIONS or (request.method == "DELETE" and (subpath.startswith("dataset/") or subpath.startswith("models/saved/")))):
        if subpath in _TRACKED_ML_ACTIONS:
            evt_t, evt_desc = _TRACKED_ML_ACTIONS[subpath]
        else:
            evt_t, evt_desc = ("tab_view", f"Deleted resource: {subpath[:80]}")
        _safe_record_telemetry(
            headers=headers_dict,
            client_host=request.client.host if request.client else None,
            event_type=evt_t,
            page_or_tab=subpath,
            action_detail=evt_desc,
            dataset_name=str(request.headers.get("x-dataset-id") or ""),
            session_id=request.headers.get("x-sp-session-id"),
            visitor_id=request.headers.get("x-sp-visitor-id"),
            user=getattr(request.state, "user", None),
        )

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
