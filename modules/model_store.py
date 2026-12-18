"""
Persistent Live-Trained Model Store saving trained Scikit-Learn Joblib bundles
and evaluation summaries inside D:/IBMMMMMMMMMMM/Trained_Models/<dataset_id>/.
"""
import contextvars
import hashlib
import hmac
import json
import re
import shutil
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, List, Optional
import joblib
import config

CURRENT_MODEL_WS_ID: contextvars.ContextVar[str] = contextvars.ContextVar("model_ws_id", default="default")


def _compute_file_hmac(path: Path) -> str:
    from modules import auth_service
    secret = auth_service._get_token_secret().encode("utf-8")
    h = hmac.new(secret, digestmod=hashlib.sha256)
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def sign_model_file(path: Path) -> None:
    sig_path = path.with_suffix(path.suffix + ".sig")
    sig_path.write_text(_compute_file_hmac(path), encoding="ascii")


def verify_model_file(path: Path) -> bool:
    sig_path = path.with_suffix(path.suffix + ".sig")
    if not path.exists() or not sig_path.exists():
        return False
    try:
        expected = sig_path.read_text(encoding="ascii").strip()
        actual = _compute_file_hmac(path)
        return bool(expected) and hmac.compare_digest(expected, actual)
    except Exception:
        return False


def _safe_id(ds_id: str) -> str:
    return "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in str(ds_id)).strip("_")[:64] or "dataset"


def _get_models_root() -> Path:
    ws_id = re.sub(r"[^A-Za-z0-9_-]", "", CURRENT_MODEL_WS_ID.get() or "default")[:48] or "default"
    if not config.IS_SERVERLESS and ws_id == "default":
        return config.TRAINED_MODELS_DIR
    return config.TRAINED_MODELS_DIR / "ws" / ws_id


def get_model_folder(ds_id: str) -> Path:
    root = _get_models_root().resolve()
    target = (root / _safe_id(ds_id)).resolve()
    if not target.is_relative_to(root):
        raise ValueError("Security block: model path escapes workspace root.")
    return target


def save_live_trained_model(
    ds_id: str,
    dataset_name: str,
    target_col: str,
    cutoff: float,
    clf_bundle: Dict[str, Any],
    reg_bundle: Optional[Dict[str, Any]],
    summary_payload: Dict[str, Any],
) -> Dict[str, Any]:
    """Saves trained classifier, optional regressor, and JSON metrics summary to disk."""
    folder = get_model_folder(ds_id)
    folder.mkdir(parents=True, exist_ok=True)

    clf_path = folder / "classifier.joblib"
    joblib.dump({
        "model": clf_bundle["model"],
        "preprocessor": clf_bundle["preprocessor"],
        "features": clf_bundle["features"],
        "algorithm": clf_bundle.get("algorithm", "Logistic Regression"),
        "target": clf_bundle.get("target"),
        "metrics": clf_bundle.get("metrics"),
    }, clf_path)
    sign_model_file(clf_path)

    reg_path = None
    if reg_bundle is not None:
        reg_path = folder / "regressor.joblib"
        joblib.dump({
            "model": reg_bundle["model"],
            "preprocessor": reg_bundle["preprocessor"],
            "features": reg_bundle["features"],
            "target": reg_bundle.get("target"),
            "metrics": reg_bundle.get("metrics"),
        }, reg_path)
        sign_model_file(reg_path)

    meta = {
        "dataset_id": ds_id,
        "dataset_name": dataset_name,
        "target_col": target_col,
        "cutoff": float(cutoff),
        "trained_at": datetime.now().isoformat(),
        "folder": str(folder),
        "classifier_file": str(clf_path),
        "regressor_file": str(reg_path) if reg_path else None,
        **summary_payload,
    }
    (folder / "summary.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return meta


def load_saved_model(ds_id: str) -> Optional[Dict[str, Any]]:
    """Loads saved classifier, regressor, and summary for a dataset if already trained."""
    folder = get_model_folder(ds_id)
    summary_path = folder / "summary.json"
    clf_path = folder / "classifier.joblib"
    if not summary_path.exists() or not clf_path.exists():
        return None
    try:
        if not verify_model_file(clf_path):
            return None
        summary = json.loads(summary_path.read_text(encoding="utf-8"))
        clf_bundle = joblib.load(clf_path)
        reg_path = folder / "regressor.joblib"
        reg_bundle = None
        if reg_path.exists():
            if not verify_model_file(reg_path):
                return None
            reg_bundle = joblib.load(reg_path)
        return {
            "summary": summary,
            "clf_bundle": clf_bundle,
            "reg_bundle": reg_bundle,
        }
    except Exception:
        return None


def get_trained_status_map() -> Dict[str, Dict[str, Any]]:
    """Returns mapping of safe dataset ID -> saved summary metadata."""
    out: Dict[str, Dict[str, Any]] = {}
    if not config.TRAINED_MODELS_DIR.exists():
        return out
    for sub in config.TRAINED_MODELS_DIR.iterdir():
        if not sub.is_dir():
            continue
        summary_file = sub / "summary.json"
        clf_file = sub / "classifier.joblib"
        if summary_file.exists() and clf_file.exists():
            try:
                data = json.loads(summary_file.read_text(encoding="utf-8"))
                key = data.get("dataset_id") or sub.name
                out[key] = data
            except Exception:
                continue
    return out


def list_saved_models() -> List[Dict[str, Any]]:
    items = list(get_trained_status_map().values())
    items.sort(key=lambda x: x.get("trained_at", ""), reverse=True)
    return items


def delete_saved_model(ds_id: str) -> bool:
    folder = get_model_folder(ds_id)
    if not folder.exists():
        return False
    shutil.rmtree(folder, ignore_errors=True)
    return True
