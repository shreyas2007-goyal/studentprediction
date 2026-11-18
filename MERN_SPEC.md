# MERN Stack Specification: Student Performance Prediction & Early Warning System

## 1. Problem Statement
The user requested a proper, modern, production-grade MERN (MongoDB, Express.js, React, Node.js) web application for the **Student Performance Prediction and Early Warning System**.
The application must replace basic/rudimentary interfaces with an executive, highly polished, responsive web experience while retaining the complete machine learning intelligence (regression, classification, fairness auditing, clustering, cross-validation, and explainable AI).

## 2. System Architecture
```
┌────────────────────────────────────────────────────────┐
│                   React Frontend                       │
│  (Vite + React 18 + Tailwind CSS + Lucide Icons)       │
│  Port: 3000 (Proxy to 5000)                            │
└──────────────────────────┬─────────────────────────────┘
                           │ HTTP / REST
                           ▼
┌────────────────────────────────────────────────────────┐
│                 Node.js / Express API                  │
│  (Mongoose, CORS, Error Handling, File Storage)        │
│  Port: 5000                                            │
└──────────────┬───────────────────────────┬─────────────┘
               │                           │
               ▼                           ▼
┌──────────────────────────────┐ ┌───────────────────────┐
│     MongoDB / Mongoose       │ │ Python ML Service     │
│  (Local Mongo / Atlas URI    │ │ (FastAPI, Scikit-Learn│
│  + JSON Doc Fallback)        │ │  Port: 8501)          │
└──────────────────────────────┘ └───────────────────────┘
```

## 3. Technology Stack
- **Frontend**: React 18, Vite, Tailwind CSS, Lucide React icons, Recharts / Chart.js / Plotly, Axios.
- **Backend API**: Node.js v24, Express 4.x, Mongoose 8.x, CORS, Dotenv, Multer, Axios.
- **Database**: MongoDB with Mongoose ODM (with embedded JSON persistence fallback when MongoDB service is not started locally).
- **ML Engine**: Python 3.12 (FastAPI + Scikit-Learn + Pandas + ReportLab, existing tested engine on port 8501).
- **Platform**: Windows 11 launcher (`run_mern.bat`).

## 4. Acceptance Criteria
1. Full MERN stack running cleanly on Windows.
2. React frontend displays an executive, responsive dashboard with dark/light theme, KPI cards, student management directory, real-time prediction forms, persona quick-loads, and interactive model exploration views.
3. Express backend connects to MongoDB/Mongoose with full schemas (`Student`, `Prediction`, `Settings`) and gracefully handles offline MongoDB via file-backed JSON document store.
4. Seamless integration with Python ML service for real-time inference (dual-mode: Early Warning vs Academic Stage), XAI feature weights, fairness checks, clustering, and PDF/Excel generation.
5. All 21 Python ML tests continue to pass; Express API responds with 200 OK on all routes.
6. Single-click Windows launch file (`run_mern.bat`) boots the full stack and opens the browser.
