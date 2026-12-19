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


@pytest.mark.parametrize("renamed_fname,csv_body", [
    # Student CSV renamed to misleading non-student filename (must ACCEPT from content)
    (
        "sales_2026_final.csv",
        "\n".join(["study_hours,attendance,prev_score,final_score"] + [f"{(i % 6) + 1},{70 + i},{60 + i},{65 + i}" for i in range(15)]),
    ),
    # Real Kaggle-style column abbreviations renamed to unrelated filename
    (
        "weather_report.csv",
        "\n".join(["sub1,sub2,sub3,sem1"] + [f"{70 + i},{65 + i},{80 - i},{75}" for i in range(15)]),
    ),
    # Generic headers (c1,c2,c3,c4) with Pass/Fail + score values inside rows
    (
        "random_xyz.csv",
        "\n".join(["c1,c2,c3,c4"] + [f"{100 + i},{35 + i * 4},{30 + i * 4},{'Fail' if i < 6 else 'Pass'}" for i in range(15)]),
    ),
    # Generic headers with academic letter grades (A+, B, C, D, F) inside rows
    (
        "invoice_dump.csv",
        "\n".join(["id,v1,v2,cat"] + [f"{i + 1},{40 + i * 4},{35 + i * 4},{['F', 'D', 'C', 'B', 'A+'][i % 5]}" for i in range(15)]),
    ),
    # Generic headers with academic degree levels & subject names inside rows
    (
        "myfile_001.csv",
        "\n".join(["a,b,c,d"] + [f"{i + 1},{['Mathematics', 'Physics', 'Chemistry'][i % 3]},{['B.Tech', 'BCA', 'MBA'][i % 3]},{55 + i * 2}" for i in range(15)]),
    ),
    # Generic headers with Dropout/Graduate/Enrolled status values
    (
        "temp_export.csv",
        "\n".join(["x1,x2,x3,label"] + [f"{i + 1},{50 + i * 2},{60 + i},{['Dropout', 'Enrolled', 'Graduate'][i % 3]}" for i in range(15)]),
    ),
])
def test_renamed_student_datasets_accepted_by_csv_content(renamed_fname, csv_body):
    tok = _mint_user("val_u2", "valu2@gmail.com")
    client = TestClient(vercel_api)
    res = client.post(
        "/api/ml/dataset/upload",
        headers={"Authorization": f"Bearer {tok}", "X-Workspace-Id": "ws_val_renamed"},
        files={"file": (renamed_fname, csv_body.encode("utf-8"), "text/csv")},
    )
    assert res.status_code == 200, f"{renamed_fname} should be accepted from CSV content, got {res.status_code}: {res.text}"
    assert res.json().get("success") is True


@pytest.mark.parametrize("misleading_fname,csv_body", [
    # Non-student sales data disguised with student filename
    (
        "student_performance.csv",
        "\n".join(["order_id,product,customer,unit_price,quantity,revenue,profit"] + [f"{i},Widget,Alice,19.5,3,58.5,12.0" for i in range(15)]),
    ),
    # Generic headers hiding currency sales values
    (
        "final_marks.csv",
        "\n".join(["c1,c2,c3,c4"] + [f"{i},Widget,$19.50,{10 + i}" for i in range(15)]),
    ),
    # Generic headers hiding weather values
    (
        "exam_scores_2026.csv",
        "\n".join(["c1,c2,c3,c4"] + [f"{i},{['Sunny', 'Rainy', 'Cloudy'][i % 3]},{22 + i},65" for i in range(15)]),
    ),
    # Generic headers hiding medical diagnoses
    (
        "student_grades.csv",
        "\n".join(["a,b,c,d"] + [f"{i},{['Benign', 'Malignant'][i % 2]},{120 + i},{80 + i}" for i in range(15)]),
    ),
    # Generic headers hiding movie genres
    (
        "academic_data.csv",
        "\n".join(["a,b,c,d"] + [f"{i},{['Action', 'Comedy', 'Thriller', 'Drama'][i % 4]},{100 + i},{250 + i}" for i in range(15)]),
    ),
    # Software QA Pass/Fail logs must NOT pass as student marks
    (
        "student_results.csv",
        "\n".join(["a,b,c,d"] + [f"{i},{['timeout', 'endpoint', '500'][i % 3]},{200 + i},{'Pass' if i % 2 == 0 else 'Fail'}" for i in range(15)]),
    ),
])
def test_disguised_non_student_datasets_rejected_by_csv_content(misleading_fname, csv_body):
    tok = _mint_user("val_u3", "valu3@gmail.com")
    client = TestClient(vercel_api)
    res = client.post(
        "/api/ml/dataset/upload",
        headers={"Authorization": f"Bearer {tok}", "X-Workspace-Id": "ws_val_disguised"},
        files={"file": (misleading_fname, csv_body.encode("utf-8"), "text/csv")},
    )
    assert res.status_code == 400, f"{misleading_fname} should be rejected from CSV content, got {res.status_code}: {res.text}"
    assert res.json().get("error") == INVALID_STUDENT_DATASET_MSG


def test_workspace_sync_also_rejects_non_student_custom_csv():
    tok = _mint_user("val_u4", "valu4@gmail.com")
    client = TestClient(vercel_api)
    csv_text = "\n".join(["order_id,product,revenue,profit"] + [f"{i},Widget,58.5,12.0" for i in range(15)])
    res = client.post(
        "/api/ml/workspace/sync",
        headers={"Authorization": f"Bearer {tok}", "X-Workspace-Id": "ws_val_sync"},
        json={
            "dataset_id": "custom_evil_sales",
            "filename": "student_marks.csv",
            "csv_text": csv_text,
        },
    )
    assert res.status_code == 400, f"Expected 400 from sync, got {res.status_code}: {res.text}"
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


def test_academic_stage_prediction_preserves_g1_g2_and_zero_values(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_dir = tmp_path / "database"
    db_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(config, "DATABASE_DIR", db_dir)
    monkeypatch.setattr(config, "DATABASE_PATH", db_dir / "predictions.db")
    monkeypatch.setattr(database_manager.neon_db, "is_enabled", lambda: False)
    monkeypatch.setattr(telemetry_service.neon_db, "is_enabled", lambda: False)

    tok = _mint_user("acad_u1", "acad1@gmail.com")
    client = TestClient(vercel_api)
    hdrs = {"Authorization": f"Bearer {tok}", "X-Workspace-Id": "ws_acad_1"}
    sw = client.post("/api/ml/cohort/switch", json={"dataset_id": "Mathematics"}, headers=hdrs).json()["data"]
    dh = {**hdrs, "X-Dataset-Id": sw["active_dataset_id"], "X-Dataset-Version": sw["dataset_version"]}

    base_inputs = {
        "school": "GP", "sex": "F", "age": 16, "address": "U", "famsize": "GT3", "Pstatus": "T",
        "Medu": 2, "Fedu": 2, "Mjob": "other", "Fjob": "other", "reason": "course", "guardian": "mother",
        "traveltime": 1, "studytime": 2, "failures": 0, "schoolsup": "no", "famsup": "yes", "paid": "no",
        "activities": "yes", "nursery": "yes", "higher": "yes", "internet": "yes", "romantic": "no",
        "famrel": 4, "freetime": 3, "goout": 3, "Dalc": 1, "Walc": 1, "health": 4, "absences": 4,
    }

    # academic_stage with G1/G2 must return 200 (not 500 KeyError)
    r_ok = client.post(
        "/api/predictions",
        json={"student_id": "ACAD-1", "mode": "academic_stage", "cohort": "Mathematics", "inputs": {**base_inputs, "G1": 11, "G2": 12}},
        headers=dh,
    )
    assert r_ok.status_code == 200, r_ok.text
    assert r_ok.json()["success"] is True

    # G1=0, G2=0 must be accepted cleanly
    r_zero = client.post(
        "/api/predictions",
        json={"student_id": "ACAD-0", "mode": "academic_stage", "cohort": "Mathematics", "inputs": {**base_inputs, "G1": 0, "G2": 0}},
        headers=dh,
    )
    assert r_zero.status_code == 200, r_zero.text

    # Missing G1/G2 in academic_stage must return clean 400 (never 500 KeyError)
    r_miss = client.post(
        "/api/predictions",
        json={"student_id": "ACAD-MISS", "mode": "academic_stage", "cohort": "Mathematics", "inputs": base_inputs},
        headers=dh,
    )
    assert r_miss.status_code == 400, r_miss.text

    # Switching back to early_warning without G1/G2 also returns 200
    r_ew = client.post(
        "/api/predictions",
        json={"student_id": "EW-1", "mode": "early_warning", "cohort": "Mathematics", "inputs": base_inputs},
        headers=dh,
    )
    assert r_ew.status_code == 200, r_ew.text


def test_random_sync_live_train_and_load_return_dataset_version(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_dir = tmp_path / "database"
    db_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(config, "DATABASE_DIR", db_dir)
    monkeypatch.setattr(config, "DATABASE_PATH", db_dir / "predictions.db")
    monkeypatch.setattr(database_manager.neon_db, "is_enabled", lambda: False)
    monkeypatch.setattr(telemetry_service.neon_db, "is_enabled", lambda: False)

    tok = _mint_user("sync_u1", "sync1@gmail.com")
    client = TestClient(vercel_api)
    hdrs = {"Authorization": f"Bearer {tok}", "X-Workspace-Id": "ws_sync_ver"}

    # Start on Mathematics
    sw = client.post("/api/ml/cohort/switch", json={"dataset_id": "Mathematics"}, headers=hdrs).json()["data"]
    dh = {**hdrs, "X-Dataset-Id": sw["active_dataset_id"], "X-Dataset-Version": sw["dataset_version"]}

    # Random dataset switch must return matching dataset_version
    rnd = client.post("/api/ml/dataset/random", json={"scope": "kaggle", "run_live": False}, headers=dh)
    assert rnd.status_code == 200, rnd.text
    rnd_data = rnd.json()["data"]
    assert rnd_data.get("dataset_version") == f"preset:{rnd_data['active_dataset_id']}"

    dh_rnd = {**hdrs, "X-Dataset-Id": rnd_data["active_dataset_id"], "X-Dataset-Version": rnd_data["dataset_version"]}
    assert client.get("/api/ml/state", headers=dh_rnd).status_code == 200

    # Preset workspace sync without csv_text must return dataset_version (not just version)
    sy = client.post("/api/ml/workspace/sync", json={"dataset_id": "Portuguese"}, headers=hdrs)
    assert sy.status_code == 200, sy.text
    sy_data = sy.json()["data"]
    assert sy_data.get("dataset_version") == "preset:Portuguese"

    # Live train must return active_dataset_id & dataset_version
    lt = client.post(
        "/api/ml/models/live-train",
        json={"algorithm": "logistic_regression", "mode": "early_warning"},
        headers={**hdrs, "X-Dataset-Id": "Portuguese", "X-Dataset-Version": "preset:Portuguese"},
    )
    assert lt.status_code == 200, lt.text
    lt_data = lt.json()["data"]
    assert lt_data.get("active_dataset_id") == "Portuguese"
    assert lt_data.get("dataset_version") == "preset:Portuguese"

    # Loading that saved model from another active dataset returns Portuguese + preset:Portuguese
    ld = client.post("/api/ml/models/load", json={"dataset_id": "Portuguese"}, headers=dh)
    assert ld.status_code == 200, ld.text
    ld_data = ld.json()["data"]
    assert ld_data.get("active_dataset_id") == "Portuguese"
    assert ld_data.get("dataset_version") == "preset:Portuguese"
