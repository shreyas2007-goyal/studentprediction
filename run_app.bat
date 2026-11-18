@echo off
title Student Performance Prediction and Early Warning System
echo =====================================================================
echo  Student Performance Prediction and Early Warning System
echo  Executive Machine Learning Dashboard (FastAPI & Scikit-Learn)
echo =====================================================================
echo.

cd /d "%~dp0"

if not exist "penv\Scripts\activate.bat" (
    echo [INFO] Virtual environment 'penv' not found. Creating virtual environment...
    py -m venv penv --system-site-packages
    if errorlevel 1 (
        python -m venv penv --system-site-packages
    )
)

echo [INFO] Activating Python virtual environment (penv)...
call penv\Scripts\activate.bat

echo [INFO] Launching Executive Analytics Server...
echo Local URL: http://localhost:8501
echo.

:: Automatically launch default web browser
start "" http://localhost:8501

python -m uvicorn app:app --host 127.0.0.1 --port 8501

if errorlevel 1 (
    echo.
    echo [ERROR] The application stopped with an error.
    pause
)
