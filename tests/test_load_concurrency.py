"""
Multi-User Concurrency, Thread-Safety & Workspace Isolation Stress Tests.
Simulates simultaneous authenticated users signing in, updating profiles,
switching/uploading distinct datasets, training ML models, rendering charts/dendrograms,
and persisting predictions under concurrent load.
"""
import base64
import binascii
import concurrent.futures
import struct
import threading
import zlib
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

import config
from api.index import app as vercel_api
from modules import auth_service, database_manager, telemetry_service
from modules.clustering import generate_dendrogram_figure


def _make_tiny_png_data_url() -> str:
    """Creates a minimal valid 1x1 PNG data URL passing strict magic-byte validation."""
    def _chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", binascii.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = _chunk(b"IHDR", struct.pack("!IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    idat = _chunk(b"IDAT", zlib.compress(b"\x00\x30\x60\xf0"))
    iend = _chunk(b"IEND", b"")
    raw = b"\x89PNG\r\n\x1a\n" + ihdr + idat + iend
    return "data:image/png;base64," + base64.b64encode(raw).decode("ascii")


@pytest.fixture
def isolated_load_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Isolates SQLite DBs, auth store, uploads, and saved models to tmp_path per test."""
    users_file = tmp_path / "users.json"
    oauth_file = tmp_path / "oauth.json"
    db_dir = tmp_path / "database"
    db_dir.mkdir(parents=True, exist_ok=True)
    pred_db = db_dir / "predictions.db"
    tel_db = db_dir / "telemetry.db"
    up_dir = tmp_path / "uploads"
    up_dir.mkdir(parents=True, exist_ok=True)
    models_dir = tmp_path / "trained_models"
    models_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(auth_service, "USERS_FILE", users_file)
    monkeypatch.setattr(auth_service, "OAUTH_CFG_FILE", oauth_file)
    monkeypatch.setattr(config, "DATABASE_DIR", db_dir)
    monkeypatch.setattr(config, "DATABASE_PATH", pred_db)
    monkeypatch.setattr(config, "UPLOADED_DATA_DIR", up_dir)
    monkeypatch.setattr(config, "TRAINED_MODELS_DIR", models_dir)
    monkeypatch.setattr(telemetry_service, "TELEMETRY_DB_PATH", tel_db)

    # Force clean SQLite mode locally without modifying external Neon state during unit load tests
    monkeypatch.setattr(auth_service.neon_db, "is_enabled", lambda: False)
    monkeypatch.setattr(database_manager.neon_db, "is_enabled", lambda: False)
    monkeypatch.setattr(telemetry_service.neon_db, "is_enabled", lambda: False)
    monkeypatch.setenv("ENABLE_PASSWORD_AUTH", "1")
    auth_service._OTP_SEND_WINDOW.clear()
    auth_service._OTP_VERIFY_ATTEMPTS.clear()
    auth_service._USED_OTP_CHALLENGES.clear()
    auth_service._REVOKED_TOKENS.clear()

    yield tmp_path


def test_concurrent_multi_user_otp_login_and_profile_updates(isolated_load_env):
    """24 users sign in via OTP and update name/phone/avatar simultaneously without lost writes."""
    client = TestClient(vercel_api)
    n_users = 24
    captured_otps = {}
    cap_lock = threading.Lock()
    png_avatar = _make_tiny_png_data_url()

    def fake_send_otp(recipient_email: str, otp_code: str, recipient_name: str):
        with cap_lock:
            captured_otps[recipient_email.lower()] = otp_code

    def run_user(idx: int):
        email = f"loaduser{idx}@gmail.com"
        ws_id = f"ws_load_auth_{idx}"
        hdrs = {
            "X-Workspace-Id": ws_id,
            "X-Forwarded-For": f"198.51.100.{idx + 1}",
            "x-sp-visitor-id": f"vis_{idx}",
            "x-sp-session-id": f"sess_{idx}",
        }
        r1 = client.post(
            "/api/auth/google/send-otp",
            json={"email": email, "name": f"Load User {idx}"},
            headers=hdrs,
        )
        assert r1.status_code == 200, r1.text
        challenge = r1.json()["challenge_token"]
        with cap_lock:
            otp = captured_otps[email]

        r2 = client.post(
            "/api/auth/google/verify-otp",
            json={"challenge_token": challenge, "otp": otp},
            headers=hdrs,
        )
        assert r2.status_code == 200, r2.text
        tok = r2.json()["token"]

        auth_hdrs = {**hdrs, "Authorization": f"Bearer {tok}"}
        expected_name = f"Verified Student {idx}"
        expected_phone = f"+91980000{idx:04d}"
        r3 = client.put(
            "/api/auth/profile",
            json={
                "name": expected_name,
                "phone": expected_phone,
                "department": f"Dept-{idx % 4}",
                "avatar": png_avatar,
            },
            headers=auth_hdrs,
        )
        assert r3.status_code == 200, r3.text
        prof_data = r3.json()["user"]
        assert prof_data["name"] == expected_name
        assert prof_data["phone"] == expected_phone
        assert prof_data["avatar"] == png_avatar

        r4 = client.get("/api/auth/profile", headers=auth_hdrs)
        assert r4.status_code == 200, r4.text
        got = r4.json()["user"]
        assert got["name"] == expected_name
        assert got["phone"] == expected_phone
        assert got["avatar"] == png_avatar
        return idx

    with patch("modules.auth_service._send_otp_email", side_effect=fake_send_otp):
        with patch.dict("os.environ", {"SMTP_USER": "test@gmail.com", "SMTP_PASS": "test-pass"}, clear=False):
            with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
                results = list(pool.map(run_user, range(n_users)))

    assert len(results) == n_users
    saved_users = auth_service._load_users()
    assert len(saved_users) == n_users


def test_concurrent_multi_user_workspace_isolation_and_ml_load(isolated_load_env):
    """20 concurrent users run isolated datasets, uploads, ML training, charts, dendrograms & DB saves."""
    client = TestClient(vercel_api)
    n_users = 20
    tokens = []
    for i in range(n_users):
        r = client.post(
            "/api/auth/register",
            json={
                "user_id": f"ml_load_u{i}",
                "email": f"ml.load.{i}@university.edu",
                "name": f"ML User {i}",
                "password": "LoadTestPass#2026",
                "department": "Data Science",
            },
        )
        assert r.status_code in (200, 201), r.text
        tokens.append(r.json()["token"])

    def user_ml_journey(idx: int):
        ws_id = f"ws_ml_iso_{idx}"
        auth_hdrs = {
            "Authorization": f"Bearer {tokens[idx]}",
            "X-Workspace-Id": ws_id,
            "x-sp-visitor-id": f"vis_ml_{idx}",
            "x-sp-session-id": f"sess_ml_{idx}",
        }

        if idx % 3 == 0:
            # Custom uploaded CSV unique to this user
            rows = ["study_hours,attendance,prev_score,final_score"]
            for r_i in range(40):
                sh = (r_i % 6) + 1
                att = 70 + (r_i % 25)
                prev = 45 + (r_i % 45)
                final = round(min(100.0, 20.0 + sh * 4.5 + att * 0.3 + prev * 0.4 + (idx % 5)), 1)
                rows.append(f"{sh},{att},{prev},{final}")
            csv_bytes = "\n".join(rows).encode("utf-8")
            ds_label = f"CustomUser_{idx}"
            up = client.post(
                "/api/ml/dataset/upload",
                files={"file": (f"custom_{idx}.csv", csv_bytes, "text/csv")},
                data={"dataset_name": ds_label},
                headers=auth_hdrs,
            )
            assert up.status_code == 200, f"Upload failed for {idx}: {up.text}"
            ds_meta = up.json()["data"]
            assert ds_meta["dataset"]["name"] == ds_label
            ds_hdrs = {
                **auth_hdrs,
                "X-Dataset-Id": ds_meta["dataset"]["id"],
                "X-Dataset-Version": ds_meta["dataset_version"],
            }
            expected_name = ds_label
        else:
            preset = "Portuguese" if idx % 2 == 0 else "Mathematics"
            sw = client.post(
                "/api/ml/cohort/switch",
                json={"dataset_id": preset},
                headers=auth_hdrs,
            )
            assert sw.status_code == 200, f"Switch failed for {idx}: {sw.text}"
            sw_data = sw.json()["data"]
            ds_hdrs = {
                **auth_hdrs,
                "X-Dataset-Id": sw_data["active_dataset_id"],
                "X-Dataset-Version": sw_data["dataset_version"],
            }
            expected_name = preset

        # Verify workspace isolation before and after ML calls
        st = client.get("/api/ml/state", headers=ds_hdrs)
        assert st.status_code == 200, st.text
        st_data = st.json()["data"]
        assert st_data["active_dataset_name"] == expected_name

        # Concurrent summary, EDA, chart, classification, and prediction save
        summ = client.get("/api/ml/dashboard-summary", headers=ds_hdrs)
        assert summ.status_code == 200, summ.text

        eda = client.get("/api/ml/eda", headers=ds_hdrs)
        assert eda.status_code == 200, eda.text

        chart = client.post(
            "/api/ml/charts/generate",
            json={"chart_type": "summary_poster", "img_format": "png"},
            headers=ds_hdrs,
        )
        assert chart.status_code == 200, chart.text
        assert chart.json()["data"]["image_base64"]

        clf = client.post(
            "/api/ml/classification/train",
            json={"mode": "early_warning"},
            headers=ds_hdrs,
        )
        assert clf.status_code == 200, clf.text

        pred_inputs = {f["name"]: f["default"] for f in st_data["input_schema"]}
        pred = client.post(
            "/api/predictions",
            json={
                "student_id": f"STU_LOAD_{idx}",
                "student_name": f"Load Student {idx}",
                "mode": "early_warning",
                "cohort": expected_name,
                "inputs": pred_inputs,
            },
            headers=ds_hdrs,
        )
        assert pred.status_code == 200, f"Predict failed for {idx}: {pred.text}"

        # Confirm active dataset did not bleed into another user's dataset
        st_after = client.get("/api/ml/state", headers=ds_hdrs)
        assert st_after.status_code == 200
        assert st_after.json()["data"]["active_dataset_name"] == expected_name
        return idx

    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        done = list(pool.map(user_ml_journey, range(n_users)))

    assert len(done) == n_users
    all_preds = database_manager.get_all_predictions()
    assert len(all_preds) == n_users


def test_concurrent_dendrogram_generation_thread_safe():
    """Verifies OO Matplotlib dendrogram rendering has no pyplot global figure race under concurrent load."""
    import pandas as pd
    import numpy as np

    rng = np.random.default_rng(42)
    df = pd.DataFrame({
        "studytime": rng.integers(1, 5, size=50),
        "failures": rng.integers(0, 3, size=50),
        "absences": rng.integers(0, 20, size=50),
        "famrel": rng.integers(1, 6, size=50),
        "freetime": rng.integers(1, 6, size=50),
        "G1": rng.integers(5, 19, size=50),
        "G2": rng.integers(5, 19, size=50),
    })

    def render_one(_: int) -> bytes:
        png_bytes = generate_dendrogram_figure(df, sample_size=40)
        assert png_bytes.startswith(b"\x89PNG\r\n\x1a\n")
        return png_bytes

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        outs = list(pool.map(render_one, range(16)))
    assert len(outs) == 16
