@echo off
cd /d "%~dp0\.."
echo Freeing port 8765 if a previous demo server is still holding it...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
echo Open http://127.0.0.1:8765/web/
python web\serve.py
if errorlevel 1 pause
