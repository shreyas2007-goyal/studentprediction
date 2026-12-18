# Student Performance Prediction and Early Warning System (Enterprise MERN Stack + Python ML Engine)

[![React 18](https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite-61DAFB.svg)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Backend-Node.js%20%26%20Express-339933.svg)](https://nodejs.org/)
[![MongoDB](https://img.shields.io/badge/Database-MongoDB%20%26%20Mongoose-47A248.svg)](https://www.mongodb.com/)
[![Tailwind CSS](https://img.shields.io/badge/Styling-Tailwind%20CSS-06B6D4.svg)](https://tailwindcss.com/)
[![Scikit-Learn](https://img.shields.io/badge/ML-Python%20Scikit--Learn-F7931E.svg)](https://scikit-learn.org/)
[![License: Academic](https://img.shields.io/badge/License-Academic%20Project-green.svg)]()

> A production-grade, enterprise MERN (MongoDB, Express, React, Node.js) platform coupled with a Scikit-Learn Python microservice designed to model student academic trajectories, classify Pass/Fail status ($G3 \ge 10$), detect academically at-risk students before examinations, audit algorithmic fairness across demographic groups, and provide explainable AI (XAI) feature contribution narratives.

---

### 1-Click Launch on Windows
Double-click **`run_mern.bat`** to start all services and automatically launch the dashboard at **`http://localhost:3000`**!

---

## Table of Contents
1. [Project Overview](#1-project-overview)
2. [Problem Statement](#2-problem-statement)
3. [Project Objectives](#3-project-objectives)
4. [Dataset Specifications](#4-dataset-specifications)
5. [Technology Stack](#5-technology-stack)
6. [System Architecture](#6-system-architecture)
7. [Machine Learning Workflow](#7-machine-learning-workflow)
8. [The 10 Academic Modules](#8-the-10-academic-modules)
9. [Model Evaluation Methodology](#9-model-evaluation-methodology)
10. [Explainable AI (XAI) & Fairness Auditing](#10-explainable-ai-xai--fairness-auditing)
11. [Installation & Windows Setup Guide](#11-installation--windows-setup-guide)
12. [Execution & Usage Guide](#12-execution--usage-guide)
13. [Academic Algorithm Theory](#13-academic-algorithm-theory)
14. [Viva Voce Defense Guide & FAQ](#14-viva-voce-defense-guide--faq)
15. [Limitations & Future Scope](#15-limitations--future-scope)
16. [References](#16-references)

---

## 1. Project Overview
Educational institutions face significant challenges in detecting academic struggle before final examinations. Traditional evaluations rely on post-hoc exam results when pedagogical interventions are too late. 

The **Student Performance Prediction and Early Warning System** bridges this divide by providing dual predictive capabilities:
1. **Regression Engine:** Predicts exact final numerical examination grades ($G3 \in [0, 20]$).
2. **Classification Engine:** Predicts Pass ($G3 \ge 10$) versus Fail ($G3 < 10$) status, calculating calibrated failure probabilities $P(\text{Fail})$.
3. **Temporal Early-Warning Mode:** Excludes midterm grades ($G1, G2$), utilizing only enrollment and pre-exam behavioral data to forecast outcomes early in the semester.
4. **Explainable AI (XAI):** Generates local feature contributions and human-readable narratives explaining why an individual student was flagged.
5. **Algorithmic Fairness Audit:** Evaluates demographic parity, equal opportunity, and disparate impact ratios across gender, school, urban/rural residence, and parental education.
6. **Student Clustering:** Unsupervised behavioral segmentation via K-Means and Hierarchical Clustering with automated, data-driven profiling.

---

## 2. Problem Statement
Institutional datasets frequently exhibit class imbalance, high-dimensional categorical features, and complex socioeconomic confounders. Additionally, standard machine learning prototypes often suffer from:
- **Target Leakage:** Unintentionally including future academic indicators ($G1, G2, G3$) when evaluating early-stage risk.
- **Unchecked Algorithmic Disparities:** Reinforcing historical disparities against marginalized demographic subgroups without ethical auditing.
- **Black-Box Opacity:** Presenting risk scores without explainable justification to academic advisors and students.

This system provides a rigorous, leak-free, modular architecture satisfying institutional academic requirements.

---

## 3. Project Objectives
- Implement dual machine learning paradigms (Continuous Regression and Binary Classification).
- Support independent analysis of both official UCI Student cohorts: **Mathematics** (`student-mat.csv`) and **Portuguese Language** (`student-por.csv`).
- Deliver a dedicated side-by-side comparative analysis detailing why models must not be naively merged or evaluated solely on raw accuracy.
- Enforce strict prevention of data leakage through Scikit-Learn `ColumnTransformer` pipelines.
- Integrate unsupervised clustering (K-Means and Hierarchical Agglomerative) with automated descriptive labeling.
- Provide interactive individual student diagnostics with personalized academic intervention recommendations.
- Persist prediction audits in an ACID-compliant local SQLite database with multi-format reporting (PDF, Excel, CSV).

---

## 4. Dataset Specifications
The system utilizes the official **UCI Machine Learning Student Performance Dataset** (Cortez and Silva, 2008), comprising 33 attributes collected via school reports and questionnaires:

| Feature Name | Description | Values / Scale |
| :--- | :--- | :--- |
| `school` | Student's school | `"GP"` (Gabriel Pereira), `"MS"` (Mousinho da Silveira) |
| `sex` | Student's sex | `"F"` (Female), `"M"` (Male) |
| `age` | Student's age | Numeric: $15$ to $22$ |
| `address` | Home address type | `"U"` (Urban), `"R"` (Rural) |
| `famsize` | Family size | `"LE3"` ($\le 3$), `"GT3"` ($> 3$) |
| `Pstatus` | Parent's cohabitation status | `"T"` (Living together), `"A"` (Apart) |
| `Medu` / `Fedu` | Mother's / Father's education | $0$: None, $1$: 4th Grade, $2$: 5th-9th, $3$: Secondary, $4$: Higher Ed |
| `Mjob` / `Fjob` | Mother's / Father's occupation | `"teacher"`, `"health"`, `"services"`, `"at_home"`, `"other"` |
| `reason` | Reason for school choice | `"home"`, `"reputation"`, `"course"`, `"other"` |
| `guardian` | Primary guardian | `"mother"`, `"father"`, `"other"` |
| `traveltime` | Home to school travel time | $1$: $<15$ min, $2$: $15-30$ min, $3$: $30-60$ min, $4$: $>60$ min |
| `studytime` | Weekly study time | $1$: $<2$ hrs, $2$: $2-5$ hrs, $3$: $5-10$ hrs, $4$: $>10$ hrs |
| `failures` | Prior course failures | Numeric: $0, 1, 2, 3$ ($n$ if $1 \le n < 3$, else $4$) |
| `schoolsup` / `famsup` | Extra school / family support | Binary: `"yes"`, `"no"` |
| `paid` | Extra paid subject classes | Binary: `"yes"`, `"no"` |
| `activities` | Extracurricular activities | Binary: `"yes"`, `"no"` |
| `higher` | Aims for higher education | Binary: `"yes"`, `"no"` |
| `internet` | Home internet access | Binary: `"yes"`, `"no"` |
| `famrel` | Family relationship quality | Scale: $1$ (Very Bad) to $5$ (Excellent) |
| `freetime` / `goout` | Free time / Going out | Scale: $1$ (Very Low) to $5$ (Very High) |
| `Dalc` / `Walc` | Workday / Weekend alcohol | Scale: $1$ (Very Low) to $5$ (Very High) |
| `health` | Current health status | Scale: $1$ (Very Bad) to $5$ (Very Good) |
| `absences` | School absences | Numeric: $0$ to $93$ |
| `G1` / `G2` | Period 1 & 2 exam scores | Scale: $0$ to $20$ (Interim features) |
| `G3` | Final examination grade | Scale: $0$ to $20$ (**Output Target**) |

---

## 5. Technology Stack
Developed **100% in Python**. No external frontend build frameworks (React, Node.js, npm, PHP) are required.

- **Python 3.11 / 3.12:** Core language
- **FastAPI (v0.110+) & Uvicorn:** High-performance asynchronous Python web server & REST API
- **Executive Obsidian Dark UI:** Custom responsive HTML5/Tailwind CSS/FontAwesome dashboard with glassmorphism cards and live interactive controls
- **Pandas (v2.0+) & NumPy (v1.24+):** Data transformation and vectorized numerical computation
- **Scikit-Learn (v1.4+):** Preprocessing pipelines, estimators, metrics, and model validation
- **SciPy (v1.12+):** Statistical hypothesis testing (Pearson correlation, p-values) and Hierarchical Clustering
- **Plotly.js & Plotly (v5.20+):** Responsive, interactive charts with custom dark-mode styling
- **ReportLab (v4.1+):** Programmatic institutional PDF report compilation
- **OpenPyXL & XlsxWriter:** Multi-sheet Excel report exports
- **SQLite3:** Embedded transactional database for prediction audit trails
- **Joblib:** Pipeline serialization and deserialization
- **PyTest:** Automated unit and integration testing suite (21/21 passing)

---

## 6. System Architecture
```
Student_Performance_Prediction/
│
├── run_app.bat                 # 1-Click Windows Launcher (Auto-opens browser)
├── app.py                      # FastAPI REST API & Server Router
├── config.py                   # Central parameters, thresholds & color palettes
├── requirements.txt            # Dependency manifest
├── README.md                   # Complete academic documentation
├── SPEC.md                     # System specifications
├── PLAN.md                     # Atomic task breakdown & tracking
│
├── templates/
│   └── index.html              # Modern Obsidian Dark-Mode Executive Dashboard
│
├── static/                     # Static styling, icons, and assets
│
├── data/
│   ├── student-mat.csv         # Mathematics course cohort (N=395)
│   ├── student-por.csv         # Portuguese language cohort (N=649)
│   └── uploaded/               # Validated custom CSV uploads
│
├── models/                     # Persisted joblib model artifacts
│   ├── regression/
│   ├── classification/
│   ├── clustering/
│   └── preprocessors/
│
├── database/
│   └── predictions.db          # SQLite persistent predictions history
│
├── modules/                    # Pure Python core domain logic
│   ├── data_loader.py          # CSV parsing, delimiter sniffer & cohort comparator
│   ├── data_cleaning.py        # Imputation, IQR/Z-score outlier detection, pipelines
│   ├── eda.py                  # Statistical summaries & automated observations
│   ├── regression.py           # Simple & Multiple Linear Regression
│   ├── classification.py       # Logistic, Decision Tree, Support Vector Machine
│   ├── fairness.py             # Demographic subgroup auditing & 4/5ths rule
│   ├── clustering.py           # K-Means, Hierarchical Clustering & Dendrograms
│   ├── ensemble.py             # Random Forest & 5-Fold Stratified Cross-Validation
│   ├── evaluation.py           # Multi-model leaderboard & educational confusion matrix
│   ├── explainability.py       # Local feature contribution (XAI) & narratives
│   ├── prediction.py           # Dual-mode inference engine & interventions
│   ├── database_manager.py     # SQLite persistence operations
│   └── report_generator.py     # Institutional PDF (ReportLab) & Excel exporter
│
├── utils/
│   ├── visualizations.py       # Standardized Plotly styling & colorways
│   ├── validation.py           # Schema & input range validation
│   └── helpers.py              # Export formatting & badge generators
│
├── reports/                    # Generated PDF reports
└── tests/                      # Automated test suite (21 unit/integration tests)
    ├── test_data_cleaning.py
    ├── test_models.py
    └── test_prediction.py
```

---

## 7. Machine Learning Workflow

```
   ┌───────────────────────┐
   │ Official UCI Datasets │ (student-mat.csv / student-por.csv / Custom CSV)
   └───────────────────────┘
               │
               ▼
   ┌───────────────────────┐
   │ Smart Data Ingestion  │ (Auto-detect semicolon vs comma, validate required schema)
   └───────────────────────┘
               │
               ▼
   ┌───────────────────────┐
   │ Preprocessing Pipeline│ (SimpleImputer + StandardScaler + OneHotEncoder)
   └───────────────────────┘
               │
               ▼
   ┌───────────────────────┐
   │ Temporal Mode Filter  │ ──► [Early Warning Mode]: Excludes G1, G2 (30 Features)
   └───────────────────────┘ ──► [Academic Stage Mode]: Includes G1, G2 (32 Features)
               │
      ┌────────┴────────┐
      ▼                 ▼
┌──────────────┐ ┌──────────────┐
│  REGRESSION  │ │CLASSIFICATION│
│  Target: G3  │ │Target: Passed│ (G3 >= 10: Pass, G3 < 10: Fail)
└──────────────┘ └──────────────┘
      │                 │
      ▼                 ▼
┌──────────────┐ ┌──────────────┐
│OLS / Multivar│ │Logistic, Tree│
│Linear Regress│ │SVM, Rand. For│
└──────────────┘ └──────────────┘
      │                 │
      └────────┬────────┘
               ▼
   ┌───────────────────────┐
   │ 5-Fold Stratified CV  │ (Leak-free evaluation, Mean ± Std Dev)
   └───────────────────────┘
               │
               ▼
   ┌───────────────────────┐
   │ Explainable AI (XAI)  │ (Local feature contributions + Natural language narrative)
   └───────────────────────┘
               │
               ▼
   ┌───────────────────────┐
   │ Risk Interventions    │ (Low / Moderate / High Risk + Tailored pedagogical actions)
   └───────────────────────┘
               │
               ▼
   ┌───────────────────────┐
   │ SQLite / PDF Reports  │ (Transaction persistence in predictions.db + ReportLab PDF)
   └───────────────────────┘
```

---

## 8. The 10 Academic Modules

### Module 1: ML Type and Workflow
- Explains the mathematical and practical difference between Regression (continuous grade prediction on a 0–20 scale) and Classification (discrete Pass/Fail boundary at 10.0).
- Prevents target leakage by segregating early-warning features from later-stage examination scores.

### Module 2: Data Loading and Cleaning
- Auto-detects delimiters (semicolon, comma, tab).
- Audits missing values, duplicates, and statistical outliers (Tukey IQR and Z-scores).
- Implements an automated Scikit-Learn `ColumnTransformer` preprocessing pipeline with before-and-after verification tables.

### Module 3: Exploratory Data Analysis (EDA)
- Analyzes academic determinants (study duration, absenteeism, failure history, educational support).
- Investigates socioeconomic and personal factors (gender, parental education, address, family relationship quality).
- Renders Pearson correlation heatmaps, box plots, scatter plots with OLS trendlines, and dynamically generates 8 empirical observations without false causal claims.

### Module 4: Bias and Fairness Analysis
- Evaluates group-level fairness metrics across sensitive attributes (`sex`, `school`, `address`, `Medu`, `famsize`).
- Calculates Group Accuracy, Precision, Recall, False Positive Rate (FPR), False Negative Rate (FNR), and Selection Rate.
- Computes standard fairness indices: **Disparate Impact Ratio** (EEOC 80% rule), **Equal Opportunity Difference**, and **Predictive Parity Difference**.

### Module 5: Regression Analysis
- **Simple Linear Regression:** Univariate Ordinary Least Squares (OLS) exploring individual relationships against $G3$.
- **Multiple Linear Regression:** Full multivariate regression with standardized coefficients, residual plots, and metrics ($MAE, MSE, RMSE, R^2$).

### Module 6: Classification Analysis
- Implements **Logistic Regression**, **Decision Tree Classifier**, and **Support Vector Machine (SVM)**.
- Evaluates Accuracy, Precision, Recall, F1-Score, Confusion Matrix, and ROC-AUC curves.
- Discusses why **Fail Recall** (identifying failing students) is the prioritized metric in early warning systems.

### Module 7: Classification Metrics
- Side-by-side leaderboard ranking models across customizable metrics.
- Educational translation of confusion matrix quadrants: True Positives (correct pass), True Negatives (caught at-risk), False Positives (dangerous miss), False Negatives (harmless false alarm).

### Module 8: Student Clustering
- Unsupervised learning via **K-Means** and **Hierarchical Agglomerative Clustering**.
- Diagnostics: **Elbow Method (Inertia)** and **Silhouette Coefficient Analysis** ($K=2$ to $8$).
- Dendrogram visualization via Ward linkage.
- Assigns data-driven descriptive labels (e.g. *High Academic Achievers*, *Students Requiring Academic Intervention*) derived from real cluster centroids.

### Module 9: Ensemble Learning and Validation
- Compares **Random Forest Classifier** against a single Decision Tree.
- Conducts leak-free **5-Fold Stratified Cross-Validation** reporting Mean ± Standard Deviation.
- Extracts Mean Decrease in Impurity (Gini Importance) and audits generalization gaps for overfitting.

### Module 10: End-to-End Student Risk Prediction & XAI
- Interactive student diagnostic form with pre-configured personas.
- Evaluates failure probability $P(\text{Fail})$, projected grade, and assigns risk tiers:
  - **Low Risk:** $P(\text{Fail}) < 35\%$
  - **Moderate Risk:** $35\% \le P(\text{Fail}) < 60\%$
  - **High Risk:** $P(\text{Fail}) \ge 60\%$
- Local feature contribution breakdown and tailored pedagogical interventions.

---

## 9. Model Evaluation Methodology
To guarantee scientific validity, the following standards are strictly enforced:
- **Reproducibility:** Seeded random states (`random_state=42`) across all train-test splits and estimators.
- **Stratified Sampling:** Ensures the test split preserves the exact Pass/Fail ratio of the training cohort.
- **Leak-Free Preprocessing:** All imputers and scalers are fitted exclusively on the training folds and applied to test folds.
- **Asymmetric Cost Evaluation:** Evaluates the trade-off between Recall on the Fail class (catching students needing help) and Precision (minimizing advisor workload).

---

## 10. Explainable AI (XAI) & Fairness Auditing
For every prediction, the XAI engine computes:
1. **Directional Impact:** Distinguishes risk drivers (pushing toward failure, e.g. past failures, low study time) from protective factors (pushing toward success, e.g. higher education aspirations, positive family support).
2. **Natural Language Narrative:** An institutional assessment narrative explaining why the student was categorized into their risk tier.
3. **Local Contribution Waterfall:** Diverging bar chart displaying standardized feature weights for that specific student.

---

## 11. Installation & Windows Setup Guide

### Prerequisites
- Windows 10 or 11
- Python 3.11 or 3.12 installed on your system

### Step-by-Step Setup
Open **PowerShell** in the project directory (`D:\IBMMMMMMMMMMM`):

```powershell
# 1. Create a Python virtual environment
py -m venv penv

# 2. Activate the virtual environment
.\penv\Scripts\activate

# 3. Upgrade pip package installer
python -m pip install --upgrade pip

# 4. Install all dependencies
pip install -r requirements.txt
```

---

## 12. Execution & Usage Guide

### 1-Click Launch (Windows)
Double-click **`run_app.bat`** in the project directory.
This script automatically:
1. Validates the Python virtual environment (`penv`).
2. Activates the environment.
3. Automatically opens your default web browser to `http://localhost:8501`.
4. Boots the high-performance FastAPI analytics server.

### Manual Launch via Terminal
Open **PowerShell** or **Command Prompt** in `D:\IBMMMMMMMMMMM`:
```powershell
# 1. Activate the virtual environment
.\penv\Scripts\activate

# 2. Launch the executive web dashboard
python -m uvicorn app:app --host 127.0.0.1 --port 8501
```
The executive dashboard is instantly accessible at **`http://localhost:8501`**.

### Running Automated Tests
The application includes 21 automated unit and integration tests covering data cleaning, model training, cross-validation, database persistence, and PDF report generation:
```powershell
.\penv\Scripts\python.exe -m pytest tests -v
```

---

## 13. Academic Algorithm Theory

### 1. Multiple Linear Regression (Ordinary Least Squares)
- **Equation:** $\hat{y} = \beta_0 + \sum_{j=1}^p \beta_j x_j$
- **Optimization:** Minimizes the residual sum of squares:
  $$J(\beta) = \sum_{i=1}^N (y_i - \hat{y}_i)^2$$
- **Assumptions Tested:** Linearity, independence of errors, homoscedasticity, and absence of severe multicollinearity.

### 2. Logistic Regression (Binary Classification)
- **Model:** Models the log-odds of passing:
  $$\ln\left(\frac{p}{1-p}\right) = \mathbf{w}^T \mathbf{x} + b \implies P(Y=1|\mathbf{x}) = \frac{1}{1 + e^{-(\mathbf{w}^T \mathbf{x} + b)}}$$
- **Loss:** Binary cross-entropy optimized via L-BFGS with L2 regularization:
  $$\mathcal{L} = -\frac{1}{N} \sum_{i=1}^N \left[ y_i \ln(\hat{p}_i) + (1 - y_i) \ln(1 - \hat{p}_i) \right]$$

### 3. Decision Tree Classifier (CART)
- **Splitting Criterion:** Evaluates candidate splits using Gini Impurity:
  $$I_G(t) = 1 - \sum_{k=1}^K p(k|t)^2$$
- **Regularization:** Constrains tree depth (`max_depth=5`) and minimum split samples (`min_samples_split=5`) to prevent overfitting.

### 4. Support Vector Machine (SVM)
- **Formulation:** Identifies the maximum-margin hyperplane separating classes in feature space:
  $$\min_{\mathbf{w}, b} \frac{1}{2} \|\mathbf{w}\|^2 + C \sum_{i=1}^N \xi_i \quad \text{s.t.} \quad y_i (\mathbf{w}^T \phi(\mathbf{x}_i) + b) \ge 1 - \xi_i$$
- **RBF Kernel:** Handles non-linear decision boundaries:
  $$K(\mathbf{x}_i, \mathbf{x}_j) = \exp(-\gamma \|\mathbf{x}_i - \mathbf{x}_j\|^2)$$

### 5. Random Forest Ensemble
- **Bagging & Random Subspacing:** Trains $B=100$ decorrelated decision trees on bootstrap samples. Ensemble prediction is:
  $$\hat{y} = \text{mode}\left( f_1(\mathbf{x}), f_2(\mathbf{x}), \dots, f_B(\mathbf{x}) \right)$$
- **Variance Reduction:** By selecting a random subset of features $m = \sqrt{p}$ at each node, trees remain decorrelated, reducing variance without increasing bias.

### 6. K-Means & Hierarchical Clustering
- **K-Means:** Partitions students into $K$ Voronoi cells minimizing within-cluster inertia:
  $$W(C) = \sum_{k=1}^K \sum_{\mathbf{x}_i \in C_k} \|\mathbf{x}_i - \boldsymbol{\mu}_k\|^2$$
- **Hierarchical (Ward Linkage):** Merges pairs of clusters that minimize the increase in total within-cluster variance.

---

## 14. Viva Voce Defense Guide & FAQ

### Q1: How did you prevent target leakage?
**Answer:** Target leakage was prevented through three structural safeguards:
1. The target variable $G3$ and derived status `passed` were completely removed from feature matrices.
2. In **Early Warning Mode**, interim exam scores $G1$ and $G2$ were excluded because they are unavailable at enrollment.
3. Preprocessing transformations (imputation, scaling, one-hot encoding) were encapsulated in Scikit-Learn pipelines fit strictly on training splits.

### Q2: Why is raw accuracy misleading for academic risk prediction?
**Answer:** In imbalanced cohorts (e.g. Portuguese where 84.6% pass), a trivial majority-class classifier achieves 84.6% accuracy while catching zero failing students. Furthermore, early warning errors have asymmetric costs: a missed failing student suffers academic failure, whereas a false alarm merely provides tutoring. Therefore, **Fail Recall** and **Macro F1** are the primary evaluation metrics.

### Q3: Why should Mathematics and Portuguese datasets not be merged?
**Answer:** The cohorts represent two distinct disciplines with different grading standards, failure rates (32.9% in Math vs. 15.4% in Portuguese), and tutoring rates (41.0% vs. 9.9%). Furthermore, 382 students appear in both datasets; naive merging causes sample duplication and confounds subject-specific predictors.

### Q4: Does a Disparate Impact Ratio below 0.80 prove algorithmic bias?
**Answer:** Not necessarily. In institutional predictive modeling, prediction disparities often reflect historical socioeconomic differences in the data (e.g. parental education levels, rural commute times). The model reflects empirical distributions rather than malicious design. However, calculating disparate impact ensures institutions allocate support equitably.

---

## 15. Limitations & Future Scope
- **Dataset Scope:** The dataset originates from two Portuguese public secondary schools. Generalization to higher education or other cultural contexts requires local recalibration.
- **Self-Reported Attributes:** Features such as alcohol consumption and study time are self-reported and subject to response bias.
- **Future Scope:** Integrating time-series learning management system (LMS) clickstream data, automated SMS/email advisor alerts, and active learning feedback loops.

---

## 16. References
1. Cortez, P., & Silva, A. M. G. (2008). *Using data mining to predict secondary school student performance.* In Proceedings of 5th Annual Future Business Technology Conference (pp. 5-12).
2. Pedregosa, F., et al. (2011). *Scikit-learn: Machine Learning in Python.* Journal of Machine Learning Research, 12, 2825-2830.
3. Barocas, S., Hardt, M., & Narayanan, A. (2019). *Fairness and Machine Learning: Limitations and Opportunities.* MIT Press.
4. Lundberg, S. M., & Lee, S. I. (2017). *A unified approach to interpreting model predictions.* Advances in Neural Information Processing Systems (NeurIPS 2017).

---

## 17. Vercel Deployment & Visitor Dataset Support

Live Production URL: **https://studentprediction-chi.vercel.app**

This repository is preconfigured for automatic GitHub → Vercel deployment (`vercel.json` + `.python-version` pinning Python `3.12` + unified ASGI entrypoint `api/index.py` + Vite React static frontend `client/dist`):

- **Unified Serverless API (`api/index.py`)**: Serves `/api/health`, `/api/auth/*`, `/api/stats`, `/api/predictions*`, and all `/api/ml/*` analytics/ML/chart-export routes cleanly inside a 60s Python Serverless Function (`requirements.txt`).
- **Visitor Dataset Isolation**: Every browser visitor receives an isolated `X-Workspace-Id` session. Uploading any custom `.csv`, `.tsv`, `.txt`, `.xlsx`, `.xls`, or `.docx` dataset via **Put Dataset** / **Upload CSV** reconfigures charts, data cleaning, EDA, regression/classification training, predictions, and chart downloads (PNG/JPEG) onto that visitor's uploaded dataset cleanly with automatic stateless cold-start re-sync (`/api/ml/workspace/sync`).
- **Required & Optional Vercel Environment Variables** *(Production & Preview)*:
  - `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` — Enables Vercel Fluid Compute Large Functions for the Scikit-Learn + SciPy + Pandas + Matplotlib runtime bundle.
  - `AUTH_SECRET` — Random secret key for signing persistent login session tokens.
  - `GOOGLE_CLIENT_ID` *(optional)* — Google OAuth Web Client ID if live Google Sign-In is enabled on your Vercel domain.

