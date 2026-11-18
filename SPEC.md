# Specification: Student Performance Prediction and Early Warning System Using Machine Learning

## 1. Problem Statement
Educational institutions often struggle to identify at-risk students before final examinations occur. Traditional evaluation happens post-hoc when interventions are too late. This project provides a production-grade academic Machine Learning system developed entirely in Python and Streamlit, utilizing the UCI Student Performance Datasets (Mathematics and Portuguese). The system offers dual modeling paradigms:
1. **Regression**: Predicting exact final grade $G3 \in [0, 20]$.
2. **Classification**: Predicting academic status (Pass: $G3 \ge 10$, Fail: $G3 < 10$).
3. **Early Warning System**: Strict temporal feature segregation (Early Warning mode without midterms $G1/G2$ vs. Academic Performance mode with $G1/G2$), preventing target leakage and providing early risk intervention.
4. **Explainable AI (XAI)**: Feature contribution breakdown explaining why each student was flagged.
5. **Fairness & Demographic Audit**: Group-level fairness metrics across gender, location, parental education, and school.
6. **Unsupervised Clustering**: K-Means and Hierarchical Clustering for behavioral profiling.
7. **Ensemble Validation**: Random Forest vs Decision Tree with 5-Fold Stratified Cross-Validation.
8. **Persistence & Reporting**: SQLite prediction database, CSV/Excel/PDF export.

## 2. Boundaries & Non-Goals
- Python only. No JavaScript/React/Node/PHP frontend or external microservices.
- No data fabrication: all metrics derived from real experimental evaluation on UCI datasets.
- Target leakage prevention: $G3$ is never an input feature.
- Disparities in predictions across demographic groups are evaluated rigorously without simplistic claims of algorithmic discrimination.

## 3. Data Architecture
- **UCI Datasets**: `student-mat.csv` (395 records) and `student-por.csv` (649 records), semicolon-delimited, 33 columns.
- **Custom Uploads**: Supports user-provided CSV with automated schema validation.
- **Target Variables**:
  - Regression Target: `G3` (continuous 0-20).
  - Classification Target: `passed` ($1$ if $G3 \ge 10$, $0$ if $G3 < 10$).
- **Prediction Modes**:
  - `Early Warning`: Excludes `G1` and `G2` (features: 30 demographic, behavioral, and attendance variables).
  - `Academic Performance`: Includes `G1` and `G2` (interim exam scores).

## 4. Key Modules & Interfaces
1. `config.py`: Centralized parameters, paths, column definitions, and UI styles.
2. `modules/data_loader.py`: Semicolon/comma auto-detection, schema verification, caching.
3. `modules/data_cleaning.py`: Missing values, outliers, duplicate checks, Pipeline with ColumnTransformer (`SimpleImputer`, `StandardScaler`, `OneHotEncoder`).
4. `modules/eda.py`: Plotly charts, correlation heatmap, distributions, automatic observations.
5. `modules/regression.py`: Simple Linear Regression (1 feature) & Multiple Linear Regression (multi-feature). Metrics: MAE, MSE, RMSE, $R^2$.
6. `modules/classification.py`: Logistic Regression, Decision Tree, SVM. Metrics: Accuracy, Precision, Recall (Fail focus), F1, ROC-AUC, Confusion Matrix.
7. `modules/fairness.py`: Demographic subgroup audit (Gender, School, Address, Medu/Fedu). Disparate impact, equal opportunity, false alarm rate.
8. `modules/clustering.py`: K-Means & Hierarchical Clustering, Elbow method, Silhouette score, Dendrogram, automated cluster profiling.
9. `modules/ensemble.py`: Random Forest vs Decision Tree, 5-Fold Stratified CV, feature importances, joblib persistence.
10. `modules/explainability.py`: Feature contribution analysis (coefficients, feature importances, permutation importances), human-readable risk narratives.
11. `modules/prediction.py`: Interactive inference engine with 3-tier risk categories (Low, Moderate, High) and personalized recommendations.
12. `modules/database_manager.py`: SQLite operations (`predictions.db`) for prediction history, filtering, deletion, and export.
13. `modules/report_generator.py`: PDF (ReportLab), Excel (Openpyxl), CSV report generators.
14. `pages/`: 12 Streamlit page modules rendered via `app.py`.
15. `tests/`: Automated unit and integration test suite (`pytest`).

## 5. Acceptance Criteria
- All 10 academic project modules fully implemented and functional.
- Zero external frontend frameworks (100% Python Streamlit).
- Both UCI Math and Portuguese datasets supported independently + dataset comparison.
- Early Warning mode and Academic Performance mode properly segregated.
- All unit and integration tests passing (`pytest tests/`).
- Streamlit application launches cleanly and navigates all 12 views without runtime errors.
