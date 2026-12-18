"""
Stateless & Vercel-compatible Authentication helpers (PBKDF2/scrypt + HMAC-SHA256 + Google OAuth).
Matches the Node/Express /api/auth/* contract identically so both local MERN and Vercel Python runtime behave the same.
"""
import base64
import hashlib
import hmac
import json
import os
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional

import config

TOKEN_SECRET = (
    os.environ.get("AUTH_SECRET")
    or hashlib.sha256(b"analytics_portal_secret_2026").hexdigest()
)

USERS_FILE = (config.RUNTIME_DIR / "users.json") if config.IS_SERVERLESS else (config.BASE_DIR / "server" / "data" / "py_users.json")
OAUTH_CFG_FILE = (config.RUNTIME_DIR / "oauth_config.json") if config.IS_SERVERLESS else (config.BASE_DIR / "server" / "data" / "oauth_config.json")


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
    b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = _b64url_encode(hmac.new(TOKEN_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).digest())
    return f"{b64}.{sig}"


def verify_token(token: Optional[str]) -> Optional[Dict[str, Any]]:
    if not token or "." not in token:
        return None
    try:
        b64, sig = token.split(".", 1)
        expected_sig = _b64url_encode(hmac.new(TOKEN_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected_sig):
            return None
        parsed = json.loads(_b64url_decode(b64).decode("utf-8"))
        if parsed.get("exp") and time.time() * 1000 > float(parsed["exp"]):
            return None
        return parsed
    except Exception:
        return None


def _default_users() -> Dict[str, Dict[str, Any]]:
    return {
        "demo_user": {
            "user_id": "demo_user",
            "email": "demo@analyticsportal.local",
            "name": "Demo User",
            "role": "student",
            "department": "Analytics",
            "authProvider": "local",
            "avatar": None,
            "passwordHash": _hash_password("Demo@1234"),
        },
        "admin": {
            "user_id": "admin",
            "email": "admin@portal.local",
            "name": "Portal Admin",
            "role": "admin",
            "department": "Analytics",
            "authProvider": "local",
            "avatar": None,
            "passwordHash": _hash_password("admin123"),
        },
    }


def _load_users() -> Dict[str, Dict[str, Any]]:
    users = _default_users()
    if USERS_FILE.exists():
        try:
            saved = json.loads(USERS_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                users.update(saved)
        except Exception:
            pass
    return users


def _save_users(users: Dict[str, Dict[str, Any]]) -> None:
    try:
        USERS_FILE.parent.mkdir(parents=True, exist_ok=True)
        USERS_FILE.write_text(json.dumps(users, indent=2), encoding="utf-8")
    except OSError:
        pass


def get_google_client_id() -> Optional[str]:
    env_cid = os.environ.get("GOOGLE_CLIENT_ID") or os.environ.get("VITE_GOOGLE_CLIENT_ID")
    if env_cid and env_cid.strip():
        return env_cid.strip()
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
    try:
        OAUTH_CFG_FILE.parent.mkdir(parents=True, exist_ok=True)
        OAUTH_CFG_FILE.write_text(json.dumps({"clientId": clean}, indent=2), encoding="utf-8")
    except OSError:
        pass
    return clean


def build_session_response(user: Dict[str, Any], extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    payload = {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user["name"],
        "role": user.get("role", "student"),
        "department": user.get("department", "Analytics"),
        "authProvider": user.get("authProvider", "local"),
        "avatar": user.get("avatar"),
        "exp": int(time.time() * 1000) + 24 * 60 * 60 * 1000,
    }
    res: Dict[str, Any] = {
        "success": True,
        "token": sign_payload(payload),
        "user": {k: v for k, v in payload.items() if k != "exp"},
    }
    if extra:
        res.update(extra)
    return res


def authenticate_local(identifier: str, password: str) -> Optional[Dict[str, Any]]:
    clean = identifier.strip()
    users = _load_users()
    user = users.get(clean)
    if not user:
        for u in users.values():
            if u.get("email", "").lower() == clean.lower():
                user = u
                break
    if not user or not _verify_password(password, user.get("passwordHash", "")):
        return None
    return build_session_response(user)


def register_local(user_id: str, email: str, name: str, password: str, department: str = "Analytics") -> Dict[str, Any]:
    clean_id = user_id.strip()
    clean_email = email.strip().lower()
    users = _load_users()
    if clean_id in users:
        raise ValueError("User ID already exists.")
    for u in users.values():
        if u.get("email", "").lower() == clean_email:
            raise ValueError("Email already registered.")
    user = {
        "user_id": clean_id,
        "email": clean_email,
        "name": name.strip(),
        "role": "student",
        "department": department or "Analytics",
        "authProvider": "local",
        "avatar": None,
        "passwordHash": _hash_password(password),
    }
    users[clean_id] = user
    _save_users(users)
    return build_session_response(user)


def verify_google_credentials(id_token: Optional[str] = None, access_token: Optional[str] = None) -> Dict[str, Any]:
    expected_cid = get_google_client_id()
    if id_token:
        url = f"https://oauth2.googleapis.com/tokeninfo?id_token={urllib.parse.quote(id_token)}"
        with urllib.request.urlopen(url, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if expected_cid and data.get("aud") != expected_cid:
            raise PermissionError("Google token audience mismatch.")
        if not data.get("email") or str(data.get("email_verified")).lower() != "true":
            raise PermissionError("Google email is not verified.")
        profile = {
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
        profile = {
            "sub": str(data["sub"]),
            "email": str(data["email"]).lower(),
            "name": data.get("name") or str(data["email"]).split("@")[0],
            "picture": data.get("picture"),
        }
    else:
        raise ValueError("Google id_token or access_token is required.")

    users = _load_users()
    existing = next((u for u in users.values() if u.get("email", "").lower() == profile["email"]), None)
    if not existing:
        uid = f"google_{profile['sub'][-8:]}"
        existing = {
            "user_id": uid,
            "email": profile["email"],
            "name": profile["name"],
            "role": "student",
            "department": "Google Account",
            "authProvider": "google",
            "avatar": profile.get("picture"),
            "passwordHash": "",
        }
        users[uid] = existing
        _save_users(users)
    return build_session_response(existing)


def authenticate_google_sandbox(email: str, name: str) -> Dict[str, Any]:
    clean_email = email.strip().lower()
    clean_name = name.strip() or clean_email.split("@")[0].replace(".", " ").title() or "Google User"
    slug = re.sub(r"[^a-z0-9]", "", clean_email.split("@")[0])[:12] or "user"
    users = _load_users()
    existing = next((u for u in users.values() if u.get("email", "").lower() == clean_email), None)
    if not existing:
        uid = f"google_dev_{slug}"
        existing = {
            "user_id": uid,
            "email": clean_email,
            "name": clean_name,
            "role": "student",
            "department": "Google Sign-In",
            "authProvider": "google",
            "avatar": None,
            "passwordHash": "",
        }
        users[uid] = existing
        _save_users(users)
    elif name.strip() and existing.get("name") != clean_name:
        existing["name"] = clean_name
        _save_users(users)
    return build_session_response(existing, extra={"sandbox": True})
