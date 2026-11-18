"""
Page 11: Prediction History & Database Management
Manages historical student predictions stored in SQLite with search, filtering, and export.
"""
import streamlit as st
import pandas as pd
import config
from modules.database_manager import (
    get_all_predictions,
    delete_prediction,
    clear_all_predictions
)
from utils.helpers import df_to_csv_bytes, df_to_excel_bytes


def render():
    st.title("📜 Module 11: Prediction History & Database Management")
    st.markdown(
        "Institutional audit trail of all generated student risk predictions stored securely in SQLite. "
        "Filter by risk severity, search by student reference ID, and export historical audits."
    )
    
    # Filter Controls
    c_search, c_risk, c_refresh = st.columns([2, 1.5, 1])
    with c_search:
        search_query = st.text_input("🔍 Search Student Reference ID:", placeholder="e.g. STU-2026")
    with c_risk:
        risk_filter = st.selectbox(
            "Filter Risk Tier:",
            options=["All", config.RISK_LEVEL_HIGH, config.RISK_LEVEL_MODERATE, config.RISK_LEVEL_LOW]
        )
    with c_refresh:
        st.write("")
        st.write("")
        if st.button("🔄 Refresh Data"):
            st.rerun()
            
    # Fetch records
    history_df = get_all_predictions(
        search_query=search_query if search_query else None,
        risk_filter=risk_filter if risk_filter != "All" else None
    )
    
    if history_df.empty:
        st.info("ℹ️ No historical prediction records found matching the current search/filter criteria.")
    else:
        st.markdown(f"**Total Matching Records:** `{len(history_df)}`")
        
        # Display clean view
        display_df = history_df[[
            "id", "timestamp", "student_ref_id", "prediction_mode",
            "predicted_grade", "predicted_pass", "fail_probability",
            "risk_category", "model_used"
        ]].copy()
        
        display_df["predicted_pass"] = display_df["predicted_pass"].map({1: "Pass (≥10)", 0: "Fail (<10)"})
        display_df["fail_probability"] = (display_df["fail_probability"] * 100).round(1).astype(str) + "%"
        display_df["predicted_grade"] = display_df["predicted_grade"].round(1).astype(str) + " / 20"
        
        st.dataframe(display_df, use_container_width=True)
        
        # Export Buttons
        csv_bytes = df_to_csv_bytes(history_df)
        excel_bytes = df_to_excel_bytes({"Prediction History": history_df})
        
        c_exp1, c_exp2 = st.columns(2)
        with c_exp1:
            st.download_button(
                "⬇️ Export Prediction History (CSV)",
                data=csv_bytes,
                file_name="student_prediction_history.csv",
                mime="text/csv"
            )
        with c_exp2:
            st.download_button(
                "⬇️ Export Prediction History (Excel)",
                data=excel_bytes,
                file_name="student_prediction_history.xlsx",
                mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            )
            
        st.divider()
        
        # Record Deletion
        st.markdown("#### 🗑️ Manage Individual Records")
        c_del_id, c_del_btn = st.columns([2, 1])
        with c_del_id:
            record_id_to_del = st.number_input("Enter Record ID to Delete:", min_value=1, step=1)
        with c_del_btn:
            st.write("")
            st.write("")
            if st.button("Delete Specific Record", type="secondary"):
                if delete_prediction(int(record_id_to_del)):
                    st.success(f"Record #{record_id_to_del} deleted successfully.")
                    st.rerun()
                else:
                    st.error(f"Record #{record_id_to_del} not found.")
                    
        with st.expander("⚠️ Danger Zone: Clear Entire Database"):
            st.warning("This will permanently remove all saved predictions from the local SQLite database.")
            if st.button("🚨 Purge All History Records", type="primary"):
                count = clear_all_predictions()
                st.success(f"Purged {count} records.")
                st.rerun()
