"""
General utility helper functions for state management, formatting, and file exports.
"""
import io
from typing import Dict, Any, Optional
import pandas as pd
import config

_ACTIVE_DATASET_NAME = "Mathematics"


def get_session_dataset_name() -> str:
    """Returns the currently active dataset name."""
    global _ACTIVE_DATASET_NAME
    return _ACTIVE_DATASET_NAME


def set_session_dataset_name(name: str):
    """Sets the active dataset name."""
    global _ACTIVE_DATASET_NAME
    _ACTIVE_DATASET_NAME = name


def format_percentage(val: float, decimals: int = 1) -> str:
    """Formats float as percentage string."""
    return f"{val * 100:.{decimals}f}%" if val <= 1.0 else f"{val:.{decimals}f}%"


def format_grade(val: float) -> str:
    """Formats grade on 0-20 scale."""
    return f"{val:.2f} / 20"


def df_to_csv_bytes(df: pd.DataFrame) -> bytes:
    """Converts a pandas DataFrame to UTF-8 BOM CSV bytes for clean Excel compatibility."""
    return df.to_csv(index=False).encode("utf-8-sig")


def df_to_excel_bytes(dfs: Dict[str, pd.DataFrame]) -> bytes:
    """Converts a dictionary of sheets and DataFrames into Excel bytes."""
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        for sheet_name, df in dfs.items():
            # Excel sheet names maximum length 31 chars
            safe_name = sheet_name[:30]
            df.to_excel(writer, sheet_name=safe_name, index=False)
    output.seek(0)
    return output.getvalue()


def get_risk_badge(risk_level: str) -> str:
    """Returns HTML styled badge for risk category."""
    if risk_level == config.RISK_LEVEL_HIGH:
        return f'<span style="background-color: #FEE2E2; color: #991B1B; font-weight: 700; padding: 4px 12px; border-radius: 9999px; border: 1px solid #F87171;">⚠️ {risk_level}</span>'
    elif risk_level == config.RISK_LEVEL_MODERATE:
        return f'<span style="background-color: #FEF3C7; color: #92400E; font-weight: 700; padding: 4px 12px; border-radius: 9999px; border: 1px solid #FCD34D;">⚡ {risk_level}</span>'
    else:
        return f'<span style="background-color: #D1FAE5; color: #065F46; font-weight: 700; padding: 4px 12px; border-radius: 9999px; border: 1px solid #34D399;">✅ {risk_level}</span>'


def get_pass_badge(passed: bool) -> str:
    """Returns HTML styled badge for Pass/Fail status."""
    if passed:
        return '<span style="background-color: #D1FAE5; color: #065F46; font-weight: 700; padding: 4px 12px; border-radius: 9999px; border: 1px solid #34D399;">PASSED (G3 ≥ 10)</span>'
    else:
        return '<span style="background-color: #FEE2E2; color: #991B1B; font-weight: 700; padding: 4px 12px; border-radius: 9999px; border: 1px solid #F87171;">FAILED (G3 < 10)</span>'
