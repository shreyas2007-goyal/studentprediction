"""
Tests for:
1. Student Performance Dataset domain validation (accepting all 8 preloaded + valid custom
   student datasets; rejecting unrelated sales/weather/finance/medical/HR/random CSVs with the exact alert message).
2. Optimized prediction caching, SVM speed capping, and CSV export integrity (including UTF-8 BOM & All-Dates telemetry).
"""
import os
import time
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

import config
from api.index import app as vercel_api
from modules import auth_service, database_manager, telemetry_service
from modules.data_loader import load_dataset
from modules.dataset_manager import (
    INVALID_STUDENT_DATASET_MSG,
    list_kaggle_datasets,
    load_registered_dataset,
    validate_student_performance_dataset,
)


def _mint_user(uid: str, email: str, role: str = "student", provider: str = "email") -> str:
    return auth_service.build_session_response({
        "user_id": uid,
        "email": email,
        "name": uid,
        "role": role,
        "department": "Testing",
        "authProvider": provider,
    })["token"]


def test_all_8_preloaded_datasets_pass_student_validation():
    for name in ("Mathematics", "Portuguese"):
        df, err = load_dataset(name)
        assert err is None and df is not None
        validate_student_performance_dataset(df, f"{name}.csv")

    kaggle_items = list_kaggle_datasets()
    assert len(kaggle_items) == 6
    for item in kaggle_items:
        df, _, err = load_registered_dataset(item["id"])
        assert err is None and df is not None
        validate_student_performance_dataset(df, item["filename"])


@pytest.mark.parametrize("header,sample_row", [
    ("study_hours,attendance,prev_score,final_score", "4,85,72,78"),
    ("roll_no,maths,physics,chemistry,total,result", "101,80,75,88,243,Pass"),
    ("student_id,midterm,quiz,assignment,gpa", "S1,18,9,10,3.6"),
    ("name,marks,percentage,passed", "Asha,410,82,1"),
    ("study_h,att,score", "3,80,70"),
])
def test_valid_custom_student_datasets_accepted(header, sample_row):
    rows = [header] + [sample_row for _ in range(15)]
    df = pd.read_csv(pd.io.common.StringIO("\n".join(rows)))
    validate_student_performance_dataset(df, "valid_students.csv")


@pytest.mark.parametrize("fname,header,sample_row", [
    ("sales.csv", "order_id,product,customer,unit_price,quantity,revenue,profit", "1,Widget,Alice,19.5,3,58.5,12.0"),
    ("weather.csv", "date,city,temperature,humidity,wind_speed,rainfall", "2026-01-01,Delhi,18,65,12,0"),
    ("stocks.csv", "date,ticker,open,high,low,close,volume", "2026-01-01,AAPL,180,185,179,184,10000"),
    ("houses.csv", "house_id,bedrooms,bathrooms,sqft,lot_area,price", "1,3,2,1800,4500,350000"),
    ("employees.csv", "employee_id,department,salary,overtime,attrition", "E1,Ops,75000,10,No"),
    ("medical.csv", "patient_id,blood_pressure,glucose,insulin,bmi,diagnosis", "P1,120,95,80,24.1,0"),
    ("movies.csv", "title,director,genre,budget,box_office,imdb_score", "Film,Dir,Drama,100,250,7.5"),
    ("random.csv", "col_a,col_b,col_c,value", "1,2,3,4"),
])
def test_non_student_datasets_rejected_with_exact_alert(fname, header, sample_row):
    tok = _mint_user("val_u1", "valu1@gmail.com")
    client = TestClient(vercel_api)
    csv_bytes = ("\n".join([header] + [sample_row for _ in range(15)])).encode("utf-8")
    res = client.post(
        "/api/ml/dataset/upload",
        headers={"Authorization": f"Bearer {tok}", "X-Workspace-Id": "ws_val_test"},
        files={"file": (fname, csv_bytes, "text/csv")},
    )
    assert res.status_code == 400, f"{fname} should be rejected, got {res.status_code}: {res.text}"
    assert res.json().get("error") == INVALID_STUDENT_DATASET_MSG


def test_csv_exports_utf8_bom_and_telemetry_all_dates(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_dir = tmp_path / "database"
    db_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(config, "DATABASE_DIR", db_dir)
    monkeypatch.setattr(config, "DATABASE_PATH", db_dir / "predictions.db")
    monkeypatch.setattr(telemetry_service, "TELEMETRY_DB_PATH", db_dir / "telemetry.db")
    monkeypatch.setattr(database_manager.neon_db, "is_enabled", lambda: False)
    monkeypatch.setattr(telemetry_service.neon_db, "is_enabled", lambda: False)

    uid = "csv_owner_1"
    tok = _mint_user(uid, "csv1@gmail.com")
    admin_tok = _mint_user("admin_csv", auth_service.get_admin_email(), role="admin", provider="google")
    client = TestClient(vercel_api)

    database_manager.save_prediction(
        student_ref_id="STU-CSV-99",
        prediction_mode="early_warning",
        predicted_grade=15.5,
        predicted_pass=True,
        fail_probability=0.08,
        risk_category="Low Risk",
        model_used="logistic_regression",
        input_features={"studytime": 4},
        owner_user_id=uid,
    )
    r_hist = client.get("/api/ml/export/history-csv", headers={"Authorization": f"Bearer {tok}"})
    assert r_hist.status_code == 200
    assert r_hist.content.startswith(b"\xef\xbb\xbf")
    text = r_hist.content.decode("utf-8-sig")
    assert "STU-CSV-99" in text
    assert len(text.strip().splitlines()) == 2

    telemetry_service.record_event(
        headers={"User-Agent": "TestBrowser"},
        event_type="page_visit",
        page_or_tab="/",
        action_detail="Visited portal",
        visitor_id="v_all_1",
        session_id="s_all_1",
    )
    r_tel = client.get("/api/telemetry/export?date=all", headers={"Authorization": f"Bearer {admin_tok}"})
    assert r_tel.status_code == 200
    assert r_tel.content.startswith(b"\xef\xbb\xbf")
    assert "Visited portal" in r_tel.content.decode("utf-8-sig")


def test_prediction_cache_and_fast_svm_on_large_dataset(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_dir = tmp_path / "database"
    db_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(config, "DATABASE_DIR", db_dir)
    monkeypatch.setattr(config, "DATABASE_PATH", db_dir / "predictions.db")
    monkeypatch.setattr(database_manager.neon_db, "is_enabled", lambda: False)
    monkeypatch.setattr(telemetry_service.neon_db, "is_enabled", lambda: False)

    tok = _mint_user("spd_u1", "spd1@gmail.com")
    client = TestClient(vercel_api)
    hdrs = {"Authorization": f"Bearer {tok}", "X-Workspace-Id": "ws_spd_1"}
    sw = client.post("/api/ml/cohort/switch", json={"dataset_id": "kaggle_Student_Performance"}, headers=hdrs).json()["data"]
    dh = {**hdrs, "X-Dataset-Id": sw["active_dataset_id"], "X-Dataset-Version": sw["dataset_version"]}
    st = client.get("/api/ml/state", headers=dh).json()["data"]
    feats = {f["name"]: f["default"] for f in st["input_schema"]}

    t0 = time.perf_counter()
    p1 = client.post("/api/predictions", json={"student_id": "SPD1", "mode": "early_warning", "cohort": "Student_Performance", "inputs": feats}, headers=dh)
    assert p1.status_code == 200
    t1 = time.perf_counter()
    p2 = client.post("/api/predictions", json={"student_id": "SPD2", "mode": "early_warning", "cohort": "Student_Performance", "inputs": feats}, headers=dh)
    assert p2.status_code == 200
    t2 = time.perf_counter()
    assert (t2 - t1) < 2.0

    t3 = time.perf_counter()
    clf = client.post("/api/ml/classification/train", json={"algorithm": "svm", "mode": "early_warning", "class_weight": "none"}, headers=dh)
    assert clf.status_code == 200
    assert (time.perf_counter() - t3) < 8.0
