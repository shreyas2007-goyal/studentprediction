"""
Lightweight Neon Serverless PostgreSQL HTTP SQL Client (Zero Extra Dependencies).
Connects cleanly over HTTPS to Neon's built-in /sql endpoint using DATABASE_URL
or POSTGRES_URL injected by Vercel Marketplace. Falls back cleanly to SQLite
when no Neon Postgres connection string is configured.

Security Notes:
- Always uses $1, $2, ... parameterized queries (never string-interpolated SQL).
- Never exposes DATABASE_URL, credentials, or Neon connection headers in errors or logs.
"""
import hashlib
import json
import os
import threading
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

_SCHEMA_LOCK = threading.Lock()
_INITIALIZED_SCHEMAS: Set[Tuple[str, str]] = set()


def get_connection_string() -> Optional[str]:
    for key in ("DATABASE_URL", "POSTGRES_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING"):
        val = (os.environ.get(key) or "").strip()
        if not val:
            continue
        parsed = urllib.parse.urlparse(val)
        if parsed.scheme in {"postgres", "postgresql"} and parsed.hostname and "neon.tech" in parsed.hostname.lower():
            return val
    return None


def is_enabled() -> bool:
    return get_connection_string() is not None


def _endpoint_and_conn() -> Tuple[str, str]:
    conn_str = get_connection_string()
    if not conn_str:
        raise RuntimeError("Neon PostgreSQL connection URL is not configured.")
    parsed = urllib.parse.urlparse(conn_str)
    endpoint = f"https://{parsed.hostname}/sql"
    return endpoint, conn_str


def execute_sql(query: str, params: Optional[Sequence[Any]] = None, timeout: int = 15) -> Dict[str, Any]:
    endpoint, conn_str = _endpoint_and_conn()
    payload = json.dumps({
        "query": query,
        "params": list(params) if params is not None else [],
    }).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Neon-Connection-String": conn_str,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            parsed = json.loads(raw) if raw else {}
            return parsed if isinstance(parsed, dict) else {}
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="ignore")[:180]
        except Exception:
            pass
        raise RuntimeError(f"Neon SQL HTTP {exc.code}: {body}") from exc
    except Exception as exc:
        raise RuntimeError(f"Neon SQL request failed: {type(exc).__name__}") from exc


def query_all(query: str, params: Optional[Sequence[Any]] = None) -> List[Dict[str, Any]]:
    res = execute_sql(query, params)
    rows = res.get("rows")
    return rows if isinstance(rows, list) else []


def query_one(query: str, params: Optional[Sequence[Any]] = None) -> Optional[Dict[str, Any]]:
    rows = query_all(query, params)
    return rows[0] if rows else None


def execute_write(query: str, params: Optional[Sequence[Any]] = None) -> int:
    res = execute_sql(query, params)
    return int(res.get("rowCount") or 0)


def ensure_schema(namespace: str, ddl_statements: Sequence[str]) -> None:
    conn_str = get_connection_string()
    if not conn_str:
        return
    fp = hashlib.sha256(conn_str.encode("utf-8")).hexdigest()[:16]
    cache_key = (fp, namespace)
    if cache_key in _INITIALIZED_SCHEMAS:
        return
    with _SCHEMA_LOCK:
        if cache_key in _INITIALIZED_SCHEMAS:
            return
        for stmt in ddl_statements:
            execute_sql(stmt, [])
        _INITIALIZED_SCHEMAS.add(cache_key)
