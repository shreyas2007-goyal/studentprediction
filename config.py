"""
Configuration settings for the Student Performance Prediction and Early Warning System.
"""
import os
import tempfile
from pathlib import Path

# Base Paths (Read-Only on Vercel serverless deployments)
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
KAGGLE_DATA_DIR = BASE_DIR / "Kaggle_Datasets"
STUDENT_MAT_PATH = DATA_DIR / "student-mat.csv"
STUDENT_POR_PATH = DATA_DIR / "student-por.csv"

# Detect Serverless Environment (Vercel / AWS Lambda -> only /tmp is writable)
IS_SERVERLESS = bool(os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))
RUNTIME_DIR = Path(os.environ.get("TMPDIR") or tempfile.gettempdir()) / "sp_analytics_runtime" if IS_SERVERLESS else BASE_DIR

UPLOADED_DATA_DIR = (RUNTIME_DIR / "uploaded") if IS_SERVERLESS else (DATA_DIR / "uploaded")
TRAINED_MODELS_DIR = RUNTIME_DIR / "Trained_Models"

MODELS_DIR = RUNTIME_DIR / "models"
REGRESSION_MODELS_DIR = MODELS_DIR / "regression"
CLASSIFICATION_MODELS_DIR = MODELS_DIR / "classification"
CLUSTERING_MODELS_DIR = MODELS_DIR / "clustering"
PREPROCESSORS_DIR = MODELS_DIR / "preprocessors"

DATABASE_DIR = RUNTIME_DIR / "database"
DATABASE_PATH = DATABASE_DIR / "predictions.db"
REPORTS_DIR = RUNTIME_DIR / "reports"

# Ensure runtime directories exist safely
for p in [
    RUNTIME_DIR,
    UPLOADED_DATA_DIR,
    TRAINED_MODELS_DIR,
    MODELS_DIR,
    REGRESSION_MODELS_DIR,
    CLASSIFICATION_MODELS_DIR,
    CLUSTERING_MODELS_DIR,
    PREPROCESSORS_DIR,
    DATABASE_DIR,
    REPORTS_DIR,
]:
    try:
        p.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass

if not IS_SERVERLESS:
    for p in [DATA_DIR, KAGGLE_DATA_DIR]:
        try:
            p.mkdir(parents=True, exist_ok=True)
        except OSError:
            pass

# Project Metadata
PROJECT_TITLE = "Student Performance Prediction and Early Warning System"
PROJECT_SUBTITLE = "Machine Learning Analytics, Fairness Auditing & At-Risk Early Warning Engine"
PROJECT_VERSION = "2.0.0"
ACADEMIC_PASS_THRESHOLD = 10.0  # G3 >= 10 is Pass, G3 < 10 is Fail
DEFAULT_RANDOM_STATE = 42

# Column Groups
TARGET_REGRESSION = "G3"
TARGET_CLASSIFICATION = "passed"

# Midterm assessments (available only in later academic stage)
MIDTERM_FEATURES = ["G1", "G2"]

# Numerical features available at enrollment / early warning
BASE_NUMERICAL_FEATURES = [
    "age",
    "Medu",
    "Fedu",
    "traveltime",
    "studytime",
    "failures",
    "famrel",
    "freetime",
    "goout",
    "Dalc",
    "Walc",
    "health",
    "absences",
]

# Full numerical features (when interim grades are included)
FULL_NUMERICAL_FEATURES = BASE_NUMERICAL_FEATURES + MIDTERM_FEATURES

# Categorical binary features
BINARY_CATEGORICAL_FEATURES = [
    "school",
    "sex",
    "address",
    "famsize",
    "Pstatus",
    "schoolsup",
    "famsup",
    "paid",
    "activities",
    "nursery",
    "higher",
    "internet",
    "romantic",
]

# Categorical multi-class nominal features
NOMINAL_CATEGORICAL_FEATURES = [
    "Mjob",
    "Fjob",
    "reason",
    "guardian",
]

ALL_CATEGORICAL_FEATURES = BINARY_CATEGORICAL_FEATURES + NOMINAL_CATEGORICAL_FEATURES

# All 30 baseline features available for early warning (excludes G1, G2, G3)
EARLY_WARNING_FEATURES = BASE_NUMERICAL_FEATURES + ALL_CATEGORICAL_FEATURES

# All 32 predictor features for academic performance stage (includes G1, G2; excludes G3)
ACADEMIC_STAGE_FEATURES = FULL_NUMERICAL_FEATURES + ALL_CATEGORICAL_FEATURES

# Demographic & Socioeconomic attributes for Fairness Auditing
DEMOGRAPHIC_AUDIT_FEATURES = [
    "sex",
    "school",
    "address",
    "famsize",
    "Medu",
    "Fedu",
    "Pstatus",
]

# Risk Categories & Default Thresholds for P(Fail)
RISK_THRESHOLD_MODERATE = 0.35
RISK_THRESHOLD_HIGH = 0.60

RISK_LEVEL_LOW = "Low Risk"
RISK_LEVEL_MODERATE = "Moderate Risk"
RISK_LEVEL_HIGH = "High Risk"

# Visual Theme Colors
THEME_COLORS = {
    "primary": "#1E3A8A",      # Navy Blue
    "secondary": "#2563EB",    # Royal Blue
    "accent": "#0D9488",       # Teal
    "success": "#10B981",      # Emerald Green
    "warning": "#F59E0B",      # Amber
    "danger": "#EF4444",       # Crimson Red
    "background_light": "#F8FAFC",
    "card_light": "#FFFFFF",
    "text_dark": "#0F172A",
    "text_muted": "#64748B",
}

# Feature Human-Readable Labels & Descriptions
FEATURE_DESCRIPTIONS = {
    "school": "Student's school ('GP' - Gabriel Pereira or 'MS' - Mousinho da Silveira)",
    "sex": "Student's sex ('F' - female or 'M' - male)",
    "age": "Student's age (numeric: 15 to 22)",
    "address": "Home address type ('U' - urban or 'R' - rural)",
    "famsize": "Family size ('LE3' - <=3 or 'GT3' - >3)",
    "Pstatus": "Parent's cohabitation status ('T' - living together or 'A' - apart)",
    "Medu": "Mother's education (0: none, 1: 4th grade, 2: 5th-9th, 3: secondary, 4: higher)",
    "Fedu": "Father's education (0: none, 1: 4th grade, 2: 5th-9th, 3: secondary, 4: higher)",
    "Mjob": "Mother's job ('teacher', 'health', 'services', 'at_home', 'other')",
    "Fjob": "Father's job ('teacher', 'health', 'services', 'at_home', 'other')",
    "reason": "Reason to choose school ('home', 'reputation', 'course', 'other')",
    "guardian": "Student's guardian ('mother', 'father', 'other')",
    "traveltime": "Home to school travel time (1: <15 min, 2: 15-30 min, 3: 30-60 min, 4: >60 min)",
    "studytime": "Weekly study time (1: <2 hrs, 2: 2-5 hrs, 3: 5-10 hrs, 4: >10 hrs)",
    "failures": "Number of past class failures (0 to 4)",
    "schoolsup": "Extra educational school support ('yes' or 'no')",
    "famsup": "Family educational support ('yes' or 'no')",
    "paid": "Extra paid classes within the course subject ('yes' or 'no')",
    "activities": "Extra-curricular activities ('yes' or 'no')",
    "nursery": "Attended nursery school ('yes' or 'no')",
    "higher": "Wants to take higher education ('yes' or 'no')",
    "internet": "Internet access at home ('yes' or 'no')",
    "romantic": "In a romantic relationship ('yes' or 'no')",
    "famrel": "Quality of family relationships (1: very bad to 5: excellent)",
    "freetime": "Free time after school (1: very low to 5: very high)",
    "goout": "Going out with friends (1: very low to 5: very high)",
    "Dalc": "Workday alcohol consumption (1: very low to 5: very high)",
    "Walc": "Weekend alcohol consumption (1: very low to 5: very high)",
    "health": "Current health status (1: very bad to 5: very good)",
    "absences": "Number of school absences (numeric: 0 to 93)",
    "G1": "First period exam grade (0 to 20)",
    "G2": "Second period exam grade (0 to 20)",
    "G3": "Final exam grade (0 to 20, target)",
}
