"""
Page 10: End-to-End Student Risk Prediction & Explainable AI (XAI)
The central operational engine: dual-mode inference, risk categorization, and XAI feature contributions.
"""
import streamlit as st
import pandas as pd
import numpy as np
import config
from modules.classification import train_single_classifier
from modules.regression import train_multiple_linear_regression
from modules.prediction import predict_student_risk
from modules.explainability import plot_feature_contributions
from modules.database_manager import save_prediction
from utils.validation import validate_student_inputs
from utils.helpers import get_risk_badge, get_pass_badge


def render():
    st.title("🎯 Module 10: Student Risk Prediction & Explainable AI")
    st.markdown(
        "Interactive early-warning inference engine. Evaluates an individual student's academic standing, "
        "calculates failure probability, assigns risk categories, explains contributing drivers, "
        "and prescribes tailored pedagogical interventions."
    )
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please select a dataset from Dataset Management.")
        return
        
    # Model Setup
    clf_bundle = st.session_state.get("active_single_clf")
    reg_bundle = st.session_state.get("active_mlr_bundle")
    
    if clf_bundle is None:
        with st.spinner("Initializing classification model..."):
            clf_bundle = train_single_classifier("logistic_regression", df, config.EARLY_WARNING_FEATURES)
            st.session_state["active_single_clf"] = clf_bundle
            
    if reg_bundle is None:
        with st.spinner("Initializing regression model..."):
            reg_bundle = train_multiple_linear_regression(df, config.EARLY_WARNING_FEATURES)
            st.session_state["active_mlr_bundle"] = reg_bundle
            
    # Mode and Presets Bar
    c_mode, c_preset = st.columns([1.5, 1])
    with c_mode:
        mode_choice = st.radio(
            "Operational Prediction Mode:",
            options=["Early Warning Mode (Pre-exam / Enrollment)", "Academic Performance Mode (With Interim Grades)"],
            index=0,
            horizontal=True
        )
        is_early_warning = "Early Warning" in mode_choice
        mode_str = "early_warning" if is_early_warning else "academic_performance"
        
    with c_preset:
        preset_choice = st.selectbox(
            "Load Sample Student Persona:",
            options=["Custom Input", "Persona 1: Academically At-Risk", "Persona 2: High Academic Achiever", "Persona 3: Borderline / Moderate Risk"]
        )
        
    # Presets mapping
    preset_values = {}
    if preset_choice == "Persona 1: Academically At-Risk":
        preset_values = {
            "school": "GP", "sex": "M", "age": 18, "address": "R", "famsize": "GT3", "Pstatus": "A",
            "Medu": 1, "Fedu": 1, "Mjob": "other", "Fjob": "other", "reason": "course", "guardian": "other",
            "traveltime": 3, "studytime": 1, "failures": 2, "schoolsup": "no", "famsup": "no", "paid": "no",
            "activities": "no", "nursery": "no", "higher": "no", "internet": "no", "romantic": "yes",
            "famrel": 2, "freetime": 4, "goout": 4, "Dalc": 3, "Walc": 4, "health": 2, "absences": 18,
            "G1": 6, "G2": 5
        }
    elif preset_choice == "Persona 2: High Academic Achiever":
        preset_values = {
            "school": "GP", "sex": "F", "age": 16, "address": "U", "famsize": "LE3", "Pstatus": "T",
            "Medu": 4, "Fedu": 4, "Mjob": "health", "Fjob": "teacher", "reason": "reputation", "guardian": "mother",
            "traveltime": 1, "studytime": 4, "failures": 0, "schoolsup": "no", "famsup": "yes", "paid": "yes",
            "activities": "yes", "nursery": "yes", "higher": "yes", "internet": "yes", "romantic": "no",
            "famrel": 5, "freetime": 2, "goout": 2, "Dalc": 1, "Walc": 1, "health": 5, "absences": 2,
            "G1": 16, "G2": 17
        }
    elif preset_choice == "Persona 3: Borderline / Moderate Risk":
        preset_values = {
            "school": "MS", "sex": "F", "age": 17, "address": "U", "famsize": "GT3", "Pstatus": "T",
            "Medu": 2, "Fedu": 2, "Mjob": "services", "Fjob": "services", "reason": "home", "guardian": "father",
            "traveltime": 2, "studytime": 2, "failures": 1, "schoolsup": "yes", "famsup": "no", "paid": "no",
            "activities": "yes", "nursery": "yes", "higher": "yes", "internet": "yes", "romantic": "no",
            "famrel": 3, "freetime": 3, "goout": 3, "Dalc": 1, "Walc": 2, "health": 3, "absences": 8,
            "G1": 10, "G2": 9
        }
        
    st.markdown("### 📝 Student Feature Input Form")
    
    with st.form("student_prediction_form"):
        # Section A: Student Identification & Academic Habits
        st.markdown("#### 1. Identification & Academic Habits")
        c1, c2, c3, c4 = st.columns(4)
        with c1:
            student_id = st.text_input("Student Reference ID:", value="STU-2026-0042")
        with c2:
            studytime = st.selectbox(
                "Weekly Study Time:",
                options=[1, 2, 3, 4],
                index=preset_values.get("studytime", 2) - 1,
                format_func=lambda x: {1: "1: < 2 hrs", 2: "2: 2 - 5 hrs", 3: "3: 5 - 10 hrs", 4: "4: > 10 hrs"}[x]
            )
        with c3:
            failures = st.number_input("Past Failures:", 0, 4, value=preset_values.get("failures", 0))
        with c4:
            absences = st.number_input("School Absences (Days):", 0, 93, value=preset_values.get("absences", 4))
            
        # Section B: Support Systems & Aspirations
        st.markdown("#### 2. Academic Support & Aspirations")
        c5, c6, c7, c8 = st.columns(4)
        with c5:
            schoolsup = st.selectbox("School Support:", ["no", "yes"], index=0 if preset_values.get("schoolsup", "no") == "no" else 1)
        with c6:
            famsup = st.selectbox("Family Support:", ["no", "yes"], index=0 if preset_values.get("famsup", "yes") == "no" else 1)
        with c7:
            paid = st.selectbox("Paid Tutoring:", ["no", "yes"], index=0 if preset_values.get("paid", "no") == "no" else 1)
        with c8:
            higher = st.selectbox("Higher Ed Aspiration:", ["yes", "no"], index=0 if preset_values.get("higher", "yes") == "yes" else 1)
            
        # Interim grades if academic stage
        g1_val, g2_val = 11, 11
        if not is_early_warning:
            st.markdown("#### 2b. Interim Course Examination Scores")
            cg1, cg2 = st.columns(2)
            with cg1:
                g1_val = st.slider("First Period Grade (G1, 0-20):", 0, 20, value=preset_values.get("G1", 11))
            with cg2:
                g2_val = st.slider("Second Period Grade (G2, 0-20):", 0, 20, value=preset_values.get("G2", 11))
                
        # Section C: Demographics & Family Background
        st.markdown("#### 3. Demographics & Family Context")
        d1, d2, d3, d4, d5, d6 = st.columns(6)
        with d1:
            school = st.selectbox("School:", ["GP", "MS"], index=0 if preset_values.get("school", "GP") == "GP" else 1)
        with d2:
            sex = st.selectbox("Sex:", ["F", "M"], index=0 if preset_values.get("sex", "F") == "F" else 1)
        with d3:
            age = st.number_input("Age:", 15, 25, value=preset_values.get("age", 17))
        with d4:
            address = st.selectbox("Address:", ["U", "R"], index=0 if preset_values.get("address", "U") == "U" else 1, format_func=lambda x: "Urban" if x == "U" else "Rural")
        with d5:
            famsize = st.selectbox("Family Size:", ["GT3", "LE3"], index=0 if preset_values.get("famsize", "GT3") == "GT3" else 1, format_func=lambda x: "> 3" if x == "GT3" else "≤ 3")
        with d6:
            pstatus = st.selectbox("Parent Cohab:", ["T", "A"], index=0 if preset_values.get("Pstatus", "T") == "T" else 1, format_func=lambda x: "Together" if x == "T" else "Apart")
            
        f1, f2, f3, f4, f5, f6 = st.columns(6)
        with f1:
            medu = st.selectbox("Mother Edu:", [0, 1, 2, 3, 4], index=preset_values.get("Medu", 3), format_func=lambda x: {0:"0:None", 1:"1:4th", 2:"2:5-9th", 3:"3:Sec", 4:"4:Higher"}[x])
        with f2:
            fedu = st.selectbox("Father Edu:", [0, 1, 2, 3, 4], index=preset_values.get("Fedu", 3), format_func=lambda x: {0:"0:None", 1:"1:4th", 2:"2:5-9th", 3:"3:Sec", 4:"4:Higher"}[x])
        with f3:
            mjob = st.selectbox("Mother Job:", ["other", "services", "at_home", "teacher", "health"], index=0)
        with f4:
            fjob = st.selectbox("Father Job:", ["other", "services", "at_home", "teacher", "health"], index=0)
        with f5:
            reason = st.selectbox("School Reason:", ["course", "home", "reputation", "other"], index=0)
        with f6:
            guardian = st.selectbox("Guardian:", ["mother", "father", "other"], index=0)
            
        # Section D: Lifestyle, Social & Wellbeing
        st.markdown("#### 4. Lifestyle, Commute & Wellbeing")
        l1, l2, l3, l4, l5, l6, l7, l8 = st.columns(8)
        with l1:
            traveltime = st.selectbox("Travel Time:", [1, 2, 3, 4], index=preset_values.get("traveltime", 1) - 1)
        with l2:
            internet = st.selectbox("Internet:", ["yes", "no"], index=0 if preset_values.get("internet", "yes") == "yes" else 1)
        with l3:
            romantic = st.selectbox("Romantic Rel:", ["no", "yes"], index=0 if preset_values.get("romantic", "no") == "no" else 1)
        with l4:
            famrel = st.slider("Family Rel (1-5):", 1, 5, value=preset_values.get("famrel", 4))
        with l5:
            freetime = st.slider("Free Time (1-5):", 1, 5, value=preset_values.get("freetime", 3))
        with l6:
            goout = st.slider("Going Out (1-5):", 1, 5, value=preset_values.get("goout", 3))
        with l7:
            walc = st.slider("Weekend Alcohol (1-5):", 1, 5, value=preset_values.get("Walc", 1))
        with l8:
            health = st.slider("Health Status (1-5):", 1, 5, value=preset_values.get("health", 4))
            
        dalc = 1
        activities = "yes"
        nursery = "yes"
        
        submit_btn = st.form_submit_button("⚡ Predict Student Academic Trajectory & Explain Risk", type="primary")
        
    if submit_btn:
        # Assemble dictionary
        raw_inputs = {
            "school": school, "sex": sex, "age": age, "address": address, "famsize": famsize,
            "Pstatus": pstatus, "Medu": medu, "Fedu": fedu, "Mjob": mjob, "Fjob": fjob,
            "reason": reason, "guardian": guardian, "traveltime": traveltime, "studytime": studytime,
            "failures": failures, "schoolsup": schoolsup, "famsup": famsup, "paid": paid,
            "activities": activities, "nursery": nursery, "higher": higher, "internet": internet,
            "romantic": romantic, "famrel": famrel, "freetime": freetime, "goout": goout,
            "Dalc": dalc, "Walc": walc, "health": health, "absences": absences
        }
        if not is_early_warning:
            raw_inputs["G1"] = g1_val
            raw_inputs["G2"] = g2_val
            
        is_valid, errors, sanitized = validate_student_inputs(raw_inputs, mode=mode_str)
        
        if not is_valid:
            st.error("Input validation failed:")
            for field, err_msg in errors.items():
                st.write(f"- **{field}**: {err_msg}")
        else:
            with st.spinner("Executing dual-paradigm regression and classification models..."):
                pred_result = predict_student_risk(
                    student_data=sanitized,
                    classification_bundle=clf_bundle,
                    regression_bundle=reg_bundle,
                    mode=mode_str
                )
                st.session_state["latest_prediction"] = pred_result
                st.session_state["latest_student_id"] = student_id
                
    # DISPLAY PREDICTION RESULTS
    pred_res = st.session_state.get("latest_prediction")
    if pred_res is not None:
        st.divider()
        st.markdown(f"### 📋 Academic Assessment Result: `{st.session_state.get('latest_student_id', 'Student')}`")
        
        # Output Metrics Row
        o1, o2, o3, o4 = st.columns(4)
        with o1:
            st.metric("Predicted Final Grade (G3)", f"{pred_res['predicted_grade']:.1f} / 20", delta=f"{pred_res['predicted_grade'] - 10.0:+.1f} vs Cutoff")
        with o2:
            st.markdown(f"**Academic Outcome:**")
            st.markdown(get_pass_badge(pred_res["predicted_pass"]), unsafe_allow_html=True)
        with o3:
            st.metric("Failure Probability P(Fail)", f"{pred_res['fail_probability'] * 100:.1f}%")
        with o4:
            st.markdown(f"**Assigned Risk Category:**")
            st.markdown(get_risk_badge(pred_res["risk_category"]), unsafe_allow_html=True)
            
        st.markdown("---")
        
        # Explainable AI Section
        st.markdown("### 🔍 Explainable AI (XAI) Diagnostic Breakdown")
        expl = pred_res["explanation"]
        
        st.markdown(f"#### 📖 Diagnostic Narrative")
        st.markdown(expl["narrative"])
        
        st.markdown("#### ⚖️ Local Feature Contribution Waterfall")
        st.plotly_chart(plot_feature_contributions(expl["contributions_df"], top_n=10), use_container_width=True)
        
        # Recommendations
        st.markdown("### 💡 Tailored Pedagogical Recommendations")
        for rec in pred_res["recommendations"]:
            st.markdown(f"- **{rec['action']}** [{rec['priority']} Priority]: {rec['details']}")
            
        st.caption(f"⚠️ *Model Limitation:* {expl['limitations']}")
        
        # Save to Database Button
        if st.button("💾 Save this Prediction to Institutional History Database"):
            rec_id = save_prediction(
                student_ref_id=st.session_state.get("latest_student_id", "STU-UNKNOWN"),
                prediction_mode=pred_res["mode"],
                predicted_grade=pred_res["predicted_grade"],
                predicted_pass=pred_res["predicted_pass"],
                fail_probability=pred_res["fail_probability"],
                risk_category=pred_res["risk_category"],
                model_used=pred_res["model_used"],
                input_features=pred_res["student_data"]
            )
            st.success(f"✅ Prediction successfully persisted to SQLite database (Record ID: **#{rec_id}**).")
