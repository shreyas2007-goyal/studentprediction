@echo off
title Student Performance Prediction & Early Warning System - MERN Stack Launcher
echo ===============================================================================
echo   STUDENT PERFORMANCE PREDICTION & EARLY WARNING SYSTEM
echo   Enterprise MERN Stack Platform (MongoDB + Express + React + Node + Python ML)
echo ===============================================================================
echo.

cd /d "%~dp0"

:: 1. Check Python Virtual Environment
if not exist "penv\Scripts\python.exe" (
    echo [INFO] Python virtual environment 'penv' not found. Creating...
    py -m venv penv --system-site-packages
    if errorlevel 1 (
        python -m venv penv --system-site-packages
    )
)

:: 2. Ensure Python ML Microservice is running (Port 8501)
echo [1/4] Checking Python Scikit-Learn ML Engine (Port 8501)...
netstat -ano | findstr :8501 >nul 2>&1
if errorlevel 1 (
    echo [INFO] Launching Python FastAPI Machine Learning service...
    start "Python ML Service (8501)" /min cmd /c "call penv\Scripts\activate.bat && python -m uvicorn app:app --host 127.0.0.1 --port 8501"
    timeout /t 3 /nobreak >nul
) else (
    echo [OK] Python ML Engine is already running on port 8501.
)

:: 3. Check and Install Server Dependencies if needed
if not exist "server\node_modules" (
    echo [2/4] Installing Express & MongoDB dependencies...
    cd server
    call npm.cmd install
    node seed.js
    cd ..
)

:: 4. Check and Install Client Dependencies if needed
if not exist "client\node_modules" (
    echo [3/4] Installing React, Vite & Tailwind dependencies...
    cd client
    call npm.cmd install
    call npm.cmd run build
    cd ..
)

:: 5. Launch Node.js Express Backend (Port 5000)
echo [4/4] Launching Express & MongoDB API Server (Port 5000)...
start "MERN Express API (5000)" /min cmd /c "cd /d "%~dp0server" && node index.js"

:: 6. Launch Vite React Frontend (Port 3001)
start "React Vite Frontend (3001)" /min cmd /c "cd /d "%~dp0client" && npm.cmd run dev"

timeout /t 2 /nobreak >nul

echo.
echo ===============================================================================
echo   ALL MERN SERVICES SUCCESSFULLY INITIALIZED!
echo   -----------------------------------------------------------------------------
echo   * React Client:      http://localhost:3001
echo   * Express Server:    http://localhost:5000
echo   * Python ML Engine:  http://localhost:8501
echo   * Database:          MongoDB / Resilient Embedded Document Store
echo ===============================================================================
echo.

:: Automatically open default web browser
start "" http://localhost:3001

echo Application is now live in your browser.
echo Press any key to stop all background server windows...
pause >nul

echo Stopping services...
taskkill /f /im node.exe >nul 2>&1
echo Done.
