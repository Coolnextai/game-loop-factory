@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  start "" "build\Playfold.html"
  exit /b
)
node scripts\launch.mjs
if errorlevel 1 pause
