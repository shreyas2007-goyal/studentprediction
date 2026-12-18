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
import http.client
import json
import os
import queue
import ssl
import threading
import urllib.parse
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

_SCHEMA_LOCK = threading.Lock()
_INITIALIZED_SCHEMAS: Set[Tuple[str, str]] = set()
_POOL_LOCK = threading.Lock()
_CONN_POOLS: Dict[Tuple[str, int], queue.LifoQueue] = {}
_SSL_CONTEXT = ssl.create_default_context()


def _get_host_pool(host: str, port: int = 443) -> queue.LifoQueue:
    key = (host, port)
    pool = _CONN_POOLS.get(key)
    if pool is None:
        with _POOL_LOCK:
            pool = _CONN_POOLS.get(key)
            if pool is None:
                pool = queue.LifoQueue(maxsize=16)
                _CONN_POOLS[key] = pool
    return pool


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


def _endpoint_and_conn() -> Tuple[str, str, int]:
    conn_str = get_connection_string()
    if not conn_str:
        raise RuntimeError("Neon PostgreSQL connection URL is not configured.")
    parsed = urllib.parse.urlparse(conn_str)
    host = parsed.hostname or ""
    port = int(parsed.port or 443)
    return host, conn_str, port


def execute_sql(query: str, params: Optional[Sequence[Any]] = None, timeout: int = 15) -> Dict[str, Any]:
    host, conn_str, port = _endpoint_and_conn()
    payload = json.dumps({
        "query": query,
        "params": list(params) if params is not None else [],
    }).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Neon-Connection-String": conn_str,
        "Connection": "keep-alive",
    }
    pool = _get_host_pool(host, port)

    last_exc: Optional[Exception] = None
    for attempt in range(2):
        conn: Optional[http.client.HTTPSConnection] = None
        from_pool = False
        try:
            try:
                conn = pool.get_nowait()
                from_pool = True
                conn.timeout = timeout
            except queue.Empty:
                conn = http.client.HTTPSConnection(host, port=port, timeout=timeout, context=_SSL_CONTEXT)

            conn.request("POST", "/sql", body=payload, headers=headers)
            resp = conn.getresponse()
            raw_bytes = resp.read()
            raw = raw_bytes.decode("utf-8", errors="replace") if raw_bytes else ""
            conn_hdr = (resp.getheader("connection") or "").lower()
            if resp.status >= 400:
                try:
                    pool.put_nowait(conn) if conn_hdr != "close" else conn.close()
                except Exception:
                    conn.close()
                raise RuntimeError(f"Neon SQL HTTP {resp.status}: {raw[:180]}")

            if conn_hdr == "close":
                conn.close()
            else:
                try:
                    pool.put_nowait(conn)
                except queue.Full:
                    conn.close()

            parsed = json.loads(raw) if raw else {}
            return parsed if isinstance(parsed, dict) else {}
        except RuntimeError:
            raise
        except (http.client.RemoteDisconnected, http.client.BadStatusLine, ConnectionError, OSError) as exc:
            last_exc = exc
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
            if from_pool and attempt == 0:
                continue
            raise RuntimeError(f"Neon SQL request failed: {type(exc).__name__}") from exc
        except Exception as exc:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
            raise RuntimeError(f"Neon SQL request failed: {type(exc).__name__}") from exc

    raise RuntimeError(f"Neon SQL request failed: {type(last_exc).__name__ if last_exc else 'ConnectionError'}")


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
