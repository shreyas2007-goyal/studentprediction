# Implementation Plan: MERN Stack Student Performance Prediction System

## Phase 1: Express & MongoDB Backend Setup
- [ ] Task 1.1: Initialize `server/` with `package.json`, install dependencies (`express`, `mongoose`, `cors`, `dotenv`, `axios`, `multer`)
  - *Verification*: `npm.cmd list` inside `server/` shows dependencies installed without error.
- [ ] Task 1.2: Implement MongoDB connection manager with resilient offline JSON store fallback
  - *Verification*: Run `node server/test_db.js` asserting successful connection or fallback initialization.
- [ ] Task 1.3: Define Mongoose models (`Student`, `Prediction`, `CohortSummary`)
  - *Verification*: Model instantiation test passes.
- [ ] Task 1.4: Implement Express controllers and routes (`students.js`, `predictions.js`, `ml.js`, `stats.js`)
  - *Verification*: Curl `/api/health` and `/api/stats` returns 200 OK.
- [ ] Task 1.5: Seed initial student data from `student-mat.csv` and `student-por.csv` into database
  - *Verification*: `GET /api/students` returns seeded student records.

## Phase 2: React Frontend Setup (Vite + Tailwind CSS + Lucide)
- [ ] Task 2.1: Initialize `client/` using Vite React template, install Tailwind CSS, Lucide icons, Axios
  - *Verification*: `npm.cmd run build` inside `client/` succeeds.
- [ ] Task 2.2: Build shared UI components (Navbar, Sidebar, MetricCard, RiskBadge, Tabs, Modal, Alert)
  - *Verification*: Build check and visual component render check.
- [ ] Task 2.3: Build Executive Dashboard view (KPIs, Risk distribution chart, Cohort overview, Quick actions)
  - *Verification*: Dashboard renders metrics and charts fetched from Express API.
- [ ] Task 2.4: Build Interactive Prediction & Explainable AI (XAI) view with Persona Switcher (High Risk, Borderline, Honor Roll)
  - *Verification*: Submitting form or persona calculates G3, Pass/Fail, Risk tier, and renders XAI waterfall.
- [ ] Task 2.5: Build Student Management Directory (Search, filter, add student, delete, view profile)
  - *Verification*: Create new student, verify appears in student list and MongoDB.
- [ ] Task 2.6: Build Model Lab & Analytics views (EDA, Regression, Classification, Fairness, Clustering, Ensemble)
  - *Verification*: Tabs render models, fairness audit table, and K-Means clusters from ML service.
- [ ] Task 2.7: Build Prediction History view with search, filter, and PDF/Excel export triggers
  - *Verification*: History table lists predictions and export triggers download.

## Phase 3: Integration, Polish & One-Click Windows Launcher
- [ ] Task 3.1: Connect client and server via proxy (`vite.config.js`) and environment variables
  - *Verification*: End-to-end API call from client to server to ML engine works.
- [ ] Task 3.2: Create `run_mern.bat` to boot Python ML engine, Express backend, and React frontend, opening `http://localhost:3000`
  - *Verification*: Script launches all processes and web application opens.
- [ ] Task 3.3: End-to-End smoke test verifying all workflows
  - *Verification*: Test suite and API checks succeed.
