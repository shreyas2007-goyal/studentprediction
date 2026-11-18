"""
Page 2: Dataset Management & UCI Comparative Analysis
Supports dataset inspection, custom CSV uploads, schema validation, and side-by-side comparison.
"""
import streamlit as st
import pandas as pd
import config
from modules.data_loader import load_dataset, get_dataset_metadata, compare_datasets
from utils.validation import validate_dataset_schema
from utils.helpers import set_session_dataset_name, df_to_csv_bytes


def render():
    st.title("📂 Dataset Management & Institutional Comparison")
    st.markdown(
        "Inspect standard UCI Student Performance cohorts, upload custom institutional records, "
        "and evaluate comparative distributions between Mathematics and Portuguese courses."
    )
    
    tab_select, tab_upload, tab_compare = st.tabs([
        "📊 Active Dataset Inspector",
        "📤 Custom Dataset Upload & Validation",
        "⚖️ Mathematics vs Portuguese Dataset Comparison"
    ])
    
    # TAB 1: ACTIVE DATASET INSPECTOR
    with tab_select:
        current_name = st.session_state.get("active_dataset_name", "Mathematics")
        
        c1, c2 = st.columns([2, 1])
        with c1:
            dataset_choice = st.radio(
                "Select Active Course Dataset:",
                options=["Mathematics", "Portuguese"] + (["Custom"] if "custom_df" in st.session_state else []),
                index=0 if current_name == "Mathematics" else (1 if current_name == "Portuguese" else 2),
                horizontal=True
            )
            if dataset_choice != current_name:
                set_session_dataset_name(dataset_choice)
                if dataset_choice == "Custom":
                    st.session_state["active_df"] = st.session_state["custom_df"]
                else:
                    loaded_df, _ = load_dataset(dataset_choice)
                    st.session_state["active_df"] = loaded_df
                st.rerun()
                
        df = st.session_state.get("active_df")
        if df is not None:
            meta = get_dataset_metadata(df)
            
            # Metadata KPIs
            k1, k2, k3, k4, k5 = st.columns(5)
            k1.metric("Total Records", f"{meta['total_rows']}")
            k2.metric("Total Columns", f"{meta['total_columns']}")
            k3.metric("Numerical Features", f"{meta['numerical_column_count']}")
            k4.metric("Categorical Features", f"{meta['categorical_column_count']}")
            k5.metric("Missing Cells", f"{meta['total_missing_cells']}")
            
            st.markdown("#### 📋 Data Dictionary & Column Specifications")
            st.dataframe(
                meta["column_details_df"],
                use_container_width=True,
                height=300
            )
            
            st.markdown("#### 🔍 Raw Dataset Sample (First 15 Rows)")
            st.dataframe(df.head(15), use_container_width=True)
            
            # Download button
            csv_bytes = df_to_csv_bytes(df)
            st.download_button(
                label=f"⬇️ Download {current_name} Dataset as CSV",
                data=csv_bytes,
                file_name=f"student_{current_name.lower()}_data.csv",
                mime="text/csv"
            )
            
    # TAB 2: CUSTOM UPLOAD
    with tab_upload:
        st.markdown("### 📤 Upload Custom Student Dataset")
        st.markdown(
            "Upload an external CSV dataset. The automated validator inspects delimiter formatting, "
            "verifies presence of required target `G3`, and checks compatibility with ML pipelines."
        )
        
        uploaded_file = st.file_uploader(
            "Choose a CSV file (semicolon, comma, or tab delimited)",
            type=["csv", "txt"]
        )
        
        if uploaded_file is not None:
            custom_df, err = load_dataset("Custom", uploaded_file=uploaded_file)
            if err:
                st.error(f"❌ Upload Error: {err}")
            else:
                is_valid, errors, warnings, meta = validate_dataset_schema(custom_df)
                
                if is_valid:
                    st.success("✅ **Dataset Schema Validation Passed!** The uploaded file is fully compatible.")
                    if warnings:
                        for w in warnings:
                            st.warning(f"⚠️ {w}")
                            
                    st.session_state["custom_df"] = custom_df
                    st.session_state["active_df"] = custom_df
                    set_session_dataset_name("Custom")
                    
                    st.dataframe(custom_df.head(10), use_container_width=True)
                    st.button("Set as Active Dataset", on_click=lambda: st.rerun())
                else:
                    st.error("❌ **Validation Failed:** The dataset cannot be processed due to the following critical schema issues:")
                    for e in errors:
                        st.markdown(f"- {e}")
                        
    # TAB 3: MATHEMATICS VS PORTUGUESE COMPARISON
    with tab_compare:
        st.markdown("### ⚖️ Mathematics vs. Portuguese Dataset Side-by-Side Analysis")
        st.markdown(
            "The UCI repository provides two distinct academic cohorts: Mathematics (`student-mat.csv`, N=395) "
            "and Portuguese Language (`student-por.csv`, N=649). They share identical feature definitions but exhibit "
            "pronounced structural differences in grade distributions, failure rates, and tutoring habits."
        )
        
        mat_df, _ = load_dataset("Mathematics")
        por_df, _ = load_dataset("Portuguese")
        
        if mat_df is not None and por_df is not None:
            comp_table = compare_datasets(mat_df, por_df)
            st.dataframe(comp_table, use_container_width=True)
            
            st.divider()
            
            st.markdown("#### 🔬 Methodological & Data Science Discussion")
            st.markdown(
                """
                > [!IMPORTANT]
                > **Do Not Compare Raw Accuracy Between Mathematics and Portuguese:**
                > 
                > - **Class Imbalance Asymmetry:** In the Portuguese course, **84.6% of students pass** (only 15.4% fail). A naive classifier predicting 'Pass' for every Portuguese student would achieve an 84.6% baseline accuracy. In contrast, Mathematics has a **32.9% fail rate**, making classification harder and balanced accuracy much more informative.
                > - **Subject Difficulty & Private Tutoring:** **41.0%** of Mathematics students take private tutoring (`paid == 'yes'`) compared to only **9.9%** of Portuguese students, reflecting substantial subject-specific learning barriers in mathematics.
                > - **Separate Independent Pipelines:** Because the subjects reflect entirely distinct pedagogical curves and difficulty distributions, models must always be trained and evaluated **independently** on each cohort. Blindly merging the datasets without course identifiers introduces severe confounding bias.
                """
            )
