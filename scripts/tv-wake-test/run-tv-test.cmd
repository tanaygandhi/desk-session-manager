@echo off
rem Double-click to run the BYOB TV wake test. Runs PowerShell for this script only;
rem it does not change any Windows settings.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tv-wake-test.ps1"
pause
