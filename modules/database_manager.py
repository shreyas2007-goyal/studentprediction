"""
Dual-Backend Database Manager for persisting and auditing student risk predictions.
Uses Neon Serverless PostgreSQL automatically when DATABASE_URL is configured
(Vercel production & preview), falling back cleanly to local SQLite offline.
"""
from typing import Any, Dict, Optional, Set
import json
import sqlite3
import threading
from datetime import datetime
import config
from modules import neon_db

_SQLITE_INIT_LOCK = threading.Lock()
_SQLITE_INIT_PATHS: Set[str] = set()

_PG_PRED_DDL = [
    """
    CREATE TABLE IF NOT EXISTS predictions_history (
        id SERIAL PRIMARY KEY,
        timestamp TEXT NOT NULL,
        student_ref_id TEXT NOT NULL,
        prediction_mode TEXT NOT NULL,
        predicted_grade DOUBLE PRECISION NOT NULL,
        predicted_pass INTEGER NOT NULL,
        fail_probability DOUBLE PRECISION NOT NULL,
        risk_category TEXT NOT NULL,
        model_used TEXT NOT NULL,
        input_features_json TEXT,
        owner_user_id TEXT NOT NULL DEFAULT ''
    )
    """,
    "ALTER TABLE predictions_history ADD COLUMN IF NOT EXISTS owner_user_id TEXT NOT NULL DEFAULT ''",
    "CREATE INDEX IF NOT EXISTS idx_pg_student_ref ON predictions_history(student_ref_id)",
    "CREATE INDEX IF NOT EXISTS idx_pg_risk_category ON predictions_history(risk_category)",
    "CREATE INDEX IF NOT EXISTS idx_pg_pred_owner ON predictions_history(owner_user_id)",
]

_PRED_COLUMNS = [
    "id",
    "timestamp",
    "student_ref_id",
    "prediction_mode",
    "predicted_grade",
    "predicted_pass",
    "fail_probability",
    "risk_category",
    "model_used",
    "input_features_json",
    "owner_user_id",
]


def get_db_connection() -> sqlite3.Connection:
    """Creates a connection to the SQLite database and ensures the schema is initialized safely."""
    config.DATABASE_DIR.mkdir(parents=True, exist_ok=True)
    db_str = str(config.DATABASE_PATH)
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
                init_db(conn)
                _SQLITE_INIT_PATHS.add(db_str)
    return conn


def init_db(conn: sqlite3.Connection):
    """Initializes the predictions table and applies non-destructive ownership migration."""
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS predictions_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            student_ref_id TEXT NOT NULL,
            prediction_mode TEXT NOT NULL,
            predicted_grade REAL NOT NULL,
            predicted_pass INTEGER NOT NULL,
            fail_probability REAL NOT NULL,
            risk_category TEXT NOT NULL,
            model_used TEXT NOT NULL,
            input_features_json TEXT,
            owner_user_id TEXT NOT NULL DEFAULT ''
        )
    """)
    cols = {row[1] for row in cursor.execute("PRAGMA table_info(predictions_history)").fetchall()}
    if "owner_user_id" not in cols:
        cursor.execute("ALTER TABLE predictions_history ADD COLUMN owner_user_id TEXT NOT NULL DEFAULT ''")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_student_ref ON predictions_history(student_ref_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_risk_category ON predictions_history(risk_category)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_pred_owner ON predictions_history(owner_user_id)")
    conn.commit()


def save_prediction(
    student_ref_id: str,
    prediction_mode: str,
    predicted_grade: float,
    predicted_pass: bool,
    fail_probability: float,
    risk_category: str,
    model_used: str,
    input_features: Dict[str, Any],
    owner_user_id: str = "",
) -> int:
    """Saves an individual prediction record into Neon Postgres (if configured) or SQLite."""
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    features_json = json.dumps(input_features)
    pass_int = 1 if predicted_pass else 0
    clean_owner = str(owner_user_id or "").strip()[:64]

    if neon_db.is_enabled():
        neon_db.ensure_schema("predictions", _PG_PRED_DDL)
        row = neon_db.query_one(
            """
            INSERT INTO predictions_history (
                timestamp, student_ref_id, prediction_mode, predicted_grade,
                predicted_pass, fail_probability, risk_category, model_used,
                input_features_json, owner_user_id
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            RETURNING id
            """,
            (
                now_str,
                student_ref_id,
                prediction_mode,
                float(predicted_grade),
                pass_int,
                float(fail_probability),
                risk_category,
                model_used,
                features_json,
                clean_owner,
            ),
        )
        return int(row["id"]) if row and row.get("id") is not None else 0

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO predictions_history (
                timestamp, student_ref_id, prediction_mode, predicted_grade,
                predicted_pass, fail_probability, risk_category, model_used,
                input_features_json, owner_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                now_str,
                student_ref_id,
                prediction_mode,
                predicted_grade,
                pass_int,
                fail_probability,
                risk_category,
                model_used,
                features_json,
                clean_owner,
            ),
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


def get_all_predictions(
    search_query: Optional[str] = None,
    risk_filter: Optional[str] = None,
    owner_user_id: Optional[str] = None,
    is_admin: bool = False,
):
    """Retrieves prediction history scoped strictly to owner_user_id unless caller is verified admin."""
    import pandas as pd

    enforce_owner = owner_user_id is not None and not is_admin
    clean_owner = str(owner_user_id or "").strip()[:64]
    if enforce_owner and not clean_owner:
        return pd.DataFrame(columns=_PRED_COLUMNS)

    if neon_db.is_enabled():
        neon_db.ensure_schema("predictions", _PG_PRED_DDL)
        clauses = ["1=1"]
        params = []
        if enforce_owner:
            params.append(clean_owner)
            clauses.append(f"owner_user_id = ${len(params)}")
        if search_query:
            params.append(f"%{search_query.strip()}%")
            clauses.append(f"student_ref_id ILIKE ${len(params)}")
        if risk_filter and risk_filter != "All":
            params.append(risk_filter)
            clauses.append(f"risk_category = ${len(params)}")
        sql = f"SELECT * FROM predictions_history WHERE {' AND '.join(clauses)} ORDER BY id DESC"
        rows = neon_db.query_all(sql, params)
        return pd.DataFrame(rows, columns=_PRED_COLUMNS) if not rows else pd.DataFrame(rows)

    conn = get_db_connection()
    try:
        query = "SELECT * FROM predictions_history WHERE 1=1"
        params = []

        if enforce_owner:
            query += " AND owner_user_id = ?"
            params.append(clean_owner)

        if search_query:
            query += " AND student_ref_id LIKE ?"
            params.append(f"%{search_query.strip()}%")

        if risk_filter and risk_filter != "All":
            query += " AND risk_category = ?"
            params.append(risk_filter)

        query += " ORDER BY id DESC"

        return pd.read_sql_query(query, conn, params=params)
    finally:
        conn.close()


def count_predictions(owner_user_id: Optional[str] = None, is_admin: bool = False) -> int:
    """Fast count of saved predictions scoped to owner_user_id unless admin, without importing pandas."""
    enforce_owner = owner_user_id is not None and not is_admin
    clean_owner = str(owner_user_id or "").strip()[:64]
    if enforce_owner and not clean_owner:
        return 0

    if neon_db.is_enabled():
        neon_db.ensure_schema("predictions", _PG_PRED_DDL)
        if enforce_owner:
            row = neon_db.query_one("SELECT COUNT(*)::int AS cnt FROM predictions_history WHERE owner_user_id = $1", [clean_owner])
        else:
            row = neon_db.query_one("SELECT COUNT(*)::int AS cnt FROM predictions_history", [])
        return int(row["cnt"]) if row and row.get("cnt") is not None else 0

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        if enforce_owner:
            row = cursor.execute("SELECT COUNT(*) FROM predictions_history WHERE owner_user_id = ?", (clean_owner,)).fetchone()
        else:
            row = cursor.execute("SELECT COUNT(*) FROM predictions_history").fetchone()
        return int(row[0]) if row else 0
    finally:
        conn.close()


def delete_prediction(record_id: int, owner_user_id: Optional[str] = None, is_admin: bool = False) -> bool:
    """Deletes a specific prediction record strictly owned by owner_user_id (or any record if admin)."""
    enforce_owner = owner_user_id is not None and not is_admin
    clean_owner = str(owner_user_id or "").strip()[:64]
    if enforce_owner and not clean_owner:
        return False

    if neon_db.is_enabled():
        neon_db.ensure_schema("predictions", _PG_PRED_DDL)
        if enforce_owner:
            return neon_db.execute_write(
                "DELETE FROM predictions_history WHERE id = $1 AND owner_user_id = $2",
                [int(record_id), clean_owner],
            ) > 0
        return neon_db.execute_write("DELETE FROM predictions_history WHERE id = $1", [int(record_id)]) > 0

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        if enforce_owner:
            cursor.execute("DELETE FROM predictions_history WHERE id = ? AND owner_user_id = ?", (record_id, clean_owner))
        else:
            cursor.execute("DELETE FROM predictions_history WHERE id = ?", (record_id,))
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


def clear_all_predictions(owner_user_id: Optional[str] = None, is_admin: bool = False) -> int:
    """Clears prediction records owned by owner_user_id (or all records strictly for verified admin)."""
    enforce_owner = owner_user_id is not None and not is_admin
    clean_owner = str(owner_user_id or "").strip()[:64]
    if enforce_owner and not clean_owner:
        return 0

    if neon_db.is_enabled():
        neon_db.ensure_schema("predictions", _PG_PRED_DDL)
        if enforce_owner:
            return neon_db.execute_write("DELETE FROM predictions_history WHERE owner_user_id = $1", [clean_owner])
        return neon_db.execute_write("DELETE FROM predictions_history")

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        if enforce_owner:
            cursor.execute("DELETE FROM predictions_history WHERE owner_user_id = ?", (clean_owner,))
        else:
            cursor.execute("DELETE FROM predictions_history")
        count = cursor.rowcount
        conn.commit()
        return count
    finally:
        conn.close()
