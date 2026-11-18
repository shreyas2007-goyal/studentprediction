# Implementation Plan: Student Performance Prediction and Early Warning System

## Phase 1: Core Configuration, Data Loader, and Cleaning Pipeline
- [x] Task 1.1: Create `config.py` with all constants, feature groups, paths, and UI theme settings.
  - *Verification*: Import in python and check variables.
- [x] Task 1.2: Implement `utils/validation.py` for dataset schema validation and input range checking.
  - *Verification*: Test validating standard dataset vs malformed DataFrame.
- [x] Task 1.3: Implement `modules/data_loader.py` with auto-delimiter detection, UCI datasets loader, and metadata inspection.
  - *Verification*: Load both `student-mat.csv` and `student-por.csv`, asserting shape (395, 33) and (649, 33).
- [x] Task 1.4: Implement `modules/data_cleaning.py` with missing value imputation, outlier detection, ColumnTransformer preprocessing pipeline, and download helper.
  - *Verification*: Run test script checking cleaning outputs and pipeline transformations.

## Phase 2: Exploratory Data Analysis (EDA) and Visualization Engine
- [x] Task 2.1: Implement `utils/visualizations.py` for interactive Plotly layouts, academic color palettes, and consistent styling.
  - *Verification*: Render sample plotly figures.
- [x] Task 2.2: Implement `modules/eda.py` for academic factors, personal/family factors, correlation analysis, and automated statistical observation generator.
  - *Verification*: Generate EDA figures and automated insights on both datasets.

## Phase 3: Machine Learning Modules (Regression, Classification, Evaluation, Fairness)
- [x] Task 3.1: Implement `modules/regression.py` (Simple & Multiple Linear Regression, MAE, MSE, RMSE, R2, actual vs predicted, residuals, coefficients).
  - *Verification*: Train regression models, check metrics and plots.
- [x] Task 3.2: Implement `modules/classification.py` (Logistic Regression, Decision Tree, SVM, stratified split, ROC-AUC, confusion matrix, precision/recall analysis).
  - *Verification*: Train classification models, check recall for Fail class.
- [x] Task 3.3: Implement `modules/evaluation.py` for multi-model comparison table, confusion matrix interpretation, metric picker, and trade-off analysis.
  - *Verification*: Generate comparison table across models.
- [x] Task 3.4: Implement `modules/fairness.py` for demographic fairness audit (Gender, School, Address, Medu/Fedu), disparate impact, equal opportunity, and bias mitigation guide.
  - *Verification*: Run fairness audit on trained models.

## Phase 4: Clustering, Ensembles, Explainability, and Risk Prediction Engine
- [x] Task 4.1: Implement `modules/clustering.py` (K-Means, Hierarchical Clustering, Elbow method, Silhouette score, Dendrogram, automated cluster profiling).
  - *Verification*: Cluster student data and verify cluster labels.
- [x] Task 4.2: Implement `modules/ensemble.py` (Random Forest vs Decision Tree, 5-Fold Stratified CV, feature importances, joblib serialization).
  - *Verification*: Run cross-validation, save and reload models with joblib.
- [x] Task 4.3: Implement `modules/explainability.py` (Feature contributions, positive/negative risk drivers, human-readable narrative generator).
  - *Verification*: Explain sample student prediction.
- [x] Task 4.4: Implement `modules/prediction.py` (Dual mode inference: Early Warning vs Academic Performance, 3-tier risk category: Low/Mod/High, personalized interventions).
  - *Verification*: Test single student risk inference in both modes.

## Phase 5: Database, Reporting, and Test Suite
- [x] Task 5.1: Implement `modules/database_manager.py` (SQLite schema, insert prediction, query, filter by risk, delete, CSV export).
  - *Verification*: Insert dummy prediction, retrieve, search, and delete.
- [x] Task 5.2: Implement `modules/report_generator.py` (PDF generation with ReportLab, Excel export with OpenPyXL, CSV export).
  - *Verification*: Generate sample PDF and Excel files without error.
- [x] Task 5.3: Implement unit and integration tests (`tests/test_data_cleaning.py`, `tests/test_models.py`, `tests/test_prediction.py`).
  - *Verification*: Run `pytest tests/` and verify all tests pass.

## Phase 6: Streamlit UI Pages and Main Dashboard Integration
- [x] Task 6.1: Implement `pages/` (all 12 pages: dashboard, datasets, cleaning, eda, regression, classification, fairness, clustering, model_validation, student_prediction, prediction_history, about).
  - *Verification*: Ensure each page module can be imported and executed cleanly.
- [x] Task 6.2: Implement `app.py` master router with professional sidebar, dataset selector, session state sync, and academic UI theme.
  - *Verification*: Launch Streamlit and test end-to-end user navigation.

## Phase 7: Comprehensive Documentation, Requirements, and Final Verification
- [x] Task 7.1: Write `requirements.txt` with exact compatible versions.
- [x] Task 7.2: Write comprehensive `README.md` meeting all 15 required sections and viva preparation notes.
- [x] Task 7.3: Full system integration verification and final execution instructions.
