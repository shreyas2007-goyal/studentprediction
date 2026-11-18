"""
Page 3: Data Cleaning, Imputation & Preprocessing Pipeline
Provides missing value handling, outlier detection (IQR & Z-score), deduplication, and export.
"""
import streamlit as pd_st
import streamlit as st
import pandas as pd
import numpy as np
import plotly.express as px
import config
from modules.data_cleaning import (
    clean_dataset,
    detect_missing_values,
    detect_duplicates,
    detect_outliers_iqr,
    detect_outliers_zscore
)
from utils.helpers import df_to_csv_bytes, df_to_excel_bytes
from utils.visualizations import apply_academic_styling


def render():
    st.title("🧹 Data Cleaning & Preprocessing Pipeline")
    st.markdown(
        "Audit data health, detect anomalies, impute missing values, detect statistical outliers, "
        "and inspect the reproducible Scikit-Learn preprocessing pipeline."
    )
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    if df is None:
        st.warning("Please select a dataset from Dataset Management.")
        return
        
    tab_overview, tab_missing, tab_duplicates, tab_outliers, tab_pipeline = st.tabs([
        "📊 Data Health Overview",
        "❓ Missing Value Imputation",
        "👥 Duplicate Detection",
        "📈 Statistical Outliers (IQR & Z-Score)",
        "⚙️ Scikit-Learn ColumnTransformer Pipeline"
    ])
    
    # TAB 1: OVERVIEW & CLEANING EXECUTION
    with tab_overview:
        st.markdown(f"### Current Health: **{dataset_name}** Cohort")
        
        dup_count, _ = detect_duplicates(df)
        missing_df = detect_missing_values(df)
        total_missing = int(df.isnull().sum().sum())
        
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("Total Records", f"{len(df)}")
        c2.metric("Missing Value Cells", f"{total_missing}")
        c3.metric("Duplicate Rows", f"{dup_count}")
        c4.metric("Complete Cases", f"{len(df.dropna())}")
        
        st.divider()
        
        st.markdown("#### 🛠️ Execute Reproducible Preprocessing Pass")
        col_opt1, col_opt2, col_opt3 = st.columns(3)
        with col_opt1:
            drop_dups = st.checkbox("Remove exact duplicate rows", value=True)
        with col_opt2:
            num_impute_strat = st.selectbox("Numerical Imputer Strategy", ["median", "mean"], index=0)
        with col_opt3:
            cap_outliers_toggle = st.checkbox("Cap extreme numerical outliers (Winsorize)", value=False)
            
        if st.button("🚀 Apply Cleaning & Imputation Pipeline", type="primary"):
            cleaned_df, summary = clean_dataset(
                df,
                drop_duplicates=drop_dups,
                impute_numerical_strategy=num_impute_strat,
                cap_outliers=cap_outliers_toggle,
                outlier_cols=["absences", "failures", "age"] if cap_outliers_toggle else None
            )
            st.session_state["cleaned_df"] = cleaned_df
            st.success("✅ Dataset successfully cleaned and standardized!")
            
            # Before and after comparison table
            comp_data = [
                {"Attribute": "Total Sample Size (Rows)", "Before Cleaning": summary["initial_rows"], "After Cleaning": summary["final_rows"], "Change": summary["final_rows"] - summary["initial_rows"]},
                {"Attribute": "Missing Value Cells", "Before Cleaning": summary["initial_nulls"], "After Cleaning": summary["final_nulls"], "Change": summary["final_nulls"] - summary["initial_nulls"]},
                {"Attribute": "Duplicate Records", "Before Cleaning": summary["duplicates_removed"] + summary["remaining_duplicates"], "After Cleaning": summary["remaining_duplicates"], "Change": -summary["duplicates_removed"]},
                {"Attribute": "Numerical Predictors", "Before Cleaning": summary["numerical_columns"], "After Cleaning": summary["numerical_columns"], "Change": 0},
                {"Attribute": "Categorical Predictors", "Before Cleaning": summary["categorical_columns"], "After Cleaning": summary["categorical_columns"], "Change": 0},
            ]
            st.markdown("##### 📋 Before-and-After Verification Table")
            st.dataframe(pd.DataFrame(comp_data), use_container_width=True)
            
            # Download cleaned dataset
            csv_data = df_to_csv_bytes(cleaned_df)
            excel_data = df_to_excel_bytes({"Cleaned Dataset": cleaned_df})
            
            d1, d2 = st.columns(2)
            d1.download_button("⬇️ Download Cleaned CSV", data=csv_data, file_name=f"cleaned_{dataset_name.lower()}_data.csv", mime="text/csv")
            d2.download_button("⬇️ Download Cleaned Excel (.xlsx)", data=excel_data, file_name=f"cleaned_{dataset_name.lower()}_data.xlsx", mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            
    # TAB 2: MISSING VALUES
    with tab_missing:
        st.markdown("### ❓ Missing Value Audit")
        missing_df = detect_missing_values(df)
        if missing_df.empty:
            st.success("🎉 **Zero Missing Values Detected!** The UCI dataset is fully populated without missing records.")
        else:
            st.dataframe(missing_df, use_container_width=True)
            
        st.markdown(
            """
            > [!NOTE]
            > **Imputation Strategy Rationale:**
            > - **Numerical Features:** Imputed using **Median** (via `SimpleImputer(strategy='median')`), which is robust against extreme outliers and skewed distributions like student absences.
            > - **Categorical Features:** Imputed using **Most Frequent** (`SimpleImputer(strategy='most_frequent')`) to preserve valid categorical mode levels without introducing synthetic tokens.
            """
        )
        
    # TAB 3: DUPLICATE DETECTION
    with tab_duplicates:
        st.markdown("### 👥 Duplicate Record Audit")
        dup_count, dup_rows = detect_duplicates(df)
        if dup_count == 0:
            st.success("✅ **Zero Duplicate Records Found.** Every row in the active dataset represents a unique student observation.")
        else:
            st.warning(f"⚠️ Found **{dup_count}** duplicate records.")
            st.dataframe(dup_rows, use_container_width=True)
            
    # TAB 4: OUTLIER DETECTION
    with tab_outliers:
        st.markdown("### 📈 Statistical Outlier Detection")
        st.markdown(
            "Identifies values outside normal statistical fences using the **Tukey Interquartile Range (IQR)** method "
            "($Q_1 - 1.5 \\times IQR$ to $Q_3 + 1.5 \\times IQR$) and the **Z-Score Method** ($|Z| > 3$)."
        )
        
        num_cols = df.select_dtypes(include=["number"]).columns.tolist()
        selected_col = st.selectbox("Select Numerical Feature to Inspect:", options=num_cols, index=num_cols.index("absences") if "absences" in num_cols else 0)
        
        iqr_report = detect_outliers_iqr(df, [selected_col])
        z_report = detect_outliers_zscore(df, threshold=3.0, columns=[selected_col])
        
        col_iqr, col_z = st.columns(2)
        with col_iqr:
            st.markdown(f"**IQR Method ({selected_col}):**")
            info_iqr = iqr_report[selected_col]
            st.write(f"- Outliers detected: **{info_iqr['count']} ({info_iqr['percentage']}%)**")
            st.write(f"- $Q_1$: {info_iqr['q1']}, $Q_3$: {info_iqr['q3']}, $IQR$: {info_iqr['iqr']}")
            st.write(f"- Fences: **[{info_iqr['lower_bound']}, {info_iqr['upper_bound']}]**")
            if info_iqr['count'] > 0:
                st.write(f"- Sample outlier values: {info_iqr['sample_values']}")
                
        with col_z:
            st.markdown(f"**Z-Score Method (|Z| > 3, {selected_col}):**")
            info_z = z_report[selected_col]
            st.write(f"- Extreme outliers detected: **{info_z['count']} ({info_z['percentage']}%)**")
            st.write(f"- Mean: {info_z.get('mean', 'N/A')}, Std Dev: {info_z.get('std', 'N/A')}")
            if info_z['count'] > 0:
                st.write(f"- Sample values: {info_z['sample_values']}")
                
        # Box plot
        fig_box = px.box(
            df,
            y=selected_col,
            points="all",
            title=f"Box Plot & Outlier Spread for {selected_col}",
            color_discrete_sequence=[config.THEME_COLORS["primary"]]
        )
        fig_box = apply_academic_styling(fig_box, f"Outlier Diagnostic: {selected_col}", y_label=selected_col)
        st.plotly_chart(fig_box, use_container_width=True)
        
    # TAB 5: PIPELINE ARCHITECTURE
    with tab_pipeline:
        st.markdown("### ⚙️ Scikit-Learn ColumnTransformer Architecture")
        st.markdown(
            "To guarantee complete reproducibility and prevent data leakage, all feature scaling "
            "and categorical encoding are encapsulated within a `ColumnTransformer` pipeline:"
        )
        st.code(
            """
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler, OneHotEncoder

# Numerical Pipeline
num_pipeline = Pipeline([
    ('imputer', SimpleImputer(strategy='median')),
    ('scaler', StandardScaler())
])

# Categorical Pipeline
cat_pipeline = Pipeline([
    ('imputer', SimpleImputer(strategy='most_frequent')),
    ('encoder', OneHotEncoder(handle_unknown='ignore', sparse_output=False))
])

# Full ColumnTransformer Preprocessor
preprocessor = ColumnTransformer(
    transformers=[
        ('num', num_pipeline, numerical_features),
        ('cat', cat_pipeline, categorical_features)
    ],
    remainder='drop'
)
            """,
            language="python"
        )
        st.info("💡 When training models, `preprocessor.fit_transform()` is invoked strictly on training splits, and `preprocessor.transform()` on test folds, preventing any forward leakage of distribution statistics.")
