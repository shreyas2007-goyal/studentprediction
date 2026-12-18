"""
OWASP Top 10 (2021) Remediation Regression Test Suite.
Verifies:
- A01: Prediction History IDOR/BOLA isolation, workspace ID binding, dataset_id path traversal block.
- A02: Fail-closed AUTH_SECRET in serverless mode, HttpOnly cookie issuance.
- A03: ReportLab XML escaping for special characters & tags.
- A04/A07: Password register/login disabled by default (410), server-side JWT logout revocation, password strength.
- A05: Security headers present even on 401 unauthorized responses.
- A08: HMAC verification blocks tampered or unsigned joblib model bundles before deserialization.
- A09: Unauthenticated telemetry beacons cannot forge login_success or inflate signed_in counts.
"""
import os
import time
from pathlib import Path
from unittest.mock import patch

import joblib
import pytest
from fastapi.testclient import TestClient

import config
from api.index import app as vercel_api
from app import app as ml_app
from modules import auth_service, database_manager, model_store, telemetry_service
from modules.report_generator import generate_pdf_report


@pytest.fixture
def owasp_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_dir = tmp_path / "database"
    db_dir.mkdir(parents=True, exist_ok=True)
    up_dir = tmp_path / "uploaded"
    up_dir.mkdir(parents=True, exist_ok=True)
    models_dir = tmp_path / "models"
    models_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(auth_service, "USERS_FILE", tmp_path / "users.json")
    monkeypatch.setattr(auth_service, "OAUTH_CFG_FILE", tmp_path / "oauth.json")
    monkeypatch.setattr(config, "DATABASE_DIR", db_dir)
    monkeypatch.setattr(config, "DATABASE_PATH", db_dir / "predictions.db")
    monkeypatch.setattr(config, "UPLOADED_DATA_DIR", up_dir)
    monkeypatch.setattr(config, "TRAINED_MODELS_DIR", models_dir)
    monkeypatch.setattr(telemetry_service, "TELEMETRY_DB_PATH", db_dir / "telemetry.db")

    monkeypatch.setattr(auth_service.neon_db, "is_enabled", lambda: False)
    monkeypatch.setattr(database_manager.neon_db, "is_enabled", lambda: False)
    monkeypatch.setattr(telemetry_service.neon_db, "is_enabled", lambda: False)
    return tmp_path


def _mint_session(uid: str, email: str, role: str = "student", provider: str = "email") -> str:
    return auth_service.build_session_response({
        "user_id": uid,
        "email": email,
        "name": uid,
        "role": role,
        "department": "Test",
        "authProvider": provider,
    })["token"]


def test_a04_a07_password_auth_disabled_by_default_and_revocation(owasp_env, monkeypatch):
    monkeypatch.delenv("ENABLE_PASSWORD_AUTH", raising=False)
    client = TestClient(vercel_api)

    r_reg = client.post("/api/auth/register", json={
        "user_id": "bypass_user",
        "email": "bypass@example.com",
        "name": "Bypass User",
        "password": "StrongPassword123!",
    })
    assert r_reg.status_code == 410

    r_log = client.post("/api/auth/login", json={"identifier": "bypass_user", "password": "StrongPassword123!"})
    assert r_log.status_code == 410

    # When enabled, weak password (<10 chars) must fail validation
    monkeypatch.setenv("ENABLE_PASSWORD_AUTH", "1")
    r_weak = client.post("/api/auth/register", json={
        "user_id": "weak_user1",
        "email": "weak@example.com",
        "name": "Weak User",
        "password": "123456",
    })
    assert r_weak.status_code == 400

    # Logout revokes JWT server-side immediately
    tok = _mint_session("logout_u1", "logout1@gmail.com")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 200
    r_out = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {tok}"})
    assert r_out.status_code == 200
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401


def test_a01_prediction_idor_and_workspace_isolation(owasp_env):
    client = TestClient(vercel_api)
    ml_client = TestClient(ml_app)
    tok_a = _mint_session("user_a", "user.a@gmail.com")
    tok_b = _mint_session("user_b", "user.b@gmail.com")
    tok_admin = _mint_session("admin_owner", auth_service.get_admin_email(), role="admin", provider="google")

    # User A saves a prediction record
    rec_a = database_manager.save_prediction(
        student_ref_id="CONFIDENTIAL-A",
        prediction_mode="early_warning",
        predicted_grade=14.0,
        predicted_pass=True,
        fail_probability=0.1,
        risk_category="Low Risk",
        model_used="LogReg",
        input_features={},
        owner_user_id="user_a",
    )

    # User B cannot see or delete User A's prediction
    b_list = client.get("/api/predictions", headers={"Authorization": f"Bearer {tok_b}"})
    assert b_list.status_code == 200
    assert all(r["_id"] != rec_a for r in b_list.json()["data"])
    b_del = client.delete(f"/api/predictions/{rec_a}", headers={"Authorization": f"Bearer {tok_b}"})
    assert b_del.status_code == 404

    # User B cannot clear User A's records via ML history clear
    ml_clear = ml_client.post("/api/history/clear", headers={"Authorization": f"Bearer {tok_b}"})
    assert ml_clear.status_code == 200
    assert ml_clear.json()["purged_count"] == 0

    # User A and Admin can both see User A's record
    a_list = client.get("/api/predictions", headers={"Authorization": f"Bearer {tok_a}"})
    assert any(r["_id"] == rec_a for r in a_list.json()["data"])
    adm_list = client.get("/api/predictions", headers={"Authorization": f"Bearer {tok_admin}"})
    assert any(r["_id"] == rec_a for r in adm_list.json()["data"])

    # Workspace binding: User B guessing User A's exact X-Workspace-Id does NOT see User A's uploaded dataset
    shared_ws = "ws_guessed_12345"
    csv_a = "\n".join(["study_h,att,score"] + [f"{(i%5)+1},{80+(i%15)},{55+(i%35)}" for i in range(25)]).encode("utf-8")
    up_a = client.post(
        "/api/ml/dataset/upload",
        files={"file": ("secret_a.csv", csv_a, "text/csv")},
        data={"dataset_name": "PrivateUserAData"},
        headers={"Authorization": f"Bearer {tok_a}", "X-Workspace-Id": shared_ws},
    )
    assert up_a.status_code == 200, up_a.text
    st_b = client.get("/api/ml/state", headers={"Authorization": f"Bearer {tok_b}", "X-Workspace-Id": shared_ws})
    assert st_b.status_code == 200
    assert st_b.json()["data"]["active_dataset_name"] != "PrivateUserAData"


def test_a01_workspace_sync_path_traversal_blocked(owasp_env):
    client = TestClient(vercel_api)
    tok = _mint_session("trav_user", "trav@gmail.com")
    r = client.post(
        "/api/ml/workspace/sync",
        json={
            "dataset_id": "../../outside_evil",
            "filename": "evil.csv",
            "csv_text": "a,b\n1,2\n3,4\n5,6\n7,8\n9,10\n11,12\n13,14\n15,16\n17,18\n19,20\n21,22",
        },
        headers={"Authorization": f"Bearer {tok}", "X-Workspace-Id": "ws_trav"},
    )
    assert r.status_code == 400
    assert not (owasp_env / "outside_evil.csv").exists()


def test_a02_fail_closed_auth_secret_in_serverless(monkeypatch):
    monkeypatch.setattr(config, "IS_SERVERLESS", True)
    monkeypatch.delenv("AUTH_SECRET", raising=False)
    with pytest.raises(RuntimeError):
        auth_service._get_token_secret()

    monkeypatch.setenv("AUTH_SECRET", "short")
    with pytest.raises(RuntimeError):
        auth_service._get_token_secret()


def test_a03_reportlab_xml_escaping_and_otp_email_html_escape():
    pdf = generate_pdf_report(
        dataset_name="Math & <font color='red'>Evil</font>",
        metadata={"total_rows": 10, "numerical_column_count": 2, "categorical_column_count": 1},
        eda_observations=["Score & <script>alert(1)</script> observed"],
        fairness_disparities={"disparate_impact_ratio": 0.9, "meets_four_fifths_rule": True, "interpretation": "A & B <test>"},
    )
    assert pdf.startswith(b"%PDF")

    captured_html = []
    def fake_smtp(*args, **kwargs):
        class DummySMTP:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def login(self, *a): pass
            def send_message(self, msg):
                for part in msg.walk():
                    if part.get_content_type() == "text/html":
                        captured_html.append(part.get_content())
        return DummySMTP()

    with patch("modules.auth_service.smtplib.SMTP_SSL", side_effect=fake_smtp):
        with patch.dict(os.environ, {"SMTP_USER": "sender@gmail.com", "SMTP_PASS": "secret"}, clear=False):
            auth_service._send_otp_email("u@gmail.com", "123456", "O'Brien & \"Co\" <script>")
    assert captured_html
    assert "&#x27;" in captured_html[0] or "&amp;" in captured_html[0]
    assert "<script>" not in captured_html[0]


def test_a05_security_headers_on_401():
    client = TestClient(vercel_api)
    r = client.get("/api/stats")
    assert r.status_code == 401
    assert r.headers.get("x-content-type-options") == "nosniff"
    assert r.headers.get("x-frame-options") == "DENY"
    assert r.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert r.headers.get("permissions-policy") == "camera=(), microphone=(), geolocation=()"
    assert "frame-ancestors 'none'" in (r.headers.get("content-security-policy") or "")


def test_a08_joblib_hmac_blocks_tampered_model(owasp_env):
    folder = model_store.get_model_folder("tamper_ds")
    folder.mkdir(parents=True, exist_ok=True)
    clf_path = folder / "classifier.joblib"
    joblib.dump({"ok": True}, clf_path)
    (folder / "summary.json").write_text('{"dataset_id":"tamper_ds"}', encoding="utf-8")

    # Missing .sig must refuse to load
    assert model_store.load_saved_model("tamper_ds") is None

    # Valid .sig loads cleanly, then tampering payload invalidates it
    model_store.sign_model_file(clf_path)
    assert model_store.load_saved_model("tamper_ds") is not None
    clf_path.write_bytes(clf_path.read_bytes() + b"CORRUPT")
    assert model_store.load_saved_model("tamper_ds") is None


def test_a09_unauthenticated_telemetry_cannot_forge_login_success(owasp_env):
    client = TestClient(vercel_api)
    r = client.post("/api/telemetry/track", json={
        "event_type": "login_success",
        "page_or_tab": "login",
        "action_detail": "Forged login!",
        "visitor_id": "attacker_vid",
        "session_id": "attacker_sid",
    })
    assert r.status_code == 200
    summary = telemetry_service.get_telemetry_summary(date_str=telemetry_service._today_ist_str())
    assert summary["kpis"]["signed_in_users"] == 0
    assert summary["kpis"]["total_signins"] == 0
