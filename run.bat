@echo off
echo ========================================
echo EchoNote AI - Starting Server
echo ========================================
echo.

cd /d "%~dp0backend"

echo Installing dependencies if needed...
pip install -r requirements.txt >nul 2>&1

echo.
echo Starting Flask server...
echo The app will be available at: http://127.0.0.1:5000
echo.
echo Press Ctrl+C to stop the server
echo ========================================

python app.py