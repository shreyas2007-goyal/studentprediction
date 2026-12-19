"""
Visitor, Device, Location, Sign-In, and Activity Telemetry Audit Service.
Records standard HTTP/Vercel Edge metadata (IP, city/region/country, OS, browser,
device type, screen/language/timezone) and authenticated user activity in SQLite,
and sends scheduled/manual HTML + CSV daily digest reports to the owner's email.

Security & Technical Notes:
- Hardware MAC addresses are NEVER accessible over HTTP/HTTPS or web browsers and are never fabricated.
- Sensitive credentials and secrets are never logged or returned.
- Telemetry summaries and digest triggers are strictly restricted to verified owner/admin users or Vercel Cron secret.
"""
import csv
import html
import io
import os
import re
import smtplib
import sqlite3
import ssl
import threading
import time
import urllib.parse
import urllib.request
import json
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from typing import Any, Dict, List, Optional, Set, Tuple

import config
from modules import auth_service, neon_db

TELEMETRY_DB_PATH = config.DATABASE_DIR / "telemetry.db"
IST_OFFSET = timedelta(hours=5, minutes=30)
IST_TZ = timezone(IST_OFFSET)

_PG_TELEMETRY_DDL = [
    """
    CREATE TABLE IF NOT EXISTS visitor_sessions (
        session_id TEXT PRIMARY KEY,
        visitor_id TEXT NOT NULL,
        ist_date TEXT NOT NULL,
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        ip_address TEXT NOT NULL,
        country TEXT,
        region TEXT,
        city TEXT,
        latitude TEXT,
        longitude TEXT,
        timezone TEXT,
        location_label TEXT,
        device_type TEXT,
        os_name TEXT,
        browser_name TEXT,
        user_agent TEXT,
        screen_resolution TEXT,
        language TEXT,
        client_timezone TEXT,
        platform_hint TEXT,
        signed_in INTEGER NOT NULL DEFAULT 0,
        user_id TEXT,
        user_name TEXT,
        user_email TEXT,
        auth_provider TEXT,
        login_count INTEGER NOT NULL DEFAULT 0,
        event_count INTEGER NOT NULL DEFAULT 0,
        last_action TEXT,
        last_path TEXT
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS activity_events (
        id SERIAL PRIMARY KEY,
        timestamp TEXT NOT NULL,
        ist_date TEXT NOT NULL,
        session_id TEXT NOT NULL,
        visitor_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        page_or_tab TEXT,
        action_detail TEXT,
        dataset_name TEXT,
        user_id TEXT,
        user_name TEXT,
        user_email TEXT,
        auth_provider TEXT,
        ip_address TEXT,
        location_label TEXT,
        device_summary TEXT
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS digest_runs (
        id SERIAL PRIMARY KEY,
        sent_at TEXT NOT NULL,
        ist_date TEXT NOT NULL,
        recipient TEXT NOT NULL,
        trigger_source TEXT NOT NULL,
        unique_visitors INTEGER NOT NULL DEFAULT 0,
        signed_in_users INTEGER NOT NULL DEFAULT 0,
        total_events INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_pg_vs_date ON visitor_sessions(ist_date)",
    "CREATE INDEX IF NOT EXISTS idx_pg_ae_date ON activity_events(ist_date)",
]

_ALLOWED_EVENT_TYPES = {
    "page_visit",
    "tab_view",
    "login_success",
    "login_failed",
    "register",
    "otp_requested",
    "logout",
    "dataset_switch",
    "dataset_upload",
    "ml_train",
    "prediction",
    "export",
}

_RATE_BUCKETS: Dict[str, List[float]] = {}
_RATE_LOCK = threading.Lock()
_SQLITE_INIT_LOCK = threading.Lock()
_SQLITE_INIT_PATHS: Set[str] = set()
_MAX_BEACON_PER_MIN = 90


def _ist_now() -> datetime:
    return datetime.now(IST_TZ)


def _today_ist_str() -> str:
    return _ist_now().strftime("%Y-%m-%d")


def _clean_text(val: Any, max_len: int = 160, default: str = "") -> str:
    s = re.sub(r"[\r\n\x00-\x1f<>]", " ", str(val or "")).strip()
    return s[:max_len] if s else default


def _get_conn() -> sqlite3.Connection:
    config.DATABASE_DIR.mkdir(parents=True, exist_ok=True)
    db_str = str(TELEMETRY_DB_PATH)
    conn = sqlite3.connect(db_str, timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=15000")
    if db_str not in _SQLITE_INIT_PATHS:
        with _SQLITE_INIT_LOCK:
            if db_str not in _SQLITE_INIT_PATHS:
                try:
                    conn.execute("PRAGMA journal_mode=WAL")
                except sqlite3.Error:
                    pass
                _init_tables(conn)
                _SQLITE_INIT_PATHS.add(db_str)
    return conn


def _init_tables(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS visitor_sessions (
            session_id TEXT PRIMARY KEY,
            visitor_id TEXT NOT NULL,
            ist_date TEXT NOT NULL,
            first_seen_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL,
            ip_address TEXT NOT NULL,
            country TEXT,
            region TEXT,
            city TEXT,
            latitude TEXT,
            longitude TEXT,
            timezone TEXT,
            location_label TEXT,
            device_type TEXT,
            os_name TEXT,
            browser_name TEXT,
            user_agent TEXT,
            screen_resolution TEXT,
            language TEXT,
            client_timezone TEXT,
            platform_hint TEXT,
            signed_in INTEGER NOT NULL DEFAULT 0,
            user_id TEXT,
            user_name TEXT,
            user_email TEXT,
            auth_provider TEXT,
            login_count INTEGER NOT NULL DEFAULT 0,
            event_count INTEGER NOT NULL DEFAULT 0,
            last_action TEXT,
            last_path TEXT
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS activity_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            ist_date TEXT NOT NULL,
            session_id TEXT NOT NULL,
            visitor_id TEXT NOT NULL,
            event_type TEXT NOT NULL,
            page_or_tab TEXT,
            action_detail TEXT,
            dataset_name TEXT,
            user_id TEXT,
            user_name TEXT,
            user_email TEXT,
            auth_provider TEXT,
            ip_address TEXT,
            location_label TEXT,
            device_summary TEXT
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS digest_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sent_at TEXT NOT NULL,
            ist_date TEXT NOT NULL,
            recipient TEXT NOT NULL,
            trigger_source TEXT NOT NULL,
            unique_visitors INTEGER NOT NULL DEFAULT 0,
            signed_in_users INTEGER NOT NULL DEFAULT 0,
            total_events INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL
        )
        """
    )
    cur.execute("CREATE INDEX IF NOT EXISTS idx_vs_date ON visitor_sessions(ist_date)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_vs_visitor ON visitor_sessions(visitor_id)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_ae_date ON activity_events(ist_date)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_ae_session ON activity_events(session_id)")
    conn.commit()


def _parse_user_agent(ua: str) -> Tuple[str, str, str]:
    ua_low = (ua or "").lower()
    if not ua:
        return "Unknown", "Unknown", "Unknown"

    if any(b in ua_low for b in ("bot", "crawler", "spider", "curl/", "python-urllib", "httpx", "vercel")):
        device_type = "API / Bot"
    elif any(m in ua_low for m in ("ipad", "tablet", "playbook", "silk")):
        device_type = "Tablet"
    elif any(m in ua_low for m in ("mobile", "iphone", "android")) and "tablet" not in ua_low:
        device_type = "Mobile"
    else:
        device_type = "Desktop"

    if "windows nt 10.0" in ua_low or "windows nt 11" in ua_low:
        os_name = "Windows 10/11"
    elif "windows" in ua_low:
        os_name = "Windows"
    elif "iphone" in ua_low or "ipad" in ua_low or "cpu os" in ua_low:
        os_name = "iOS / iPadOS"
    elif "android" in ua_low:
        m = re.search(r"android\s+([\d.]+)", ua_low)
        os_name = f"Android {m.group(1)}" if m else "Android"
    elif "mac os x" in ua_low or "macintosh" in ua_low:
        os_name = "macOS"
    elif "cros" in ua_low:
        os_name = "ChromeOS"
    elif "linux" in ua_low:
        os_name = "Linux"
    else:
        os_name = "Unknown OS"

    if "edg/" in ua_low or "edge/" in ua_low:
        browser = "Microsoft Edge"
    elif "opr/" in ua_low or "opera" in ua_low:
        browser = "Opera"
    elif "chrome/" in ua_low and "chromium" not in ua_low:
        browser = "Google Chrome"
    elif "firefox/" in ua_low:
        browser = "Mozilla Firefox"
    elif "safari/" in ua_low and "chrome" not in ua_low:
        browser = "Apple Safari"
    elif "python" in ua_low or "curl" in ua_low:
        browser = "CLI / API Client"
    else:
        browser = "Other Browser"

    return device_type, os_name, browser


def extract_request_context(
    headers: Dict[str, str],
    client_host: Optional[str] = None,
    client_meta: Optional[Dict[str, Any]] = None,
) -> Dict[str, str]:
    hdr = {str(k).lower(): str(v) for k, v in (headers or {}).items()}
    meta = client_meta if isinstance(client_meta, dict) else {}

    fwd = hdr.get("x-forwarded-for", "")
    ip_addr = fwd.split(",")[0].strip() if fwd else (hdr.get("x-real-ip") or client_host or "unknown").strip()
    ip_addr = _clean_text(ip_addr, 64, "unknown")

    city = _clean_text(urllib.parse.unquote(hdr.get("x-vercel-ip-city", "")), 64)
    region = _clean_text(urllib.parse.unquote(hdr.get("x-vercel-ip-country-region", "")), 64)
    country = _clean_text(urllib.parse.unquote(hdr.get("x-vercel-ip-country", "")), 32)
    lat = _clean_text(hdr.get("x-vercel-ip-latitude", ""), 24)
    lon = _clean_text(hdr.get("x-vercel-ip-longitude", ""), 24)
    edge_tz = _clean_text(hdr.get("x-vercel-ip-timezone", ""), 64)

    loc_parts = [p for p in (city, region, country) if p]
    if loc_parts:
        location_label = ", ".join(loc_parts)
    elif ip_addr in ("127.0.0.1", "::1", "localhost", "testclient"):
        location_label = "Localhost / Dev Environment"
    else:
        location_label = "Location unavailable (non-edge request)"

    ua = _clean_text(hdr.get("user-agent", ""), 280, "Unknown")
    device_type, os_name, browser_name = _parse_user_agent(ua)

    screen = _clean_text(meta.get("screen"), 32, "")
    lang = _clean_text(meta.get("language") or hdr.get("accept-language", "").split(",")[0], 24, "")
    client_tz = _clean_text(meta.get("timezone") or edge_tz, 64, "")
    platform_hint = _clean_text(meta.get("platform"), 48, "")

    return {
        "ip_address": ip_addr,
        "country": country,
        "region": region,
        "city": city,
        "latitude": lat,
        "longitude": lon,
        "timezone": edge_tz or client_tz,
        "location_label": location_label,
        "device_type": device_type,
        "os_name": os_name,
        "browser_name": browser_name,
        "user_agent": ua,
        "screen_resolution": screen,
        "language": lang,
        "client_timezone": client_tz,
        "platform_hint": platform_hint,
    }


def _check_rate_limit(ip_addr: str) -> bool:
    now = time.time()
    with _RATE_LOCK:
        bucket = [t for t in _RATE_BUCKETS.get(ip_addr, []) if now - t < 60]
        if len(bucket) >= _MAX_BEACON_PER_MIN:
            _RATE_BUCKETS[ip_addr] = bucket
            return False
        bucket.append(now)
        _RATE_BUCKETS[ip_addr] = bucket
        return True


def record_event(
    *,
    headers: Dict[str, str],
    client_host: Optional[str] = None,
    event_type: str = "page_visit",
    page_or_tab: str = "/",
    action_detail: str = "",
    dataset_name: str = "",
    session_id: Optional[str] = None,
    visitor_id: Optional[str] = None,
    user: Optional[Dict[str, Any]] = None,
    client_meta: Optional[Dict[str, Any]] = None,
    enforce_rate_limit: bool = False,
    trusted_server_event: bool = True,
) -> Dict[str, Any]:
    ctx = extract_request_context(headers, client_host=client_host, client_meta=client_meta)
    if enforce_rate_limit and not _check_rate_limit(ctx["ip_address"]):
        return {"recorded": False, "reason": "rate_limited"}

    if trusted_server_event:
        clean_evt = event_type if event_type in _ALLOWED_EVENT_TYPES else "tab_view"
    else:
        # Unauthenticated / client beacons may only log passive navigation events (prevents audit-log poisoning)
        clean_evt = event_type if event_type in {"page_visit", "tab_view"} else "tab_view"
    now_ist = _ist_now()
    now_str = now_ist.strftime("%Y-%m-%d %H:%M:%S IST")
    ist_date = now_ist.strftime("%Y-%m-%d")

    clean_vid = re.sub(r"[^A-Za-z0-9_-]", "", str(visitor_id or ""))[:48]
    if not clean_vid:
        clean_vid = f"v_{ctx['ip_address'].replace(':', '_').replace('.', '_')[:24]}"
    clean_sid = re.sub(r"[^A-Za-z0-9_-]", "", str(session_id or ""))[:48] or f"{clean_vid}_{ist_date}"

    clean_tab = _clean_text(page_or_tab, 80, "/")
    clean_detail = _clean_text(action_detail, 240, clean_evt)
    clean_ds = _clean_text(dataset_name, 80, "")

    uid = _clean_text(user.get("user_id"), 64) if user else ""
    uname = _clean_text(user.get("name"), 80) if user else ""
    uemail = _clean_text(user.get("email"), 120) if user else ""
    uprov = _clean_text(user.get("authProvider"), 32) if user else ""
    is_login_evt = 1 if (user or (trusted_server_event and clean_evt in {"login_success", "register"})) else 0
    login_inc = 1 if (trusted_server_event and clean_evt in {"login_success", "register"}) else 0

    dev_summary = f"{ctx['device_type']} · {ctx['os_name']} · {ctx['browser_name']}"
    if ctx["screen_resolution"]:
        dev_summary += f" ({ctx['screen_resolution']})"

    last_action_txt = f"{clean_evt}: {clean_detail}"[:200]
    if neon_db.is_enabled():
        neon_db.ensure_schema("telemetry", _PG_TELEMETRY_DDL)
        neon_db.execute_write(
            """
            INSERT INTO visitor_sessions (
                session_id, visitor_id, ist_date, first_seen_at, last_seen_at,
                ip_address, country, region, city, latitude, longitude, timezone,
                location_label, device_type, os_name, browser_name, user_agent,
                screen_resolution, language, client_timezone, platform_hint,
                signed_in, user_id, user_name, user_email, auth_provider,
                login_count, event_count, last_action, last_path
            ) VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
                $16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30
            )
            ON CONFLICT (session_id) DO UPDATE SET
                last_seen_at = EXCLUDED.last_seen_at,
                ip_address = EXCLUDED.ip_address,
                country = CASE WHEN EXCLUDED.country != '' THEN EXCLUDED.country ELSE visitor_sessions.country END,
                region = CASE WHEN EXCLUDED.region != '' THEN EXCLUDED.region ELSE visitor_sessions.region END,
                city = CASE WHEN EXCLUDED.city != '' THEN EXCLUDED.city ELSE visitor_sessions.city END,
                latitude = CASE WHEN EXCLUDED.latitude != '' THEN EXCLUDED.latitude ELSE visitor_sessions.latitude END,
                longitude = CASE WHEN EXCLUDED.longitude != '' THEN EXCLUDED.longitude ELSE visitor_sessions.longitude END,
                timezone = CASE WHEN EXCLUDED.timezone != '' THEN EXCLUDED.timezone ELSE visitor_sessions.timezone END,
                location_label = CASE WHEN EXCLUDED.location_label != 'Location unavailable (non-edge request)' THEN EXCLUDED.location_label ELSE visitor_sessions.location_label END,
                device_type = EXCLUDED.device_type,
                os_name = EXCLUDED.os_name,
                browser_name = EXCLUDED.browser_name,
                user_agent = EXCLUDED.user_agent,
                screen_resolution = CASE WHEN EXCLUDED.screen_resolution != '' THEN EXCLUDED.screen_resolution ELSE visitor_sessions.screen_resolution END,
                language = CASE WHEN EXCLUDED.language != '' THEN EXCLUDED.language ELSE visitor_sessions.language END,
                client_timezone = CASE WHEN EXCLUDED.client_timezone != '' THEN EXCLUDED.client_timezone ELSE visitor_sessions.client_timezone END,
                platform_hint = CASE WHEN EXCLUDED.platform_hint != '' THEN EXCLUDED.platform_hint ELSE visitor_sessions.platform_hint END,
                signed_in = GREATEST(visitor_sessions.signed_in, EXCLUDED.signed_in),
                user_id = CASE WHEN EXCLUDED.user_id != '' THEN EXCLUDED.user_id ELSE visitor_sessions.user_id END,
                user_name = CASE WHEN EXCLUDED.user_name != '' THEN EXCLUDED.user_name ELSE visitor_sessions.user_name END,
                user_email = CASE WHEN EXCLUDED.user_email != '' THEN EXCLUDED.user_email ELSE visitor_sessions.user_email END,
                auth_provider = CASE WHEN EXCLUDED.auth_provider != '' THEN EXCLUDED.auth_provider ELSE visitor_sessions.auth_provider END,
                login_count = visitor_sessions.login_count + EXCLUDED.login_count,
                event_count = visitor_sessions.event_count + 1,
                last_action = EXCLUDED.last_action,
                last_path = EXCLUDED.last_path
            """,
            (
                clean_sid,
                clean_vid,
                ist_date,
                now_str,
                now_str,
                ctx["ip_address"],
                ctx["country"],
                ctx["region"],
                ctx["city"],
                ctx["latitude"],
                ctx["longitude"],
                ctx["timezone"],
                ctx["location_label"],
                ctx["device_type"],
                ctx["os_name"],
                ctx["browser_name"],
                ctx["user_agent"],
                ctx["screen_resolution"],
                ctx["language"],
                ctx["client_timezone"],
                ctx["platform_hint"],
                is_login_evt,
                uid,
                uname,
                uemail,
                uprov,
                login_inc,
                1,
                last_action_txt,
                clean_tab,
            ),
        )
        neon_db.execute_write(
            """
            INSERT INTO activity_events (
                timestamp, ist_date, session_id, visitor_id, event_type,
                page_or_tab, action_detail, dataset_name,
                user_id, user_name, user_email, auth_provider,
                ip_address, location_label, device_summary
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
            """,
            (
                now_str,
                ist_date,
                clean_sid,
                clean_vid,
                clean_evt,
                clean_tab,
                clean_detail,
                clean_ds,
                uid,
                uname,
                uemail,
                uprov,
                ctx["ip_address"],
                ctx["location_label"],
                dev_summary,
            ),
        )
        return {
            "recorded": True,
            "session_id": clean_sid,
            "visitor_id": clean_vid,
            "ist_date": ist_date,
        }

    conn = _get_conn()
    try:
        cur = conn.cursor()
        cur.execute("SELECT * FROM visitor_sessions WHERE session_id = ?", (clean_sid,))
        existing = cur.fetchone()
        if existing:
            next_signed = 1 if (existing["signed_in"] or is_login_evt) else 0
            next_uid = uid or existing["user_id"] or ""
            next_uname = uname or existing["user_name"] or ""
            next_uemail = uemail or existing["user_email"] or ""
            next_uprov = uprov or existing["auth_provider"] or ""
            cur.execute(
                """
                UPDATE visitor_sessions SET
                    last_seen_at = ?,
                    ip_address = ?,
                    country = CASE WHEN ? != '' THEN ? ELSE country END,
                    region = CASE WHEN ? != '' THEN ? ELSE region END,
                    city = CASE WHEN ? != '' THEN ? ELSE city END,
                    latitude = CASE WHEN ? != '' THEN ? ELSE latitude END,
                    longitude = CASE WHEN ? != '' THEN ? ELSE longitude END,
                    timezone = CASE WHEN ? != '' THEN ? ELSE timezone END,
                    location_label = CASE WHEN ? != 'Location unavailable (non-edge request)' THEN ? ELSE location_label END,
                    device_type = ?,
                    os_name = ?,
                    browser_name = ?,
                    user_agent = ?,
                    screen_resolution = CASE WHEN ? != '' THEN ? ELSE screen_resolution END,
                    language = CASE WHEN ? != '' THEN ? ELSE language END,
                    client_timezone = CASE WHEN ? != '' THEN ? ELSE client_timezone END,
                    platform_hint = CASE WHEN ? != '' THEN ? ELSE platform_hint END,
                    signed_in = ?,
                    user_id = ?,
                    user_name = ?,
                    user_email = ?,
                    auth_provider = ?,
                    login_count = login_count + ?,
                    event_count = event_count + 1,
                    last_action = ?,
                    last_path = ?
                WHERE session_id = ?
                """,
                (
                    now_str,
                    ctx["ip_address"],
                    ctx["country"], ctx["country"],
                    ctx["region"], ctx["region"],
                    ctx["city"], ctx["city"],
                    ctx["latitude"], ctx["latitude"],
                    ctx["longitude"], ctx["longitude"],
                    ctx["timezone"], ctx["timezone"],
                    ctx["location_label"], ctx["location_label"],
                    ctx["device_type"],
                    ctx["os_name"],
                    ctx["browser_name"],
                    ctx["user_agent"],
                    ctx["screen_resolution"], ctx["screen_resolution"],
                    ctx["language"], ctx["language"],
                    ctx["client_timezone"], ctx["client_timezone"],
                    ctx["platform_hint"], ctx["platform_hint"],
                    next_signed,
                    next_uid,
                    next_uname,
                    next_uemail,
                    next_uprov,
                    login_inc,
                    f"{clean_evt}: {clean_detail}"[:200],
                    clean_tab,
                    clean_sid,
                ),
            )
        else:
            cur.execute(
                """
                INSERT INTO visitor_sessions (
                    session_id, visitor_id, ist_date, first_seen_at, last_seen_at,
                    ip_address, country, region, city, latitude, longitude, timezone,
                    location_label, device_type, os_name, browser_name, user_agent,
                    screen_resolution, language, client_timezone, platform_hint,
                    signed_in, user_id, user_name, user_email, auth_provider,
                    login_count, event_count, last_action, last_path
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    clean_sid,
                    clean_vid,
                    ist_date,
                    now_str,
                    now_str,
                    ctx["ip_address"],
                    ctx["country"],
                    ctx["region"],
                    ctx["city"],
                    ctx["latitude"],
                    ctx["longitude"],
                    ctx["timezone"],
                    ctx["location_label"],
                    ctx["device_type"],
                    ctx["os_name"],
                    ctx["browser_name"],
                    ctx["user_agent"],
                    ctx["screen_resolution"],
                    ctx["language"],
                    ctx["client_timezone"],
                    ctx["platform_hint"],
                    is_login_evt,
                    uid,
                    uname,
                    uemail,
                    uprov,
                    login_inc,
                    1,
                    f"{clean_evt}: {clean_detail}"[:200],
                    clean_tab,
                ),
            )

        cur.execute(
            """
            INSERT INTO activity_events (
                timestamp, ist_date, session_id, visitor_id, event_type,
                page_or_tab, action_detail, dataset_name,
                user_id, user_name, user_email, auth_provider,
                ip_address, location_label, device_summary
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                now_str,
                ist_date,
                clean_sid,
                clean_vid,
                clean_evt,
                clean_tab,
                clean_detail,
                clean_ds,
                uid,
                uname,
                uemail,
                uprov,
                ctx["ip_address"],
                ctx["location_label"],
                dev_summary,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "recorded": True,
        "session_id": clean_sid,
        "visitor_id": clean_vid,
        "ist_date": ist_date,
    }


def get_telemetry_summary(date_str: Optional[str] = None, limit: int = 120) -> Dict[str, Any]:
    raw_date = _clean_text(date_str, 16, _today_ist_str()) or _today_ist_str()
    all_dates = raw_date.lower() == "all"
    target_date = "all" if all_dates else raw_date
    use_neon = neon_db.is_enabled()
    if use_neon:
        neon_db.ensure_schema("telemetry", _PG_TELEMETRY_DDL)
        if all_dates:
            sessions = neon_db.query_all(
                "SELECT * FROM visitor_sessions ORDER BY last_seen_at DESC LIMIT $1",
                (limit,),
            )
            events = neon_db.query_all(
                "SELECT * FROM activity_events ORDER BY id DESC LIMIT $1",
                (limit * 2,),
            )
        else:
            sessions = neon_db.query_all(
                "SELECT * FROM visitor_sessions WHERE ist_date = $1 ORDER BY last_seen_at DESC LIMIT $2",
                (target_date, limit),
            )
            events = neon_db.query_all(
                "SELECT * FROM activity_events WHERE ist_date = $1 ORDER BY id DESC LIMIT $2",
                (target_date, limit * 2),
            )
        digests = neon_db.query_all("SELECT * FROM digest_runs ORDER BY id DESC LIMIT 20", [])
        storage_mode = "Neon Serverless PostgreSQL"
    else:
        conn = _get_conn()
        try:
            cur = conn.cursor()
            if all_dates:
                sessions = [
                    dict(r)
                    for r in cur.execute(
                        "SELECT * FROM visitor_sessions ORDER BY last_seen_at DESC LIMIT ?",
                        (limit,),
                    ).fetchall()
                ]
                events = [
                    dict(r)
                    for r in cur.execute(
                        "SELECT * FROM activity_events ORDER BY id DESC LIMIT ?",
                        (limit * 2,),
                    ).fetchall()
                ]
            else:
                sessions = [
                    dict(r)
                    for r in cur.execute(
                        "SELECT * FROM visitor_sessions WHERE ist_date = ? ORDER BY last_seen_at DESC LIMIT ?",
                        (target_date, limit),
                    ).fetchall()
                ]
                events = [
                    dict(r)
                    for r in cur.execute(
                        "SELECT * FROM activity_events WHERE ist_date = ? ORDER BY id DESC LIMIT ?",
                        (target_date, limit * 2),
                    ).fetchall()
                ]
            digests = [
                dict(r)
                for r in cur.execute(
                    "SELECT * FROM digest_runs ORDER BY id DESC LIMIT 20"
                ).fetchall()
            ]
        finally:
            conn.close()
        storage_mode = "Vercel /tmp Ephemeral SQLite (best-effort)" if config.IS_SERVERLESS else "Persistent Local SQLite"

    unique_visitors = len({s["visitor_id"] for s in sessions})
    signed_in_sessions = [s for s in sessions if s.get("signed_in")]
    unique_signed_in_users = len({(s.get("user_email") or s.get("user_id") or s["visitor_id"]) for s in signed_in_sessions})
    total_signins = sum(int(s.get("login_count") or 0) for s in sessions)
    if total_signins == 0 and signed_in_sessions:
        total_signins = len(signed_in_sessions)
    failed_logins = sum(1 for e in events if e.get("event_type") == "login_failed")

    device_breakdown: Dict[str, int] = {}
    location_breakdown: Dict[str, int] = {}
    tab_breakdown: Dict[str, int] = {}
    for s in sessions:
        dk = f"{s.get('device_type') or 'Unknown'} · {s.get('os_name') or 'Unknown'}"
        device_breakdown[dk] = device_breakdown.get(dk, 0) + 1
        lk = s.get("location_label") or "Unknown"
        location_breakdown[lk] = location_breakdown.get(lk, 0) + 1
    for e in events:
        if e.get("page_or_tab"):
            tk = str(e["page_or_tab"])
            tab_breakdown[tk] = tab_breakdown.get(tk, 0) + 1

    return {
        "ist_date": target_date,
        "admin_email": auth_service.get_admin_email(),
        "owner_email": auth_service.get_owner_email(),
        "storage_mode": storage_mode,
        "mac_notice": "Browser HTTPS sandboxes and Layer-3 routing strip hardware MAC addresses; IP, Edge Geo Location, OS, Browser, Device Type, Screen, Language, and Timezone are captured.",
        "kpis": {
            "visitors_checking_app": unique_visitors,
            "total_sessions": len(sessions),
            "signed_in_users": unique_signed_in_users,
            "total_signins": total_signins,
            "failed_logins": failed_logins,
            "tracked_actions": len(events),
        },
        "breakdowns": {
            "devices": [{"label": k, "count": v} for k, v in sorted(device_breakdown.items(), key=lambda x: -x[1])],
            "locations": [{"label": k, "count": v} for k, v in sorted(location_breakdown.items(), key=lambda x: -x[1])],
            "tabs": [{"label": k, "count": v} for k, v in sorted(tab_breakdown.items(), key=lambda x: -x[1])],
        },
        "sessions": sessions,
        "events": events,
        "digest_runs": digests,
    }


def export_telemetry_csv(date_str: Optional[str] = None) -> bytes:
    summary = get_telemetry_summary(date_str=date_str, limit=1000)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Timestamp",
        "Date (IST)",
        "Event Type",
        "Page / Tab",
        "Action Detail",
        "Dataset",
        "Signed-In User",
        "Email",
        "Auth Method",
        "IP Address",
        "Location",
        "Device / OS / Browser",
        "Session ID",
        "Visitor ID",
    ])
    for ev in summary["events"]:
        writer.writerow([
            ev.get("timestamp", ""),
            ev.get("ist_date", ""),
            ev.get("event_type", ""),
            ev.get("page_or_tab", ""),
            ev.get("action_detail", ""),
            ev.get("dataset_name", ""),
            ev.get("user_name") or ev.get("user_id") or "Guest (Not Signed In)",
            ev.get("user_email") or "",
            ev.get("auth_provider") or "",
            ev.get("ip_address") or "",
            ev.get("location_label") or "",
            ev.get("device_summary") or "",
            ev.get("session_id") or "",
            ev.get("visitor_id") or "",
        ])
    return buf.getvalue().encode("utf-8-sig")


def clear_telemetry_logs(date_str: Optional[str] = None) -> int:
    if neon_db.is_enabled():
        neon_db.ensure_schema("telemetry", _PG_TELEMETRY_DDL)
        if date_str:
            c1 = neon_db.execute_write("DELETE FROM activity_events WHERE ist_date = $1", [date_str])
            c2 = neon_db.execute_write("DELETE FROM visitor_sessions WHERE ist_date = $1", [date_str])
        else:
            c1 = neon_db.execute_write("DELETE FROM activity_events", [])
            c2 = neon_db.execute_write("DELETE FROM visitor_sessions", [])
        return int(c1 + c2)

    conn = _get_conn()
    try:
        cur = conn.cursor()
        if date_str:
            c1 = cur.execute("DELETE FROM activity_events WHERE ist_date = ?", (date_str,)).rowcount
            c2 = cur.execute("DELETE FROM visitor_sessions WHERE ist_date = ?", (date_str,)).rowcount
        else:
            c1 = cur.execute("DELETE FROM activity_events").rowcount
            c2 = cur.execute("DELETE FROM visitor_sessions").rowcount
        conn.commit()
        return int(c1 + c2)
    finally:
        conn.close()


def _send_email_with_csv(recipient: str, subject: str, html_body: str, text_body: str, csv_bytes: bytes, csv_filename: str) -> None:
    smtp_user = (os.environ.get("SMTP_USER") or "").strip()
    smtp_pass = (os.environ.get("SMTP_PASS") or "").strip()
    smtp_host = (os.environ.get("SMTP_HOST") or "smtp.gmail.com").strip()
    smtp_port = int(os.environ.get("SMTP_PORT") or 465)
    resend_key = (os.environ.get("RESEND_API_KEY") or "").strip()
    sender_from = (os.environ.get("SMTP_FROM") or smtp_user or "noreply@scholarpulse.app").strip()

    if smtp_user and smtp_pass:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = f"ScholarPulse Analytics <{sender_from}>"
        msg["To"] = recipient
        msg.set_content(text_body)
        msg.add_alternative(html_body, subtype="html")
        msg.add_attachment(csv_bytes, maintype="text", subtype="csv", filename=csv_filename)
        ctx = ssl.create_default_context()
        if smtp_port == 587:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=20) as server:
                server.ehlo()
                server.starttls(context=ctx)
                server.ehlo()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        else:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, context=ctx, timeout=20) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        return

    if resend_key:
        import base64
        payload = json.dumps({
            "from": sender_from,
            "to": [recipient],
            "subject": subject,
            "text": text_body,
            "html": html_body,
            "attachments": [{"filename": csv_filename, "content": base64.b64encode(csv_bytes).decode("ascii")}],
        }).encode("utf-8")
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=payload,
            headers={
                "Authorization": f"Bearer {resend_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            if resp.status >= 400:
                raise RuntimeError("Resend email delivery failed.")
        return

    raise auth_service.MailDeliveryNotConfiguredError(
        "Email delivery is not configured (SMTP_USER / SMTP_PASS or RESEND_API_KEY missing)."
    )


def send_daily_digest(date_str: Optional[str] = None, trigger_source: str = "manual") -> Dict[str, Any]:
    target_date = _clean_text(date_str, 16, _today_ist_str()) or _today_ist_str()
    recipient = auth_service.get_owner_email()
    summary = get_telemetry_summary(date_str=target_date, limit=250)
    kpis = summary["kpis"]
    sessions = summary["sessions"]
    events = summary["events"]

    esc = html.escape
    session_rows_html = ""
    for s in sessions[:60]:
        user_disp = (
            f"{esc(s.get('user_name') or s.get('user_id') or '')}<br><span style='color:#64748b;font-size:11px'>{esc(s.get('user_email') or '')}</span>"
            if s.get("signed_in")
            else "<span style='color:#94a3b8'>Guest (Login screen only)</span>"
        )
        dev_info = f"{esc(s.get('device_type') or '')} · {esc(s.get('os_name') or '')} · {esc(s.get('browser_name') or '')}"
        if s.get("screen_resolution"):
            dev_info += f"<br><span style='color:#64748b;font-size:11px'>Screen: {esc(s['screen_resolution'])} · TZ: {esc(s.get('client_timezone') or s.get('timezone') or '-')}</span>"
        session_rows_html += (
            "<tr>"
            f"<td style='padding:8px;border-bottom:1px solid #e5eaf3;'>{user_disp}</td>"
            f"<td style='padding:8px;border-bottom:1px solid #e5eaf3;'>{esc(s.get('auth_provider') or '-')}</td>"
            f"<td style='padding:8px;border-bottom:1px solid #e5eaf3;font-family:monospace;'>{esc(s.get('ip_address') or '-')}</td>"
            f"<td style='padding:8px;border-bottom:1px solid #e5eaf3;'>{esc(s.get('location_label') or '-')}</td>"
            f"<td style='padding:8px;border-bottom:1px solid #e5eaf3;'>{dev_info}</td>"
            f"<td style='padding:8px;border-bottom:1px solid #e5eaf3;'>{esc(s.get('last_action') or '-')}</td>"
            f"<td style='padding:8px;border-bottom:1px solid #e5eaf3;font-size:11px;'>{esc(s.get('last_seen_at') or '-')}</td>"
            "</tr>"
        )

    if not session_rows_html:
        session_rows_html = "<tr><td colspan='7' style='padding:12px;text-align:center;color:#64748b;'>No visitor sessions recorded in this runtime store for this date.</td></tr>"

    event_rows_html = ""
    for e in events[:80]:
        actor = esc(e.get("user_email") or e.get("user_name") or e.get("visitor_id") or "Guest")
        event_rows_html += (
            "<tr>"
            f"<td style='padding:6px 8px;border-bottom:1px solid #edf1f7;font-size:11px;'>{esc(e.get('timestamp') or '')}</td>"
            f"<td style='padding:6px 8px;border-bottom:1px solid #edf1f7;'>{actor}</td>"
            f"<td style='padding:6px 8px;border-bottom:1px solid #edf1f7;font-weight:bold;'>{esc(e.get('event_type') or '')}</td>"
            f"<td style='padding:6px 8px;border-bottom:1px solid #edf1f7;'>{esc(e.get('page_or_tab') or '')}</td>"
            f"<td style='padding:6px 8px;border-bottom:1px solid #edf1f7;'>{esc(e.get('action_detail') or '')}</td>"
            f"<td style='padding:6px 8px;border-bottom:1px solid #edf1f7;font-family:monospace;font-size:11px;'>{esc(e.get('ip_address') or '')}</td>"
            "</tr>"
        )

    if not event_rows_html:
        event_rows_html = "<tr><td colspan='6' style='padding:12px;text-align:center;color:#64748b;'>No detailed activity events captured in this container yet.</td></tr>"

    subject = f"ScholarPulse Daily Visitor & Sign-In Audit ({target_date}) — {kpis['signed_in_users']} Signed In / {kpis['visitors_checking_app']} Visitors"
    text_body = (
        f"ScholarPulse Analytics — Daily Visitor & Activity Report ({target_date})\n"
        f"Trigger: {trigger_source}\n"
        f"Storage: {summary['storage_mode']}\n\n"
        f"- Unique Visitors Checking App: {kpis['visitors_checking_app']}\n"
        f"- Total Sessions: {kpis['total_sessions']}\n"
        f"- Unique Signed-In Users: {kpis['signed_in_users']}\n"
        f"- Total Sign-Ins: {kpis['total_signins']}\n"
        f"- Failed Login Attempts: {kpis['failed_logins']}\n"
        f"- Tracked Activity Events: {kpis['tracked_actions']}\n\n"
        f"Note: {summary['mac_notice']}\n"
        "Full activity breakdown CSV is attached."
    )

    html_body = (
        "<div style='font-family:Arial,sans-serif;max-width:960px;margin:auto;padding:24px;color:#1d2433;background:#ffffff;border:1px solid #e5eaf3;border-radius:14px;'>"
        "<h2 style='margin:0 0 6px;color:#5267F2;'>ScholarPulse Analytics — Daily Visitor & Security Report</h2>"
        f"<p style='margin:0 0 18px;font-size:13px;color:#64748b;'>Date: <strong>{esc(target_date)}</strong> · Trigger: <strong>{esc(trigger_source)}</strong> · Store: {esc(summary['storage_mode'])}</p>"
        "<table style='width:100%;border-collapse:collapse;margin-bottom:20px;'><tr>"
        f"<td style='padding:12px;background:#eef0fe;border-radius:8px;text-align:center;'><div style='font-size:22px;font-weight:800;color:#5267F2;'>{kpis['visitors_checking_app']}</div><div style='font-size:11px;color:#525e75;'>Visitors Checking App</div></td>"
        "<td style='width:10px;'></td>"
        f"<td style='padding:12px;background:#eaf8f1;border-radius:8px;text-align:center;'><div style='font-size:22px;font-weight:800;color:#289e68;'>{kpis['signed_in_users']}</div><div style='font-size:11px;color:#525e75;'>Signed-In Users ({kpis['total_signins']} logins)</div></td>"
        "<td style='width:10px;'></td>"
        f"<td style='padding:12px;background:#fcefeb;border-radius:8px;text-align:center;'><div style='font-size:22px;font-weight:800;color:#d95344;'>{kpis['failed_logins']}</div><div style='font-size:11px;color:#525e75;'>Failed Login Attempts</div></td>"
        "<td style='width:10px;'></td>"
        f"<td style='padding:12px;background:#f4f6fa;border-radius:8px;text-align:center;'><div style='font-size:22px;font-weight:800;color:#1d2433;'>{kpis['tracked_actions']}</div><div style='font-size:11px;color:#525e75;'>Activity Events</div></td>"
        "</tr></table>"
        "<h3 style='margin:16px 0 8px;font-size:15px;'>Visitor Sessions, Locations, IPs & Devices</h3>"
        "<table style='width:100%;border-collapse:collapse;font-size:12px;'>"
        "<thead><tr style='background:#f4f6fa;text-align:left;'>"
        "<th style='padding:8px;'>User / Guest</th><th style='padding:8px;'>Auth</th><th style='padding:8px;'>IP Address</th>"
        "<th style='padding:8px;'>Location</th><th style='padding:8px;'>Device / OS / Browser</th><th style='padding:8px;'>Last Action</th><th style='padding:8px;'>Last Seen</th>"
        f"</tr></thead><tbody>{session_rows_html}</tbody></table>"
        "<h3 style='margin:22px 0 8px;font-size:15px;'>Recent Activity Timeline</h3>"
        "<table style='width:100%;border-collapse:collapse;font-size:12px;'>"
        "<thead><tr style='background:#f4f6fa;text-align:left;'>"
        "<th style='padding:8px;'>Time</th><th style='padding:8px;'>Actor</th><th style='padding:8px;'>Event</th>"
        "<th style='padding:8px;'>Tab / Route</th><th style='padding:8px;'>Details</th><th style='padding:8px;'>IP</th>"
        f"</tr></thead><tbody>{event_rows_html}</tbody></table>"
        f"<p style='margin-top:18px;font-size:11px;color:#64748b;'><strong>Technical Boundary:</strong> {esc(summary['mac_notice'])}</p>"
        "</div>"
    )

    csv_bytes = export_telemetry_csv(target_date)
    csv_name = f"scholarpulse_daily_audit_{target_date}.csv"

    status_str = "sent"
    try:
        _send_email_with_csv(recipient, subject, html_body, text_body, csv_bytes, csv_name)
    except Exception as exc:
        status_str = f"failed: {str(exc)[:120]}"
        _log_digest_run(target_date, recipient, trigger_source, kpis, status_str)
        raise

    _log_digest_run(target_date, recipient, trigger_source, kpis, status_str)
    return {
        "success": True,
        "recipient": recipient,
        "ist_date": target_date,
        "trigger_source": trigger_source,
        "kpis": kpis,
    }


def _log_digest_run(target_date: str, recipient: str, trigger_source: str, kpis: Dict[str, Any], status: str) -> None:
    params = (
        _ist_now().strftime("%Y-%m-%d %H:%M:%S IST"),
        target_date,
        recipient,
        _clean_text(trigger_source, 40, "manual"),
        int(kpis.get("visitors_checking_app") or 0),
        int(kpis.get("signed_in_users") or 0),
        int(kpis.get("tracked_actions") or 0),
        _clean_text(status, 180, "sent"),
    )
    if neon_db.is_enabled():
        neon_db.ensure_schema("telemetry", _PG_TELEMETRY_DDL)
        neon_db.execute_write(
            """
            INSERT INTO digest_runs (sent_at, ist_date, recipient, trigger_source, unique_visitors, signed_in_users, total_events, status)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            """,
            params,
        )
        return

    conn = _get_conn()
    try:
        conn.execute(
            """
            INSERT INTO digest_runs (sent_at, ist_date, recipient, trigger_source, unique_visitors, signed_in_users, total_events, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            params,
        )
        conn.commit()
    finally:
        conn.close()
