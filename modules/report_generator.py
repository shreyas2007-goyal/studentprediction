"""
Report Generation and Export module.
Generates comprehensive Academic PDF reports via ReportLab, Multi-sheet Excel workbooks, and CSVs.
"""
from typing import Dict, Any, List, Optional
import io
from datetime import datetime
from xml.sax.saxutils import escape as xml_escape
import pandas as pd
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    HRFlowable,
    KeepTogether
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
import config
from utils.helpers import df_to_csv_bytes, df_to_excel_bytes


def generate_pdf_report(
    dataset_name: str,
    metadata: Dict[str, Any],
    cleaning_summary: Optional[Dict[str, Any]] = None,
    eda_observations: Optional[List[str]] = None,
    classification_metrics: Optional[Dict[str, Any]] = None,
    regression_metrics: Optional[Dict[str, Any]] = None,
    clustering_profiles: Optional[pd.DataFrame] = None,
    fairness_disparities: Optional[Dict[str, Any]] = None,
    recent_predictions: Optional[pd.DataFrame] = None
) -> bytes:
    """
    Generates an executive academic PDF report formatted to institutional publication standards.
    """
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=40,
        leftMargin=40,
        topMargin=40,
        bottomMargin=40
    )
    
    styles = getSampleStyleSheet()
    
    # Custom academic styles
    title_style = ParagraphStyle(
        "AcademicTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=20,
        leading=24,
        textColor=colors.HexColor(config.THEME_COLORS["primary"]),
        spaceAfter=6
    )
    subtitle_style = ParagraphStyle(
        "AcademicSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#475569"),
        spaceAfter=14
    )
    heading_style = ParagraphStyle(
        "AcademicSection",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=13,
        leading=16,
        textColor=colors.HexColor(config.THEME_COLORS["secondary"]),
        spaceBefore=12,
        spaceAfter=6
    )
    body_style = ParagraphStyle(
        "AcademicBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#1E293B")
    )
    bullet_style = ParagraphStyle(
        "AcademicBullet",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#334155"),
        leftIndent=12,
        spaceAfter=3
    )
    
    elements = []
    
    # Title & Subtitle Header
    safe_ds = xml_escape(str(dataset_name or "Dataset"))
    elements.append(Paragraph(xml_escape(config.PROJECT_TITLE), title_style))
    elements.append(Paragraph(
        f"<b>Official Academic ML Analytics &amp; Early Warning Report</b> | Dataset: <i>{safe_ds}</i> | "
        f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
        subtitle_style
    ))
    elements.append(HRFlowable(width="100%", thickness=1.5, color=colors.HexColor(config.THEME_COLORS["primary"]), spaceAfter=12))
    
    # 1. Dataset Dimensions & Executive KPI Table
    elements.append(Paragraph("1. Executive Dataset Summary", heading_style))
    kpi_data = [
        ["Selected Dataset", str(dataset_name or "Dataset"), "Total Students", str(metadata.get("total_rows", "N/A"))],
        ["Numerical Features", str(metadata.get("numerical_column_count", "N/A")), "Categorical Features", str(metadata.get("categorical_column_count", "N/A"))],
        ["Missing Values", str(metadata.get("total_missing_cells", 0)), "Duplicate Records", str(metadata.get("duplicate_rows", 0))],
    ]
    t_kpi = Table(kpi_data, colWidths=[120, 140, 120, 140])
    t_kpi.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
        ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0F172A")),
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    elements.append(t_kpi)
    elements.append(Spacer(1, 10))
    
    # 2. Key Exploratory Findings
    if eda_observations:
        elements.append(Paragraph("2. Exploratory Findings & Empirical Observations", heading_style))
        for obs in eda_observations[:5]:
            # Strip markdown asterisks and escape XML markup for reportlab
            clean_obs = xml_escape(str(obs).replace("**", "").replace("*", ""))
            elements.append(Paragraph(f"• {clean_obs}", bullet_style))
        elements.append(Spacer(1, 10))
        
    # 3. Model Performance Summary
    elements.append(Paragraph("3. Machine Learning Model Performance", heading_style))
    perf_data = [
        ["Model / Paradigm", "Accuracy / R²", "Fail Recall", "Fail Precision", "Macro F1", "ROC-AUC / RMSE"]
    ]
    if classification_metrics:
        perf_data.append([
            f"Classification ({classification_metrics.get('algorithm', 'Ensemble')})",
            f"{classification_metrics.get('accuracy', 0)*100:.1f}%",
            f"{classification_metrics.get('recall_fail', 0)*100:.1f}%",
            f"{classification_metrics.get('precision_fail', 0)*100:.1f}%",
            f"{classification_metrics.get('f1_macro', 0)*100:.1f}%",
            f"{classification_metrics.get('roc_auc', 0):.3f}"
        ])
    if regression_metrics:
        perf_data.append([
            "Multiple Linear Regression",
            f"R² = {regression_metrics.get('test_r2', 0):.3f}",
            "-",
            "-",
            f"MAE = {regression_metrics.get('test_mae', 0):.2f}",
            f"RMSE = {regression_metrics.get('test_rmse', 0):.2f}"
        ])
        
    t_perf = Table(perf_data, colWidths=[140, 75, 75, 75, 75, 80])
    t_perf.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(config.THEME_COLORS["primary"])),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    elements.append(t_perf)
    elements.append(Spacer(1, 10))
    
    # 4. Behavioral Clustering Summary
    if clustering_profiles is not None and not clustering_profiles.empty:
        elements.append(Paragraph("4. Student Behavioral Profiles (Clustering)", heading_style))
        cluster_rows = [["Cluster", "Profile Label", "Students", "Avg G3", "Pass Rate"]]
        for _, row in clustering_profiles.iterrows():
            cluster_rows.append([
                str(row.get("Cluster", "")),
                str(row.get("Assigned Label", "")),
                f"{row.get('Students Count', '')} ({row.get('Percentage (%)', '')})",
                f"{row.get('Avg Final Grade (G3)', '')}/20",
                str(row.get("Pass Rate (%)", ""))
            ])
        t_cluster = Table(cluster_rows, colWidths=[50, 190, 100, 80, 100])
        t_cluster.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#334155")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
            ("PADDING", (0, 0), (-1, -1), 4),
        ]))
        elements.append(t_cluster)
        elements.append(Spacer(1, 10))
        
    # 5. Fairness Audit
    if fairness_disparities:
        elements.append(Paragraph("5. Algorithmic Fairness & Bias Audit", heading_style))
        elements.append(Paragraph(
            f"• <b>Disparate Impact Ratio:</b> {xml_escape(str(fairness_disparities.get('disparate_impact_ratio', 'N/A')))} "
            f"({'Satisfies 4/5ths Rule' if fairness_disparities.get('meets_four_fifths_rule') else 'Actionable Disparity Detected'})<br/>"
            f"• <b>Equal Opportunity Difference:</b> {xml_escape(str(fairness_disparities.get('equal_opportunity_difference', 'N/A')))}<br/>"
            f"• <b>Evaluation Assessment:</b> {xml_escape(str(fairness_disparities.get('interpretation', '')))}",
            body_style
        ))
        elements.append(Spacer(1, 10))
        
    # 6. Recent Risk Predictions
    if recent_predictions is not None and not recent_predictions.empty:
        elements.append(Paragraph("6. Audited Student Risk Predictions Log", heading_style))
        pred_rows = [["ID", "Date & Time", "Student Ref", "Mode", "Grade", "Status", "Risk Level"]]
        for _, row in recent_predictions.head(6).iterrows():
            pred_rows.append([
                str(row.get("id", "")),
                str(row.get("timestamp", ""))[:16],
                str(row.get("student_ref_id", "")),
                str(row.get("prediction_mode", "")),
                f"{row.get('predicted_grade', 0):.1f}",
                "Pass" if row.get("predicted_pass") == 1 else "Fail",
                str(row.get("risk_category", ""))
            ])
        t_preds = Table(pred_rows, colWidths=[30, 100, 110, 80, 50, 50, 100])
        t_preds.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(config.THEME_COLORS["primary"])),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.5),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
            ("PADDING", (0, 0), (-1, -1), 3),
        ]))
        elements.append(t_preds)
        
    # Build Document
    doc.build(elements)
    buffer.seek(0)
    return buffer.getvalue()


def export_complete_excel_workbook(
    dataset_name: str,
    metadata_df: pd.DataFrame,
    cleaning_summary_df: Optional[pd.DataFrame] = None,
    model_comparison_df: Optional[pd.DataFrame] = None,
    clustering_df: Optional[pd.DataFrame] = None,
    predictions_df: Optional[pd.DataFrame] = None
) -> bytes:
    """Exports structured multi-sheet Excel file with data cleaning, model metrics, and predictions."""
    sheets = {
        "Dataset Metadata": metadata_df,
    }
    if cleaning_summary_df is not None and not cleaning_summary_df.empty:
        sheets["Data Cleaning"] = cleaning_summary_df
    if model_comparison_df is not None and not model_comparison_df.empty:
        sheets["Model Evaluation"] = model_comparison_df
    if clustering_df is not None and not clustering_df.empty:
        sheets["Cluster Profiles"] = clustering_df
    if predictions_df is not None and not predictions_df.empty:
        sheets["Predictions History"] = predictions_df
        
    return df_to_excel_bytes(sheets)
