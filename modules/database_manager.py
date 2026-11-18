"""
SQLite Database Manager for persisting and auditing student risk predictions.
"""
from typing import Dict, Any, List, Optional
import sqlite3
import json
from datetime import datetime
import pandas as pd
import config


def get_db_connection() -> sqlite3.Connection:
    """Creates a connection to the SQLite database and ensures the schema is initialized."""
    config.DATABASE_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(config.DATABASE_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    init_db(conn)
    return conn


def init_db(conn: sqlite3.Connection):
    """Initializes the predictions table if not exists."""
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
            input_features_json TEXT
        )
    """)
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_student_ref ON predictions_history(student_ref_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_risk_category ON predictions_history(risk_category)")
    conn.commit()


def save_prediction(
    student_ref_id: str,
    prediction_mode: str,
    predicted_grade: float,
    predicted_pass: bool,
    fail_probability: float,
    risk_category: str,
    model_used: str,
    input_features: Dict[str, Any]
) -> int:
    """Saves an individual prediction record into the SQLite database."""
    conn = get_db_connection()
    cursor = conn.cursor()
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    features_json = json.dumps(input_features)
    
    cursor.execute("""
        INSERT INTO predictions_history (
            timestamp, student_ref_id, prediction_mode, predicted_grade,
            predicted_pass, fail_probability, risk_category, model_used, input_features_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        now_str,
        student_ref_id,
        prediction_mode,
        predicted_grade,
        1 if predicted_pass else 0,
        fail_probability,
        risk_category,
        model_used,
        features_json
    ))
    conn.commit()
    record_id = cursor.lastrowid
    conn.close()
    return record_id


def get_all_predictions(
    search_query: Optional[str] = None,
    risk_filter: Optional[str] = None
) -> pd.DataFrame:
    """Retrieves prediction history with optional search by reference ID and risk filter."""
    conn = get_db_connection()
    query = "SELECT * FROM predictions_history WHERE 1=1"
    params = []
    
    if search_query:
        query += " AND student_ref_id LIKE ?"
        params.append(f"%{search_query.strip()}%")
        
    if risk_filter and risk_filter != "All":
        query += " AND risk_category = ?"
        params.append(risk_filter)
        
    query += " ORDER BY id DESC"
    
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def delete_prediction(record_id: int) -> bool:
    """Deletes a specific prediction record by its primary ID."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM predictions_history WHERE id = ?", (record_id,))
    conn.commit()
    deleted = cursor.rowcount > 0
    conn.close()
    return deleted


def clear_all_predictions() -> int:
    """Clears all records from the predictions table."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM predictions_history")
    count = cursor.rowcount
    conn.commit()
    conn.close()
    return count
