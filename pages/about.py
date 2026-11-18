"""
Page 12: About Project, Algorithm Theory & Report Export
Provides system architecture documentation, algorithm mathematical foundations, viva defense guide, and PDF generator.
"""
import streamlit as st
import pandas as pd
import config
from modules.report_generator import generate_pdf_report
from modules.data_loader import get_dataset_metadata
from modules.database_manager import get_all_predictions


def render():
    st.title("📖 Module 12: Project Architecture, Theory & Report Export")
    st.markdown(
        "Academic documentation, machine learning algorithmic foundations, viva preparation notes, "
        "and institutional PDF report generation engine."
    )
    
    tab_report, tab_arch, tab_theory, tab_viva = st.tabs([
        "📄 Institutional PDF Report Generator",
        "🏗️ System Architecture & Workflow",
        "🧠 Machine Learning Algorithm Theory",
        "🎓 Project Viva Defense Guide & FAQ"
    ])
    
    df = st.session_state.get("active_df")
    dataset_name = st.session_state.get("active_dataset_name", "Mathematics")
    
    # TAB 1: PDF REPORT EXPORT
    with tab_report:
        st.markdown("### 📄 Export Comprehensive Academic PDF Report")
        st.markdown(
            "Generate an executive, publication-grade academic report compiling dataset characteristics, "
            "data cleaning audits, model evaluation metrics, clustering profiles, and fairness audits."
        )
        
        if df is not None:
            meta = get_dataset_metadata(df)
            clf_bundle = st.session_state.get("active_single_clf")
            reg_bundle = st.session_state.get("active_mlr_bundle")
            cluster_prof = st.session_state.get("kmeans_profiles")
            recent_preds = get_all_predictions()
            
            if st.button("🔨 Compile Official Institutional PDF Report", type="primary"):
                with st.spinner("Compiling academic analytics, tables, and audit logs into PDF..."):
                    pdf_bytes = generate_pdf_report(
                        dataset_name=dataset_name,
                        metadata=meta,
                        classification_metrics=clf_bundle["metrics"] if clf_bundle else None,
                        regression_metrics=reg_bundle["metrics"] if reg_bundle else None,
                        clustering_profiles=cluster_prof,
                        recent_predictions=recent_preds
                    )
                    
                    st.download_button(
                        label="⬇️ Download Official Institutional PDF Report",
                        data=pdf_bytes,
                        file_name=f"student_performance_academic_report_{dataset_name.lower()}.pdf",
                        mime="application/pdf"
                    )
                    st.success("✅ Academic PDF report compiled successfully!")
        else:
            st.warning("Please load a dataset first.")
            
    # TAB 2: ARCHITECTURE & WORKFLOW
    with tab_arch:
        st.markdown("### 🏗️ Modular Software Architecture")
        st.code(
            """
Student_Performance_Prediction/
│
├── app.py                      # Master Streamlit router & UI layout
├── config.py                   # Centralized parameters, feature sets & paths
├── requirements.txt            # Python dependencies
│
├── data/
│   ├── student-mat.csv         # UCI Mathematics course cohort (N=395)
│   ├── student-por.csv         # UCI Portuguese language cohort (N=649)
│   └── uploaded/               # Validated custom institutional CSV uploads
│
├── models/                     # Serialized pipelines (joblib)
│   ├── regression/
│   ├── classification/
│   ├── clustering/
│   └── preprocessors/
│
├── database/
│   └── predictions.db          # SQLite persistent predictions history
│
├── modules/                    # Pure Python domain logic modules
│   ├── data_loader.py          # Delimiter sniffer & dataset comparative logic
│   ├── data_cleaning.py        # Imputation, IQR/Z-score outliers, ColumnTransformer
│   ├── eda.py                  # Statistical summaries & automated observations
│   ├── regression.py           # Simple & Multiple Linear Regression
│   ├── classification.py       # Logistic, Decision Tree, SVM
│   ├── fairness.py             # Demographic subgroup auditing & 4/5ths rule
│   ├── clustering.py           # K-Means, Hierarchical & Dendrograms
│   ├── ensemble.py             # Random Forest & 5-Fold Stratified Cross-Validation
│   ├── evaluation.py           # Multi-model leaderboard & confusion matrix analysis
│   ├── explainability.py       # Local feature contribution (XAI) & narratives
│   ├── prediction.py           # Dual-mode inference engine & interventions
│   ├── database_manager.py     # SQLite transactional operations
│   └── report_generator.py     # PDF (ReportLab) & Excel multi-sheet export
│
└── pages/                      # 12 Streamlit page modules
            """,
            language="text"
        )
        
        st.markdown("#### 🔄 Machine Learning Lifecycle Workflow")
        st.markdown(
            """
            ```
            ┌─────────────────────┐
            │ Raw UCI CSV Datasets│ ──> [Data Loader: Semicolon Auto-Detect]
            └─────────────────────┘
                       │
                       ▼
            ┌─────────────────────┐
            │ Data Preprocessing  │ ──> [SimpleImputer (Median/Mode) + StandardScaler + OneHotEncoder]
            └─────────────────────┘
                       │
                       ▼
            ┌─────────────────────┐
            │ Feature Segregation │ ──> [Early Warning (30 feats) vs Academic Stage (32 feats)]
            └─────────────────────┘
                       │
            ┌──────────┴──────────┐
            ▼                     ▼
    [Continuous Target G3]   [Binary Target Passed (G3 ≥ 10)]
            │                     │
            ▼                     ▼
    ┌────────────────┐   ┌───────────────────────────────┐
    │  REGRESSION    │   │        CLASSIFICATION         │
    │  (OLS / MLR)   │   │  (Logistic, Tree, SVM, Forest)│
    └────────────────┘   └───────────────────────────────┘
            │                     │
            └──────────┬──────────┘
                       ▼
            ┌─────────────────────┐
            │  Model Validation   │ ──> [5-Fold Stratified CV, ROC-AUC, Fairness Audit]
            └─────────────────────┘
                       │
                       ▼
            ┌─────────────────────┐
            │  Inference Engine   │ ──> [Grade Prediction + P(Fail) + Risk Tier + XAI Narrative]
            └─────────────────────┘
                       │
                       ▼
            ┌─────────────────────┐
            │ SQLite Persistence  │ ──> [predictions.db & ReportLab PDF Export]
            └─────────────────────┘
            ```
            """
        )
        
    # TAB 3: ALGORITHM THEORY
    with tab_theory:
        st.markdown("### 🧠 Mathematical & Theoretical Foundations")
        
        with st.expander("1. Multiple Linear Regression (Ordinary Least Squares)"):
            st.markdown(
                """
                - **Mathematical Model:**  
                  $$\\hat{y} = \\beta_0 + \\beta_1 x_1 + \\beta_2 x_2 + \\dots + \\beta_p x_p + \\epsilon$$
                - **Objective Function:** Minimize the Sum of Squared Residuals (SSR):  
                  $$J(\\beta) = \\sum_{i=1}^N (y_i - \\hat{y}_i)^2 = \\|\\mathbf{y} - \\mathbf{X}\\beta\\|^2$$
                - **Closed-form Solution:** $\\hat{\\beta} = (\\mathbf{X}^T \\mathbf{X})^{-1} \\mathbf{X}^T \\mathbf{y}$
                - **Evaluation Metrics:**
                  - Mean Absolute Error: $MAE = \\frac{1}{N}\\sum |y_i - \\hat{y}_i|$
                  - Root Mean Squared Error: $RMSE = \\sqrt{\\frac{1}{N}\\sum (y_i - \\hat{y}_i)^2}$
                  - Coefficient of Determination: $R^2 = 1 - \\frac{\\sum (y_i - \\hat{y}_i)^2}{\\sum (y_i - \\bar{y})^2}$
                """
            )
            
        with st.expander("2. Logistic Regression (Probabilistic Classification)"):
            st.markdown(
                """
                - **Log-Odds (Logit) Function:**  
                  $$\\ln\\left(\\frac{P(Y=1|X)}{1 - P(Y=1|X)}\\right) = \\mathbf{w}^T \\mathbf{x} + b$$
                - **Sigmoid Activation:**  
                  $$P(Y=1|X) = \\sigma(\\mathbf{w}^T \\mathbf{x} + b) = \\frac{1}{1 + e^{-(\\mathbf{w}^T \\mathbf{x} + b)}}$$
                - **Loss Function:** Binary Cross-Entropy (Log Loss):  
                  $$\\mathcal{L} = -\\frac{1}{N} \\sum_{i=1}^N \\left[ y_i \\ln(\\hat{p}_i) + (1 - y_i) \\ln(1 - \\hat{p}_i) \\right]$$
                """
            )
            
        with st.expander("3. Decision Tree Classifier (CART Algorithm)"):
            st.markdown(
                """
                - **Splitting Criterion (Gini Impurity):**  
                  $$I_G(t) = 1 - \\sum_{k=1}^K p(k|t)^2$$
                  Where $p(k|t)$ is the proportion of class $k$ instances at node $t$.
                - **Gini Gain for Split:**  
                  $$\\Delta I_G = I_G(parent) - \\left( \\frac{N_{left}}{N} I_G(left) + \\frac{N_{right}}{N} I_G(right) \\right)$$
                - **Pruning & Regularization:** Constraining `max_depth` and `min_samples_leaf` prevents trees from memorizing training noise.
                """
            )
            
        with st.expander("4. Support Vector Machine (Maximum Margin Classifier)"):
            st.markdown(
                """
                - **Objective:** Maximize the margin $\\frac{2}{\\|\\mathbf{w}\\|}$ separating Pass and Fail support vectors:  
                  $$\\min_{\\mathbf{w}, b} \\frac{1}{2} \\|\\mathbf{w}\\|^2 + C \\sum_{i=1}^N \\xi_i \\quad \\text{s.t.} \\quad y_i (\\mathbf{w}^T \\phi(\\mathbf{x}_i) + b) \\ge 1 - \\xi_i$$
                - **Radial Basis Function (RBF) Kernel:** Projects non-linear student behavior into infinite-dimensional Hilbert space:  
                  $$K(\\mathbf{x}, \\mathbf{x}') = \\exp\\left(-\\gamma \\|\\mathbf{x} - \\mathbf{x}'\\|^2\\right)$$
                """
            )
            
        with st.expander("5. Random Forest Ensemble (Bagging & Feature Subspacing)"):
            st.markdown(
                """
                - **Bootstrap Aggregating (Bagging):** Fits $B=100$ independent decision trees on bootstrap samples $D_b$ drawn with replacement.
                - **Variance Reduction:** For $B$ trees with pairwise correlation $\\rho$ and variance $\\sigma^2$, ensemble variance is:  
                  $$\\text{Var}(\\bar{f}) = \\rho \\sigma^2 + \\frac{1 - \\rho}{B} \\sigma^2$$
                  Selecting a random subset of features $m = \\sqrt{p}$ at each split drastically lowers $\\rho$, yielding robust generalization.
                """
            )
            
        with st.expander("6. K-Means & Hierarchical Agglomerative Clustering"):
            st.markdown(
                """
                - **K-Means Objective:** Minimize within-cluster variance (Inertia):  
                  $$W(C) = \\sum_{k=1}^K \\sum_{\\mathbf{x}_i \\in C_k} \\|\\mathbf{x}_i - \\boldsymbol{\\mu}_k\\|^2$$
                - **Silhouette Coefficient:** For point $i$, with intra-cluster distance $a(i)$ and nearest-cluster distance $b(i)$:  
                  $$s(i) = \\frac{b(i) - a(i)}{\\max(a(i), b(i))}, \\quad s(i) \\in [-1, 1]$$
                - **Hierarchical Clustering (Ward's Linkage):** Agglomerates cluster pairs that minimize the increase in total within-cluster sum of squares.
                """
            )
            
    # TAB 4: VIVA PREPARATION GUIDE
    with tab_viva:
        st.markdown("### 🎓 Academic Project Viva Defense Guide & FAQ")
        st.markdown(
            "Essential questions and model answers prepared for academic project viva voce examination."
        )
        
        q1 = st.expander("Q1: How did you prevent data leakage / target leakage in your model?")
        with q1:
            st.markdown(
                """
                **Answer:**  
                Target leakage was prevented through two strict methodological measures:
                1. The target variable $G3$ and any directly derived status (e.g. `passed`) were completely excluded from the feature matrix $\\mathbf{X}$.
                2. In **Early Warning Mode**, midterm examination scores $G1$ and $G2$ were explicitly excluded because they do not exist at the time of early intervention.
                3. All data transformations (StandardScaler, OneHotEncoder, SimpleImputer) were implemented via Scikit-Learn `ColumnTransformer` pipelines fitted strictly on training splits.
                """
            )
            
        q2 = st.expander("Q2: Why is raw Accuracy an inadequate metric for evaluating early warning systems?")
        with q2:
            st.markdown(
                """
                **Answer:**  
                Raw accuracy fails under class imbalance. In the Portuguese dataset, 84.6% of students pass. A dummy classifier predicting 'Pass' for all students achieves 84.6% accuracy while catching 0% of failing students.
                Furthermore, the cost of errors is asymmetric: missing a failing student (**False Negative for Fail**) results in academic disaster, while a false alarm (**False Positive for Fail**) simply results in free tutoring check-ins. Therefore, **Fail Recall (Sensitivity)** and **Macro F1-Score** are prioritized.
                """
            )
            
        q3 = st.expander("Q3: Why can't we merge the Mathematics and Portuguese datasets into one large file?")
        with q3:
            st.markdown(
                """
                **Answer:**  
                While both files share attribute names, they represent two completely different academic disciplines with distinct pedagogical grading curves and failure rates (Math fail rate: 32.9% vs. Portuguese: 15.4%). Additionally, 382 students appear in both datasets. Merging without proper multi-level modeling introduces duplicate confounding and hides subject-specific risk factors.
                """
            )
            
        q4 = st.expander("Q4: Does a low Disparate Impact Ratio prove intentional discrimination?")
        with q4:
            st.markdown(
                """
                **Answer:**  
                No. In predictive modeling, disparate prediction rates usually mirror underlying historical and socioeconomic inequalities present in the real world (e.g., uneven distribution of rural internet access or parental education levels). The model reflects statistical patterns in the training data, not intentional algorithmic malice. However, identifying these disparities is essential so institutions can ensure academic interventions are distributed equitably.
                """
            )
