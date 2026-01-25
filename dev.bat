@echo off
setlocal

set "ROOT=%~dp0"

echo Starting backend on http://localhost:8001 ...
start "Call Me Reminder - Backend" powershell -NoExit -ExecutionPolicy Bypass -Command "Set-Location '%ROOT%backend'; python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001"

echo Starting frontend on http://localhost:3000 ...
start "Call Me Reminder - Frontend" powershell -NoExit -ExecutionPolicy Bypass -Command "Set-Location '%ROOT%frontend'; npm run dev"

echo Done.
exit /b 0
