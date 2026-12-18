"""
Stateless & Vercel-compatible Authentication helpers (PBKDF2/scrypt + HMAC-SHA256 + Google OAuth).
Matches the Node/Express /api/auth/* contract identically so both local MERN and Vercel Python runtime behave the same.
"""
import base64
import hashlib
import hmac
import html
import ipaddress
import json
import os
import re
import secrets
import smtplib
import ssl
import threading
import time
import urllib.parse
import urllib.request
import uuid
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Dict, List, Optional

import config
from modules import neon_db

_PG_AUTH_DDL = [
    """
    CREATE TABLE IF NOT EXISTS portal_users (
        user_id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'student',
        department TEXT,
        auth_provider TEXT,
        avatar TEXT,
        password_hash TEXT,
        phone TEXT,
        updated_at BIGINT
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS portal_settings (
        key TEXT PRIMARY KEY,
        value TEXT
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS used_otp_challenges (
        cid TEXT PRIMARY KEY,
        exp_ms DOUBLE PRECISION NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS rate_limits (
        bucket_key TEXT PRIMARY KEY,
        count INTEGER NOT NULL,
        window_start DOUBLE PRECISION NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS revoked_tokens (
        jti TEXT PRIMARY KEY,
        exp_ms DOUBLE PRECISION NOT NULL
    )
    """,
    "ALTER TABLE portal_users ADD COLUMN IF NOT EXISTS profile_customized INTEGER DEFAULT 0",
    "CREATE INDEX IF NOT EXISTS idx_portal_users_email_lower ON portal_users (LOWER(email))",
]

# CSPRNG ephemeral secret for offline local dev only; serverless/production fails closed if AUTH_SECRET is unset.
_EPHEMERAL_DEV_SECRET = secrets.token_hex(32)


DEFAULT_PORTAL_ADMIN_EMAIL = "shreyasgoyal2007work@gmail.com"


def is_password_auth_enabled() -> bool:
    """Password register/login endpoints are disabled by default (OTP-only portal)."""
    return os.environ.get("ENABLE_PASSWORD_AUTH", "").strip().lower() in {"1", "true", "yes"}


def get_admin_email() -> str:
    """Returns the exclusive verified email authorized to access the Admin Portal."""
    return (os.environ.get("PORTAL_ADMIN_EMAIL") or DEFAULT_PORTAL_ADMIN_EMAIL).strip().lower()


def get_owner_email() -> str:
    """Returns the configured email address that receives daily telemetry digest reports."""
    return (
        (os.environ.get("ADMIN_REPORT_EMAIL") or os.environ.get("SMTP_USER") or get_admin_email())
        .strip()
        .lower()
    )


def is_admin_user(user: Optional[Dict[str, Any]]) -> bool:
    """Strictly allows admin access ONLY for OTP-verified sign-ins from get_admin_email()."""
    if not isinstance(user, dict):
        return False
    email = str(user.get("email") or "").strip().lower()
    prov = str(user.get("authProvider") or "").strip().lower()
    return bool(
        email
        and email == get_admin_email()
        and user.get("role") == "admin"
        and prov in {"email", "google"}
    )


def _get_token_secret() -> str:
    env_sec = (os.environ.get("AUTH_SECRET") or "").strip()
    if env_sec:
        if config.IS_SERVERLESS and len(env_sec) < 16:
            raise RuntimeError("AUTH_SECRET must be at least 16 characters in production.")
        return env_sec
    if config.IS_SERVERLESS:
        raise RuntimeError("AUTH_SECRET environment variable must be configured in serverless production.")
    return _EPHEMERAL_DEV_SECRET


USERS_FILE = (config.RUNTIME_DIR / "users.json") if config.IS_SERVERLESS else (config.BASE_DIR / "server" / "data" / "py_users.json")
OAUTH_CFG_FILE = (config.RUNTIME_DIR / "oauth_config.json") if config.IS_SERVERLESS else (config.BASE_DIR / "server" / "data" / "oauth_config.json")

_EMAIL_RE = re.compile(r"^[^\s@<>()\[\]\\,;:\"]+@[^\s@<>()\[\]\\,;:\"]+\.[A-Za-z]{2,}$")
_UID_RE = re.compile(r"^[A-Za-z0-9_.-]{3,32}$")
_PHONE_RE = re.compile(r"^\+[1-9]\d{7,14}$")
_OTP_RE = re.compile(r"^\d{6}$")

# Anti-abuse stores (in-memory fallback + globally synchronized Neon Postgres tables)
_AUTH_LOCK = threading.Lock()
_USED_OTP_CHALLENGES: Dict[str, float] = {}
_REVOKED_TOKENS: Dict[str, float] = {}
_OTP_VERIFY_ATTEMPTS: Dict[str, int] = {}
_OTP_SEND_WINDOW: Dict[str, List[float]] = {}
_MAX_OTP_SENDS_PER_WINDOW = 5
_MAX_OTP_IP_SENDS_PER_WINDOW = 15
_MAX_LOGIN_ATTEMPTS_PER_WINDOW = 5
_OTP_WINDOW_SECONDS = 300
_OTP_TTL_SECONDS = 300
_MAX_OTP_VERIFY_ATTEMPTS = 5


class MailDeliveryNotConfiguredError(RuntimeError):
    """Raised when server email OTP delivery credentials (SMTP or Resend) are missing."""
    pass


class SmsDeliveryNotConfiguredError(RuntimeError):
    """Raised when server SMS OTP delivery credentials (Twilio) are missing."""
    pass


class RateLimitError(RuntimeError):
    """Raised when too many OTP requests or verification attempts occur."""
    pass


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(val: str) -> bytes:
    pad = "=" * (-len(val) % 4)
    return base64.urlsafe_b64decode(val + pad)


def _hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
    return f"{salt}:{dk.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    if not stored_hash or ":" not in stored_hash:
        return False
    try:
        salt, key_hex = stored_hash.split(":", 1)
        expected = bytes.fromhex(key_hex)
        dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
        return hmac.compare_digest(expected, dk)
    except Exception:
        return False


def sign_payload(payload: Dict[str, Any]) -> str:
    secret = _get_token_secret()
    b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = _b64url_encode(hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).digest())
    return f"{b64}.{sig}"


def _is_token_revoked(jti: str, now_ms: float) -> bool:
    if not jti:
        return False
    with _AUTH_LOCK:
        for k, exp_v in list(_REVOKED_TOKENS.items()):
            if now_ms > exp_v:
                _REVOKED_TOKENS.pop(k, None)
        if jti in _REVOKED_TOKENS:
            return True
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        row = neon_db.query_one("SELECT exp_ms FROM revoked_tokens WHERE jti = $1 LIMIT 1", [jti])
        if row is not None and float(row.get("exp_ms") or 0) >= now_ms:
            return True
        if secrets.randbelow(25) == 0:
            neon_db.execute_write("DELETE FROM revoked_tokens WHERE exp_ms < $1", [now_ms])
    return False


def revoke_token(token: Optional[str]) -> bool:
    """Revokes an issued session JWT globally across memory and Neon Postgres."""
    decoded = verify_token(token)
    if not decoded:
        return False
    jti = str(decoded.get("jti") or "").strip()
    if not jti:
        return False
    exp_ms = float(decoded.get("exp") or (time.time() * 1000 + 86_400_000))
    with _AUTH_LOCK:
        _REVOKED_TOKENS[jti] = exp_ms
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        neon_db.execute_write(
            """
            INSERT INTO revoked_tokens (jti, exp_ms) VALUES ($1, $2)
            ON CONFLICT (jti) DO UPDATE SET exp_ms = EXCLUDED.exp_ms
            """,
            (jti, exp_ms),
        )
    return True


def verify_token(token: Optional[str]) -> Optional[Dict[str, Any]]:
    if not token or not isinstance(token, str) or "." not in token:
        return None
    try:
        secret = _get_token_secret()
        b64, sig = token.split(".", 1)
        expected_sig = _b64url_encode(hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected_sig):
            return None
        parsed = json.loads(_b64url_decode(b64).decode("utf-8"))
        if not isinstance(parsed, dict):
            return None
        if parsed.get("kind") in {"gmail_otp", "email_otp", "phone_otp"}:
            # Never allow any OTP challenge token to authenticate as a session JWT
            return None
        if not parsed.get("user_id"):
            return None
        now_ms = time.time() * 1000
        if parsed.get("exp") and now_ms > float(parsed["exp"]):
            return None
        if parsed.get("jti") and _is_token_revoked(str(parsed["jti"]), now_ms):
            return None
        # Clamp admin privileges strictly to verified portal administrator email
        if parsed.get("role") == "admin" and not is_admin_user(parsed):
            parsed["role"] = "student"
        return parsed
    except Exception:
        return None


def _default_users() -> Dict[str, Dict[str, Any]]:
    # Zero hardcoded or fallback admin accounts; only verified shreyasgoyal2007work@gmail.com is admin.
    return {}


def _row_to_user(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "user_id": row["user_id"],
        "email": row["email"],
        "name": row["name"],
        "role": row.get("role") or "student",
        "department": row.get("department") or "Analytics",
        "authProvider": row.get("auth_provider") or "local",
        "avatar": row.get("avatar"),
        "passwordHash": row.get("password_hash") or "",
        "profileCustomized": bool(row.get("profile_customized")),
        **({"phone": row["phone"]} if row.get("phone") else {}),
    }


def _normalize_role_for_user(u: Dict[str, Any]) -> str:
    email = str(u.get("email") or "").strip().lower()
    prov = str(u.get("authProvider") or "").strip().lower()
    if email and email == get_admin_email() and prov in {"email", "google"}:
        return "admin"
    return "student"


def _load_users_unlocked() -> Dict[str, Dict[str, Any]]:
    users = _default_users()
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        for row in neon_db.query_all("SELECT * FROM portal_users"):
            u = _row_to_user(row)
            users[u["user_id"]] = u
    elif USERS_FILE.exists():
        try:
            saved = json.loads(USERS_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                users.update(saved)
        except Exception:
            pass
    # Ensure legacy demo/local admin can never authenticate and enforce single admin email
    users.pop("demo_user", None)
    users.pop("admin", None)
    for u in users.values():
        u["role"] = _normalize_role_for_user(u)
    return users


def _load_users() -> Dict[str, Dict[str, Any]]:
    if neon_db.is_enabled():
        return _load_users_unlocked()
    with _AUTH_LOCK:
        return _load_users_unlocked()


def _upsert_user_neon(u: Dict[str, Any]) -> None:
    uid = str(u.get("user_id") or "").strip()
    if not uid or uid in {"demo_user", "admin"} or u.get("email") == "admin@portal.local":
        return
    neon_db.ensure_schema("auth", _PG_AUTH_DDL)
    safe_role = _normalize_role_for_user(u)
    u["role"] = safe_role
    now_ms = int(time.time() * 1000)
    neon_db.execute_write(
        """
        INSERT INTO portal_users (
            user_id, email, name, role, department, auth_provider, avatar, password_hash, phone, updated_at, profile_customized
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (user_id) DO UPDATE SET
            email = EXCLUDED.email,
            name = EXCLUDED.name,
            role = EXCLUDED.role,
            department = EXCLUDED.department,
            auth_provider = EXCLUDED.auth_provider,
            avatar = EXCLUDED.avatar,
            password_hash = CASE WHEN EXCLUDED.password_hash != '' THEN EXCLUDED.password_hash ELSE portal_users.password_hash END,
            phone = COALESCE(EXCLUDED.phone, portal_users.phone),
            updated_at = EXCLUDED.updated_at,
            profile_customized = GREATEST(COALESCE(portal_users.profile_customized, 0), EXCLUDED.profile_customized)
        """,
        (
            uid,
            u.get("email", ""),
            u.get("name", ""),
            safe_role,
            u.get("department", "Analytics"),
            u.get("authProvider", "local"),
            u.get("avatar"),
            u.get("passwordHash", ""),
            u.get("phone"),
            now_ms,
            1 if u.get("profileCustomized") else 0,
        ),
    )


def _find_user(user_id: Optional[str] = None, email: Optional[str] = None) -> Optional[Dict[str, Any]]:
    clean_uid = str(user_id or "").strip()
    clean_email = str(email or "").strip().lower()
    if clean_uid in {"demo_user", "admin"} or clean_email == "admin@portal.local":
        return None
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        row = None
        if clean_uid:
            row = neon_db.query_one("SELECT * FROM portal_users WHERE user_id = $1 LIMIT 1", [clean_uid])
        if row is None and clean_email:
            row = neon_db.query_one("SELECT * FROM portal_users WHERE LOWER(email) = $1 LIMIT 1", [clean_email])
        if not row:
            return None
        u = _row_to_user(row)
        if u["user_id"] in {"demo_user", "admin"} or str(u.get("email") or "").lower() == "admin@portal.local":
            return None
        u["role"] = _normalize_role_for_user(u)
        return u
    users = _load_users()
    if clean_uid and clean_uid in users:
        return users[clean_uid]
    if clean_email:
        return next((u for u in users.values() if str(u.get("email") or "").lower() == clean_email), None)
    return None


def _persist_user(u: Dict[str, Any]) -> None:
    uid = str(u.get("user_id") or "").strip()
    if not uid or uid in {"demo_user", "admin"} or u.get("email") == "admin@portal.local":
        return
    u["role"] = _normalize_role_for_user(u)
    if neon_db.is_enabled():
        _upsert_user_neon(u)
        return
    with _AUTH_LOCK:
        users = _load_users_unlocked()
        users[uid] = u
        _save_users_unlocked(users)


def _save_users_unlocked(users: Dict[str, Dict[str, Any]]) -> None:
    try:
        sanitized = {}
        for uid, u in users.items():
            if uid in {"demo_user", "admin"} or u.get("email") == "admin@portal.local":
                continue
            u["role"] = _normalize_role_for_user(u)
            sanitized[uid] = u
        USERS_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = USERS_FILE.with_name(f".{USERS_FILE.name}.{uuid.uuid4().hex[:8]}.tmp")
        tmp_path.write_text(json.dumps(sanitized, indent=2), encoding="utf-8")
        os.replace(tmp_path, USERS_FILE)
    except OSError:
        pass


def _save_users(users: Dict[str, Dict[str, Any]]) -> None:
    if neon_db.is_enabled():
        for u in users.values():
            _upsert_user_neon(u)
        return
    with _AUTH_LOCK:
        _save_users_unlocked(users)


def get_google_client_id() -> Optional[str]:
    env_cid = os.environ.get("GOOGLE_CLIENT_ID") or os.environ.get("VITE_GOOGLE_CLIENT_ID")
    if env_cid and env_cid.strip():
        return env_cid.strip()
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        row = neon_db.query_one("SELECT value FROM portal_settings WHERE key = $1", ["google_client_id"])
        if row and row.get("value"):
            return str(row["value"]).strip() or None
    if OAUTH_CFG_FILE.exists():
        try:
            data = json.loads(OAUTH_CFG_FILE.read_text(encoding="utf-8"))
            cid = str(data.get("clientId") or "").strip()
            return cid or None
        except Exception:
            pass
    return None


def set_google_client_id(client_id: Optional[str]) -> Optional[str]:
    clean = (client_id or "").strip() or None
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        neon_db.execute_write(
            """
            INSERT INTO portal_settings (key, value) VALUES ($1, $2)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
            """,
            ("google_client_id", clean or ""),
        )
        return clean
    try:
        OAUTH_CFG_FILE.parent.mkdir(parents=True, exist_ok=True)
        OAUTH_CFG_FILE.write_text(json.dumps({"clientId": clean}, indent=2), encoding="utf-8")
    except OSError:
        pass
    return clean


def _is_challenge_used(cid: str, now_ms: float) -> bool:
    with _AUTH_LOCK:
        for k, exp_v in list(_USED_OTP_CHALLENGES.items()):
            if now_ms > exp_v:
                _USED_OTP_CHALLENGES.pop(k, None)
        if cid in _USED_OTP_CHALLENGES:
            return True
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        row = neon_db.query_one("SELECT exp_ms FROM used_otp_challenges WHERE cid = $1 LIMIT 1", [cid])
        if row is not None and float(row.get("exp_ms") or 0) >= now_ms:
            return True
        if secrets.randbelow(20) == 0:
            neon_db.execute_write("DELETE FROM used_otp_challenges WHERE exp_ms < $1", [now_ms])
        return row is not None
    return False


def _mark_challenge_used(cid: str, exp_ms: float) -> bool:
    """Atomically consumes a single-use OTP challenge ID. Returns False if already consumed."""
    with _AUTH_LOCK:
        if cid in _USED_OTP_CHALLENGES:
            return False
        _USED_OTP_CHALLENGES[cid] = exp_ms
        _OTP_VERIFY_ATTEMPTS.pop(cid, None)
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        row = neon_db.query_one(
            """
            INSERT INTO used_otp_challenges (cid, exp_ms) VALUES ($1, $2)
            ON CONFLICT (cid) DO NOTHING
            RETURNING cid
            """,
            (cid, float(exp_ms)),
        )
        return row is not None
    return True


def _check_and_increment_limit(bucket_key: str, max_count: int, window_seconds: int = _OTP_WINDOW_SECONDS) -> int:
    """Atomically increments a rate-limit counter in Neon Postgres (global across containers) or memory."""
    now_s = time.time()
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        row = neon_db.query_one(
            """
            INSERT INTO rate_limits (bucket_key, count, window_start) VALUES ($1, 1, $2)
            ON CONFLICT (bucket_key) DO UPDATE SET
                count = CASE WHEN rate_limits.window_start + $3 <= $2 THEN 1 ELSE rate_limits.count + 1 END,
                window_start = CASE WHEN rate_limits.window_start + $3 <= $2 THEN $2 ELSE rate_limits.window_start END
            RETURNING count
            """,
            (bucket_key[:160], float(now_s), float(window_seconds)),
        )
        return int(row["count"]) if row and row.get("count") is not None else 1

    with _AUTH_LOCK:
        recent = [ts for ts in _OTP_SEND_WINDOW.get(bucket_key, []) if now_s - ts < window_seconds]
        recent.append(now_s)
        _OTP_SEND_WINDOW[bucket_key] = recent
        return len(recent)


def _check_and_record_otp_send(rl_key: str, now_s: float, client_ip: str = "global") -> None:
    if _check_and_increment_limit(f"otp_send:{rl_key}", _MAX_OTP_SENDS_PER_WINDOW, _OTP_WINDOW_SECONDS) > _MAX_OTP_SENDS_PER_WINDOW:
        raise RateLimitError("Too many OTP requests for this recipient. Please wait 5 minutes before trying again.")
    if client_ip and client_ip != "global":
        if _check_and_increment_limit(f"otp_ip:{client_ip}", _MAX_OTP_IP_SENDS_PER_WINDOW, _OTP_WINDOW_SECONDS) > _MAX_OTP_IP_SENDS_PER_WINDOW:
            raise RateLimitError("Too many OTP requests from this network. Please wait 5 minutes before trying again.")


def _get_otp_attempt_count(cid: str) -> int:
    if neon_db.is_enabled():
        neon_db.ensure_schema("auth", _PG_AUTH_DDL)
        row = neon_db.query_one("SELECT count, window_start FROM rate_limits WHERE bucket_key = $1 LIMIT 1", [f"otp_try:{cid}"])
        if row and (time.time() - float(row.get("window_start") or 0)) < _OTP_TTL_SECONDS:
            return int(row.get("count") or 0)
        return 0
    with _AUTH_LOCK:
        return _OTP_VERIFY_ATTEMPTS.get(cid, 0)


def _record_failed_otp_attempt(cid: str) -> int:
    if neon_db.is_enabled():
        return _check_and_increment_limit(f"otp_try:{cid}", _MAX_OTP_VERIFY_ATTEMPTS, _OTP_TTL_SECONDS)
    with _AUTH_LOCK:
        _OTP_VERIFY_ATTEMPTS[cid] = _OTP_VERIFY_ATTEMPTS.get(cid, 0) + 1
        return _OTP_VERIFY_ATTEMPTS[cid]


def build_session_response(user: Dict[str, Any], extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    effective_role = _normalize_role_for_user(user)
    raw_avatar = user.get("avatar")
    # Keep large base64 avatars out of Bearer JWT headers (prevents 431 header overflow); hydrate via /api/auth/me & profile
    jwt_avatar = raw_avatar if (isinstance(raw_avatar, str) and raw_avatar.startswith("https://") and len(raw_avatar) < 400) else None
    payload = {
        "jti": secrets.token_hex(12),
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user["name"],
        "phone": user.get("phone") or "",
        "role": effective_role,
        "department": user.get("department", "Analytics"),
        "authProvider": user.get("authProvider", "local"),
        "avatar": jwt_avatar,
        "exp": int(time.time() * 1000) + 24 * 60 * 60 * 1000,
    }
    user_out = {k: v for k, v in payload.items() if k not in {"exp", "jti"}}
    user_out["avatar"] = raw_avatar
    res: Dict[str, Any] = {
        "success": True,
        "token": sign_payload(payload),
        "user": user_out,
    }
    if extra:
        res.update(extra)
    return res


def authenticate_local(identifier: str, password: str, client_ip: str = "global") -> Optional[Dict[str, Any]]:
    clean = str(identifier or "").strip()
    pwd = str(password or "")
    if not clean or not pwd or not pwd.strip():
        return None
    if _check_and_increment_limit(f"login_try:{client_ip}:{clean.lower()[:48]}", _MAX_LOGIN_ATTEMPTS_PER_WINDOW, _OTP_WINDOW_SECONDS) > _MAX_LOGIN_ATTEMPTS_PER_WINDOW:
        raise RateLimitError("Too many login attempts. Please wait 5 minutes before trying again.")
    user = _find_user(user_id=clean, email=clean.lower())
    if not user or not user.get("passwordHash") or not _verify_password(pwd, user.get("passwordHash", "")):
        return None
    return build_session_response(user)


def register_local(user_id: str, email: str, name: str, password: str, department: str = "Analytics") -> Dict[str, Any]:
    clean_id = str(user_id or "").strip()
    clean_email = str(email or "").strip().lower()
    clean_name = re.sub(r"[<>\r\n]", "", str(name or "").strip())
    pwd = str(password or "")

    if not _UID_RE.match(clean_id):
        raise ValueError("User ID must be 3-32 characters (letters, numbers, _, -, .).")
    if not _EMAIL_RE.match(clean_email):
        raise ValueError("Please provide a valid email address.")
    if len(clean_name) < 2:
        raise ValueError("Full name must be at least 2 characters.")
    if len(pwd) < 10 or not re.search(r"[A-Za-z]", pwd) or not re.search(r"\d", pwd):
        raise ValueError("Password must be at least 10 characters and include letters and numbers.")
    if clean_email == get_admin_email():
        raise ValueError("This administrator email requires Email OTP or Google verification.")

    if _find_user(user_id=clean_id) is not None:
        raise ValueError("User ID already exists.")
    if _find_user(email=clean_email) is not None:
        raise ValueError("Email already registered.")
    user = {
        "user_id": clean_id,
        "email": clean_email,
        "name": clean_name,
        "role": "student",
        "department": re.sub(r"[<>\r\n]", "", str(department or "Analytics").strip())[:48] or "Analytics",
        "authProvider": "local",
        "avatar": None,
        "passwordHash": _hash_password(pwd),
    }
    _persist_user(user)
    return build_session_response(user)


def _fetch_verified_google_profile(id_token: Optional[str] = None, access_token: Optional[str] = None) -> Dict[str, Any]:
    expected_cid = get_google_client_id()
    if id_token:
        url = f"https://oauth2.googleapis.com/tokeninfo?id_token={urllib.parse.quote(id_token)}"
        with urllib.request.urlopen(url, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if expected_cid and data.get("aud") != expected_cid:
            raise PermissionError("Google token audience mismatch.")
        if not data.get("email") or str(data.get("email_verified")).lower() != "true":
            raise PermissionError("Google email is not verified.")
        return {
            "sub": str(data["sub"]),
            "email": str(data["email"]).lower(),
            "name": data.get("name") or str(data["email"]).split("@")[0],
            "picture": data.get("picture"),
        }
    elif access_token:
        req = urllib.request.Request(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if not data.get("email") or data.get("email_verified") is False:
            raise PermissionError("Google profile email is invalid.")
        return {
            "sub": str(data["sub"]),
            "email": str(data["email"]).lower(),
            "name": data.get("name") or str(data["email"]).split("@")[0],
            "picture": data.get("picture"),
        }
    else:
        raise ValueError("Google id_token or access_token is required.")


def _mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    if len(local) <= 2:
        masked_local = local[0] + "***"
    else:
        masked_local = local[0] + "***" + local[-1]
    return f"{masked_local}@{domain}"


def _send_otp_email(recipient_email: str, otp_code: str, recipient_name: str) -> None:
    """
    Delivers the 6-digit verification OTP directly to the user's Gmail inbox
    using server-side SMTP credentials or Resend HTTPS API. Fails closed if
    not configured; never returns or exposes the OTP to the HTTP client.
    """
    smtp_user = (os.environ.get("SMTP_USER") or "").strip()
    smtp_pass = (os.environ.get("SMTP_PASS") or "").strip()
    smtp_host = (os.environ.get("SMTP_HOST") or "smtp.gmail.com").strip()
    if config.IS_SERVERLESS:
        try:
            ip_obj = ipaddress.ip_address(smtp_host)
            if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local:
                raise RuntimeError("Invalid SMTP_HOST configuration.")
        except ValueError:
            if smtp_host.lower() in {"localhost", "localhost.localdomain"}:
                raise RuntimeError("Invalid SMTP_HOST configuration.")
    smtp_port = int(os.environ.get("SMTP_PORT") or 465)
    resend_key = (os.environ.get("RESEND_API_KEY") or "").strip()
    sender_from = (os.environ.get("SMTP_FROM") or smtp_user or "noreply@scholarpulse.app").strip()

    safe_name = re.sub(r"[<>\r\n]", "", recipient_name or "User")[:64]
    safe_name_html = html.escape(safe_name, quote=True)
    subject = "Your ScholarPulse Analytics Verification OTP"
    text_body = (
        f"Hello {safe_name},\n\n"
        f"Your 6-digit verification code for ScholarPulse Analytics is: {otp_code}\n\n"
        "This code expires in 5 minutes and can only be used once.\n"
        "If you did not initiate this sign-in request, you can safely ignore this email."
    )
    html_body = (
        "<div style='font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;"
        "border:1px solid #e5eaf3;border-radius:14px;background:#ffffff;color:#1d2433;'>"
        "<h2 style='margin:0 0 8px;color:#5267F2;'>ScholarPulse Analytics</h2>"
        f"<p style='font-size:14px;'>Hello <strong>{safe_name_html}</strong>,</p>"
        "<p style='font-size:14px;'>Use this 6-digit one-time passcode to complete your portal sign-in:</p>"
        f"<div style='font-size:28px;font-weight:800;letter-spacing:8px;padding:14px 18px;"
        "background:#f4f6fa;border-radius:10px;text-align:center;color:#1d2433;margin:16px 0;'>"
        f"{otp_code}</div>"
        "<p style='font-size:12px;color:#64748b;'>Expires in 5 minutes. Never share this code with anyone.</p>"
        "</div>"
    )

    if smtp_user and smtp_pass:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = f"ScholarPulse Analytics <{sender_from}>"
        msg["To"] = recipient_email
        msg.set_content(text_body)
        msg.add_alternative(html_body, subtype="html")
        ctx = ssl.create_default_context()
        if smtp_port == 587:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
                server.ehlo()
                server.starttls(context=ctx)
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        else:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, context=ctx, timeout=15) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        return

    if resend_key:
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=json.dumps({
                "from": sender_from,
                "to": [recipient_email],
                "subject": subject,
                "text": text_body,
                "html": html_body,
            }).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {resend_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=12) as resp:
            if resp.status >= 400:
                raise RuntimeError("Resend email API rejected delivery.")
        return

    raise MailDeliveryNotConfiguredError(
        "Gmail OTP email delivery is not configured on the server. "
        "Administrator must set SMTP_USER & SMTP_PASS (Gmail App Password) or RESEND_API_KEY in Vercel environment variables."
    )


def get_auth_providers_status() -> Dict[str, Any]:
    cid = get_google_client_id()
    email_ok = bool(
        ((os.environ.get("SMTP_USER") or "").strip() and (os.environ.get("SMTP_PASS") or "").strip())
        or (os.environ.get("RESEND_API_KEY") or "").strip()
    )
    phone_ok = bool(
        (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
        and (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
        and (
            (os.environ.get("TWILIO_VERIFY_SERVICE_SID") or "").strip()
            or (os.environ.get("TWILIO_FROM_NUMBER") or "").strip()
        )
    )
    return {
        "emailOtpConfigured": email_ok,
        "googleOAuthConfigured": bool(cid),
        "googleClientId": cid,
        "phoneOtpConfigured": phone_ok,
    }


def _send_sms_otp(phone_e164: str, otp_code: str) -> bool:
    """
    Sends 6-digit SMS OTP via Twilio Programmable SMS or Twilio Verify REST API.
    Returns True if Twilio Verify manages code verification remotely, False if local
    HMAC digest verification is used with Twilio Messages API.
    """
    sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
    tok = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
    verify_sid = (os.environ.get("TWILIO_VERIFY_SERVICE_SID") or "").strip()
    from_num = (os.environ.get("TWILIO_FROM_NUMBER") or "").strip()

    if not (sid and tok and (verify_sid or from_num)):
        raise SmsDeliveryNotConfiguredError(
            "Phone SMS OTP is not configured on the server yet. Administrator must add Twilio "
            "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER (or TWILIO_VERIFY_SERVICE_SID)."
        )

    basic_auth = base64.b64encode(f"{sid}:{tok}".encode("utf-8")).decode("ascii")
    if verify_sid:
        url = f"https://verify.twilio.com/v2/Services/{urllib.parse.quote(verify_sid)}/Verifications"
        data = urllib.parse.urlencode({"To": phone_e164, "Channel": "sms"}).encode("utf-8")
        req = urllib.request.Request(url, data=data, headers={"Authorization": f"Basic {basic_auth}"}, method="POST")
        with urllib.request.urlopen(req, timeout=12) as resp:
            if resp.status >= 400:
                raise RuntimeError("Twilio Verify SMS request failed.")
        return True

    url = f"https://api.twilio.com/2010-04-01/Accounts/{urllib.parse.quote(sid)}/Messages.json"
    body_txt = f"Your ScholarPulse Analytics sign-in verification code is: {otp_code}. Valid for 5 minutes."
    data = urllib.parse.urlencode({"To": phone_e164, "From": from_num, "Body": body_txt}).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Authorization": f"Basic {basic_auth}"}, method="POST")
    with urllib.request.urlopen(req, timeout=12) as resp:
        if resp.status >= 400:
            raise RuntimeError("Twilio SMS dispatch failed.")
    return False


def _mask_phone(phone: str) -> str:
    if len(phone) <= 5:
        return phone[:2] + "***"
    return phone[:3] + "****" + phone[-3:]


def request_google_otp(
    email: Optional[str] = None,
    name: Optional[str] = None,
    id_token: Optional[str] = None,
    access_token: Optional[str] = None,
    client_ip: str = "global",
    require_gmail: bool = True,
) -> Dict[str, Any]:
    """
    Initiates Email / Google Sign-In by generating a single-use 6-digit OTP and
    emailing it to the user's inbox. Never returns the OTP in the API payload.
    """
    profile_sub: Optional[str] = None
    profile_pic: Optional[str] = None
    provider_kind = "google" if require_gmail else "email"

    if id_token or access_token:
        gprof = _fetch_verified_google_profile(id_token=id_token, access_token=access_token)
        clean_email = gprof["email"]
        clean_name = re.sub(r"[<>\r\n]", "", gprof["name"])[:64]
        profile_sub = gprof["sub"]
        profile_pic = gprof.get("picture")
        provider_kind = "google"
    else:
        clean_email = str(email or "").strip().lower()
        if not _EMAIL_RE.match(clean_email):
            raise ValueError("Please provide a valid email address.")
        if require_gmail and not (clean_email.endswith("@gmail.com") or clean_email.endswith("@googlemail.com")):
            raise ValueError("For Google Sign-In, enter a @gmail.com address or switch to Email OTP.")
        raw_name = str(name or "").strip() or clean_email.split("@")[0].replace(".", " ").title()
        clean_name = re.sub(r"[<>\r\n]", "", raw_name)[:64] or "Portal User"

    now_s = time.time()
    rl_key = f"{client_ip}:{clean_email}"
    _check_and_record_otp_send(rl_key, now_s, client_ip=client_ip)

    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    _send_otp_email(clean_email, otp_code, clean_name)

    cid = secrets.token_hex(12)
    secret = _get_token_secret()
    otp_digest = hmac.new(
        secret.encode("utf-8"),
        f"{cid}:{clean_email}:{otp_code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    challenge_token = sign_payload({
        "kind": "gmail_otp" if provider_kind == "google" else "email_otp",
        "cid": cid,
        "email": clean_email,
        "name": clean_name,
        "picture": profile_pic,
        "sub": profile_sub,
        "provider": provider_kind,
        "digest": otp_digest,
        "exp": int(now_s * 1000) + (_OTP_TTL_SECONDS * 1000),
    })

    return {
        "success": True,
        "otp_required": True,
        "challenge_token": challenge_token,
        "masked_email": _mask_email(clean_email),
        "expires_in": _OTP_TTL_SECONDS,
        "message": f"Verification code sent to {_mask_email(clean_email)}. Check your email inbox.",
    }


def request_phone_otp(phone: str, name: Optional[str] = None, client_ip: str = "global") -> Dict[str, Any]:
    clean_phone = re.sub(r"[\s()-]", "", str(phone or "").strip())
    if not _PHONE_RE.match(clean_phone):
        raise ValueError("Enter a valid phone number in international format (e.g. +919876543210).")
    clean_name = re.sub(r"[<>\r\n]", "", str(name or "").strip())[:64] or f"User {clean_phone[-4:]}"

    now_s = time.time()
    rl_key = f"{client_ip}:{clean_phone}"
    _check_and_record_otp_send(rl_key, now_s, client_ip=client_ip)

    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    remote_verify = _send_sms_otp(clean_phone, otp_code)

    cid = secrets.token_hex(12)
    secret = _get_token_secret()
    otp_digest = "" if remote_verify else hmac.new(
        secret.encode("utf-8"),
        f"{cid}:{clean_phone}:{otp_code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    challenge_token = sign_payload({
        "kind": "phone_otp",
        "cid": cid,
        "phone": clean_phone,
        "name": clean_name,
        "remote_verify": remote_verify,
        "digest": otp_digest,
        "exp": int(now_s * 1000) + (_OTP_TTL_SECONDS * 1000),
    })

    return {
        "success": True,
        "otp_required": True,
        "challenge_token": challenge_token,
        "masked_phone": _mask_phone(clean_phone),
        "expires_in": _OTP_TTL_SECONDS,
        "message": f"6-digit verification code sent via SMS to {_mask_phone(clean_phone)}.",
    }


def verify_phone_otp(challenge_token: str, otp_code: str) -> Dict[str, Any]:
    clean_otp = re.sub(r"\s+", "", str(otp_code or ""))
    if not _OTP_RE.match(clean_otp):
        raise ValueError("Please enter the 6-digit numeric SMS OTP.")
    if not challenge_token or "." not in str(challenge_token):
        raise PermissionError("Missing or invalid SMS verification challenge.")

    try:
        secret = _get_token_secret()
        b64, sig = str(challenge_token).split(".", 1)
        expected_sig = _b64url_encode(hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected_sig):
            raise PermissionError("Invalid or tampered verification challenge.")
        parsed = json.loads(_b64url_decode(b64).decode("utf-8"))
    except PermissionError:
        raise
    except Exception:
        raise PermissionError("Malformed verification challenge.")

    if not isinstance(parsed, dict) or parsed.get("kind") != "phone_otp":
        raise PermissionError("Invalid SMS OTP challenge token.")

    cid = str(parsed.get("cid") or "")
    now_ms = time.time() * 1000
    if _is_challenge_used(cid, now_ms):
        raise PermissionError("This OTP code has already been used.")
    if not parsed.get("exp") or now_ms > float(parsed["exp"]):
        raise PermissionError("This OTP code has expired.")

    with _AUTH_LOCK:
        attempts = _OTP_VERIFY_ATTEMPTS.get(cid, 0)
    if attempts >= _MAX_OTP_VERIFY_ATTEMPTS:
        _mark_challenge_used(cid, float(parsed["exp"]))
        raise RateLimitError("Too many incorrect OTP attempts.")

    phone = str(parsed.get("phone") or "")
    if parsed.get("remote_verify"):
        sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
        tok = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
        verify_sid = (os.environ.get("TWILIO_VERIFY_SERVICE_SID") or "").strip()
        basic_auth = base64.b64encode(f"{sid}:{tok}".encode("utf-8")).decode("ascii")
        url = f"https://verify.twilio.com/v2/Services/{urllib.parse.quote(verify_sid)}/VerificationCheck"
        data = urllib.parse.urlencode({"To": phone, "Code": clean_otp}).encode("utf-8")
        req = urllib.request.Request(url, data=data, headers={"Authorization": f"Basic {basic_auth}"}, method="POST")
        with urllib.request.urlopen(req, timeout=12) as resp:
            check_data = json.loads(resp.read().decode("utf-8"))
        if check_data.get("status") != "approved":
            with _AUTH_LOCK:
                _OTP_VERIFY_ATTEMPTS[cid] = _OTP_VERIFY_ATTEMPTS.get(cid, 0) + 1
            raise PermissionError("Incorrect SMS verification code.")
    else:
        expected_digest = hmac.new(
            secret.encode("utf-8"),
            f"{cid}:{phone}:{clean_otp}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected_digest, str(parsed.get("digest") or "")):
            with _AUTH_LOCK:
                _OTP_VERIFY_ATTEMPTS[cid] = _OTP_VERIFY_ATTEMPTS.get(cid, 0) + 1
                remaining = max(0, _MAX_OTP_VERIFY_ATTEMPTS - _OTP_VERIFY_ATTEMPTS[cid])
            raise PermissionError(f"Incorrect verification code. {remaining} attempt(s) remaining.")

    _mark_challenge_used(cid, float(parsed["exp"]))

    clean_name = str(parsed.get("name") or f"User {phone[-4:]}")
    pseudo_email = f"phone_{re.sub(r'[^0-9]', '', phone)}@phone.local"
    uid = f"phone_{re.sub(r'[^0-9]', '', phone)[-10:]}"
    existing = _find_user(user_id=uid, email=pseudo_email)
    if not existing:
        existing = {
            "user_id": uid,
            "email": pseudo_email,
            "phone": phone,
            "name": clean_name,
            "role": "student",
            "department": "Phone Sign-In",
            "authProvider": "phone",
            "avatar": None,
            "passwordHash": "",
        }
        _persist_user(existing)
    return build_session_response(existing, extra={"otp_verified": True})


def verify_google_otp(challenge_token: str, otp_code: str) -> Dict[str, Any]:
    """
    Verifies the 6-digit Gmail OTP against the HMAC challenge token and issues
    a portal session JWT strictly after verification succeeds.
    """
    clean_otp = re.sub(r"\s+", "", str(otp_code or ""))
    if not _OTP_RE.match(clean_otp):
        raise ValueError("Please enter the 6-digit numeric OTP from your Gmail.")
    if not challenge_token or "." not in str(challenge_token):
        raise PermissionError("Missing or invalid verification challenge. Please request a new OTP.")

    try:
        secret = _get_token_secret()
        b64, sig = str(challenge_token).split(".", 1)
        expected_sig = _b64url_encode(hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected_sig):
            raise PermissionError("Invalid or tampered verification challenge.")
        parsed = json.loads(_b64url_decode(b64).decode("utf-8"))
    except PermissionError:
        raise
    except Exception:
        raise PermissionError("Malformed verification challenge.")

    if not isinstance(parsed, dict) or parsed.get("kind") not in {"gmail_otp", "email_otp"}:
        raise PermissionError("Invalid OTP challenge token.")

    cid = str(parsed.get("cid") or "")
    now_ms = time.time() * 1000
    if _is_challenge_used(cid, now_ms):
        raise PermissionError("This OTP code has already been used. Please request a new code.")
    if not parsed.get("exp") or now_ms > float(parsed["exp"]):
        raise PermissionError("This OTP code has expired. Please request a new code.")

    with _AUTH_LOCK:
        attempts = _OTP_VERIFY_ATTEMPTS.get(cid, 0)
    if attempts >= _MAX_OTP_VERIFY_ATTEMPTS:
        _mark_challenge_used(cid, float(parsed["exp"]))
        raise RateLimitError("Too many incorrect OTP attempts. Please request a new verification code.")

    email = str(parsed.get("email") or "").lower()
    expected_digest = hmac.new(
        secret.encode("utf-8"),
        f"{cid}:{email}:{clean_otp}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_digest, str(parsed.get("digest") or "")):
        with _AUTH_LOCK:
            _OTP_VERIFY_ATTEMPTS[cid] = _OTP_VERIFY_ATTEMPTS.get(cid, 0) + 1
            remaining = max(0, _MAX_OTP_VERIFY_ATTEMPTS - _OTP_VERIFY_ATTEMPTS[cid])
        raise PermissionError(f"Incorrect verification code. {remaining} attempt(s) remaining.")

    # Mark single-use challenge consumed
    _mark_challenge_used(cid, float(parsed["exp"]))

    clean_name = str(parsed.get("name") or email.split("@")[0])
    profile_pic = parsed.get("picture")
    profile_sub = parsed.get("sub")

    existing = _find_user(email=email)
    provider_val = str(parsed.get("provider") or ("google" if parsed.get("kind") == "gmail_otp" else "email"))
    is_admin = email == get_admin_email() and provider_val in {"email", "google"}
    if not existing:
        slug = re.sub(r"[^a-z0-9]", "", email.split("@")[0])[:12] or "user"
        uid = f"google_{profile_sub[-8:]}" if profile_sub else f"{provider_val}_{slug}_{secrets.token_hex(2)}"
        existing = {
            "user_id": uid,
            "email": email,
            "name": clean_name,
            "role": "admin" if is_admin else "student",
            "department": "Portal Admin" if is_admin else ("Google Sign-In" if provider_val == "google" else "Email OTP"),
            "authProvider": provider_val,
            "avatar": profile_pic,
            "passwordHash": "",
        }
        _persist_user(existing)
    else:
        changed = False
        target_role = "admin" if is_admin else "student"
        if existing.get("role") != target_role:
            existing["role"] = target_role
            changed = True
        if existing.get("authProvider") != provider_val:
            existing["authProvider"] = provider_val
            changed = True
        if not existing.get("name") and clean_name:
            existing["name"] = clean_name
            changed = True
        elif parsed.get("sub") and clean_name and existing.get("name") != clean_name and not existing.get("profileCustomized"):
            existing["name"] = clean_name
            changed = True
        if profile_pic and not existing.get("avatar"):
            existing["avatar"] = profile_pic
            changed = True
        if changed:
            _persist_user(existing)

    return build_session_response(existing, extra={"otp_verified": True})


def _validate_profile_avatar(raw_avatar: Optional[str]) -> Optional[str]:
    if raw_avatar is None or str(raw_avatar).strip() == "":
        return None
    val = str(raw_avatar).strip()
    if val.startswith("https://") and len(val) <= 400 and not re.search(r"[\r\n<>\"'\\s]", val):
        return val
    m = re.match(r"^data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$", val, re.IGNORECASE)
    if not m:
        raise ValueError("Profile photo must be a PNG, JPEG, or WebP image (SVG and scripts are blocked).")
    if len(val) > 320_000:
        raise ValueError("Profile photo is too large (max ~240 KB after compression).")
    try:
        raw_bytes = base64.b64decode(m.group(2), validate=True)
    except Exception:
        raise ValueError("Invalid base64 image payload.")
    if len(raw_bytes) < 12 or len(raw_bytes) > 250_000:
        raise ValueError("Profile photo size out of allowed bounds.")
    fmt = m.group(1).lower()
    if fmt == "png" and not raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("Uploaded PNG signature does not match a valid PNG image.")
    if fmt in {"jpg", "jpeg"} and not raw_bytes.startswith(b"\xff\xd8\xff"):
        raise ValueError("Uploaded JPEG signature does not match a valid JPEG image.")
    if fmt == "webp" and not (raw_bytes.startswith(b"RIFF") and raw_bytes[8:12] == b"WEBP"):
        raise ValueError("Uploaded WebP signature does not match a valid WebP image.")
    return f"data:image/{'jpeg' if fmt == 'jpg' else fmt};base64,{m.group(2)}"


def get_user_profile_dict(decoded_user: Dict[str, Any]) -> Dict[str, Any]:
    uid = str(decoded_user.get("user_id") or "")
    email = str(decoded_user.get("email") or "").lower()
    rec = _find_user(user_id=uid, email=email)
    base = {k: v for k, v in decoded_user.items() if k != "exp"}
    if rec:
        base.update({
            "name": rec.get("name") or base.get("name") or "",
            "phone": rec.get("phone") or "",
            "department": rec.get("department") or base.get("department") or "Analytics",
            "avatar": rec.get("avatar") if rec.get("avatar") is not None else base.get("avatar"),
            "role": _normalize_role_for_user(rec),
        })
    return base


def update_user_profile(
    decoded_user: Dict[str, Any],
    name: Optional[str] = None,
    phone: Optional[str] = None,
    department: Optional[str] = None,
    avatar: Optional[str] = "__KEEP__",
) -> Dict[str, Any]:
    uid = str(decoded_user.get("user_id") or "").strip()
    if not uid:
        raise PermissionError("Invalid authenticated user.")

    email = str(decoded_user.get("email") or "").strip().lower()
    rec = _find_user(user_id=uid, email=email)
    if not rec:
        rec = {
            "user_id": uid,
            "email": email,
            "name": decoded_user.get("name") or "Portal User",
            "role": _normalize_role_for_user(decoded_user),
            "department": decoded_user.get("department") or "Analytics",
            "authProvider": decoded_user.get("authProvider") or "local",
            "avatar": decoded_user.get("avatar"),
            "passwordHash": "",
            "phone": decoded_user.get("phone") or "",
        }

    if name is not None:
        clean_name = re.sub(r"[<>\r\n]", "", str(name).strip())[:64]
        if len(clean_name) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        rec["name"] = clean_name
        rec["profileCustomized"] = True

    if phone is not None:
        clean_phone = re.sub(r"[\s()\-]", "", str(phone).strip())
        if clean_phone and not re.match(r"^\+?[0-9]{7,15}$", clean_phone):
            raise ValueError("Enter a valid phone number (7-15 digits, optional leading +).")
        rec["phone"] = clean_phone

    if department is not None:
        clean_dept = re.sub(r"[<>\r\n]", "", str(department).strip())[:48]
        if clean_dept:
            rec["department"] = clean_dept

    if avatar != "__KEEP__":
        rec["avatar"] = _validate_profile_avatar(avatar)

    rec["role"] = _normalize_role_for_user(rec)
    _persist_user(rec)
    return build_session_response(rec, extra={"profile_updated": True})
