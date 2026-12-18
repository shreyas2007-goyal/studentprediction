"""
End-to-End Student Risk Prediction and Academic Intervention Engine.
Supports Early Warning Mode (pre-exam) and Academic Performance Mode (with interim grades).
"""
from typing import Dict, Any, List, Tuple, Optional
import numpy as np
import pandas as pd
import config
from modules.explainability import explain_single_prediction


def predict_student_risk(
    student_data: Dict[str, Any],
    classification_bundle: Dict[str, Any],
    regression_bundle: Optional[Dict[str, Any]] = None,
    mode: str = "early_warning",
    threshold_moderate: float = config.RISK_THRESHOLD_MODERATE,
    threshold_high: float = config.RISK_THRESHOLD_HIGH
) -> Dict[str, Any]:
    """
    Executes end-to-end multi-paradigm inference for a single student.
    
    Returns:
        - predicted_grade (float 0-20)
        - predicted_pass (bool)
        - fail_probability (float 0.0 - 1.0)
        - pass_probability (float 0.0 - 1.0)
        - risk_category (Low Risk | Moderate Risk | High Risk)
        - explanation (dict from XAI module)
        - recommendations (list of tailored academic actions)
    """
    clf_model = classification_bundle["model"]
    clf_preprocessor = classification_bundle["preprocessor"]
    clf_features = classification_bundle["features"]
    
    # Validate features presence
    input_df = pd.DataFrame([student_data])
    
    # 1. Classification inference
    X_clf = clf_preprocessor.transform(input_df[clf_features])
    
    if hasattr(clf_model, "predict_proba"):
        probs = clf_model.predict_proba(X_clf)[0]
        # In sklearn binary: class 0 = Fail, class 1 = Pass
        fail_prob = float(probs[0])
        pass_prob = float(probs[1])
    else:
        raw_pred = clf_model.predict(X_clf)[0]
        fail_prob = 0.0 if raw_pred == 1 else 1.0
        pass_prob = 1.0 - fail_prob
        
    predicted_pass = bool(pass_prob >= 0.50)
    
    # 2. Regression inference
    if regression_bundle is not None:
        reg_model = regression_bundle["model"]
        reg_preprocessor = regression_bundle.get("preprocessor")
        reg_features = regression_bundle.get("features", clf_features)
        
        if reg_preprocessor is not None:
            X_reg = reg_preprocessor.transform(input_df[reg_features])
            pred_grade = float(reg_model.predict(X_reg)[0])
        else:
            # Single feature or raw
            if "feature" in regression_bundle:
                f_name = regression_bundle["feature"]
                val = np.array([[float(student_data.get(f_name, 0))]])
                pred_grade = float(reg_model.predict(val)[0])
            else:
                pred_grade = 10.0
    else:
        # Fallback estimation from pass probability
        pred_grade = 10.0 + (pass_prob - 0.5) * 8.0
        
    is_g3 = regression_bundle is None or regression_bundle.get("target", "G3") == "G3"
    predicted_grade = round(float(np.clip(pred_grade, 0.0, 20.0)) if is_g3 else float(pred_grade), 2)
    
    # 3. Determine Risk Category based on configurable thresholds
    if fail_prob >= threshold_high:
        risk_category = config.RISK_LEVEL_HIGH
    elif fail_prob >= threshold_moderate:
        risk_category = config.RISK_LEVEL_MODERATE
    else:
        risk_category = config.RISK_LEVEL_LOW
        
    # 4. Generate XAI Explanation
    explanation = explain_single_prediction(
        input_data=student_data,
        model_bundle=classification_bundle,
        fail_prob=fail_prob,
        predicted_grade=predicted_grade,
        risk_category=risk_category
    )
    
    # 5. Formulate Personalized Interventions
    recommendations = generate_academic_interventions(
        student_data=student_data,
        risk_category=risk_category,
        fail_prob=fail_prob,
        mode=mode
    )
    
    return {
        "student_data": student_data,
        "mode": mode,
        "predicted_grade": predicted_grade,
        "predicted_pass": predicted_pass,
        "fail_probability": round(fail_prob, 4),
        "pass_probability": round(pass_prob, 4),
        "risk_category": risk_category,
        "explanation": explanation,
        "recommendations": recommendations,
        "model_used": classification_bundle.get("algorithm", "Ensemble"),
    }


def generate_academic_interventions(
    student_data: Dict[str, Any],
    risk_category: str,
    fail_prob: float,
    mode: str
) -> List[Dict[str, str]]:
    """Generates concrete, actionable academic support recommendations based on risk factors."""
    recs = []
    
    # Priority 1: High Risk Interventions
    if risk_category == config.RISK_LEVEL_HIGH:
        recs.append({
            "action": "Immediate Academic Counseling & Early Intervention Contract",
            "details": "Schedule a mandatory 1-on-1 meeting with an academic advisor within 7 business days to establish an individualized learning recovery plan.",
            "priority": "Urgent"
        })
        recs.append({
            "action": "Structured Peer Tutoring / Remedial Sessions",
            "details": "Assign student to 3 hours/week of structured tutoring focusing on foundational problem-solving and core syllabus modules.",
            "priority": "High"
        })
    elif risk_category == config.RISK_LEVEL_MODERATE:
        recs.append({
            "action": "Targeted Study Skills & Bi-Weekly Progress Reviews",
            "details": "Enroll student in study skills workshops and implement bi-weekly check-ins to monitor homework completion and midterm preparation.",
            "priority": "Medium"
        })
    else:
        recs.append({
            "action": "Routine Academic Advising & Enrichment Opportunities",
            "details": "Continue regular coursework. Encourage participation in advanced seminars, extracurricular clubs, or peer mentoring roles.",
            "priority": "Standard"
        })
        
    # Factor-specific additions (supports both UCI & Kaggle Student Performance Tracking columns)
    if "absences" in student_data:
        try:
            absences = int(float(student_data.get("absences", 0)))
            if absences > 10:
                recs.append({
                    "action": "Attendance Monitoring & Absence Resolution",
                    "details": f"Recorded absences ({absences} days) exceed healthy thresholds. Coordinate with student affairs to identify commute or health impediments.",
                    "priority": "High"
                })
        except (ValueError, TypeError):
            pass

    if "Attendance" in student_data:
        try:
            att = float(student_data.get("Attendance", 85))
            if att < 75:
                recs.append({
                    "action": "Attendance Recovery Plan",
                    "details": f"Current attendance ({att:.0f}%) is below the 75% benchmark. Schedule weekly attendance check-ins.",
                    "priority": "High"
                })
        except (ValueError, TypeError):
            pass

    if "studytime" in student_data:
        try:
            studytime = int(float(student_data.get("studytime", 2)))
            if studytime <= 1:
                recs.append({
                    "action": "Weekly Time-Management Coaching",
                    "details": "Self-reported study time is under 2 hours/week. Provide guided calendar planning to reserve at least 5 weekly study hours.",
                    "priority": "Medium"
                })
        except (ValueError, TypeError):
            pass

    if "Hours_Studied" in student_data:
        try:
            hrs = float(student_data.get("Hours_Studied", 18))
            if hrs < 12:
                recs.append({
                    "action": "Structured Study Schedule Expansion",
                    "details": f"Logged study commitment ({hrs:.0f} hrs/wk) falls below peer median. Recommend increasing weekly guided study blocks.",
                    "priority": "Medium"
                })
        except (ValueError, TypeError):
            pass

    if "failures" in student_data:
        try:
            failures = int(float(student_data.get("failures", 0)))
            if failures > 0:
                recs.append({
                    "action": "Prerequisite Concept Diagnostic Assessment",
                    "details": f"Given {failures} prior course failure(s), conduct a diagnostic test to identify missing prerequisite foundations.",
                    "priority": "High"
                })
        except (ValueError, TypeError):
            pass

    return recs
