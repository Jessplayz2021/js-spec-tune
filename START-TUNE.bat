@echo off
setlocal
cd /d "%~dp0"
title JS SPEC // TUNE
echo.
echo   ==============================
echo        JS SPEC // TUNE v1.0
echo   ==============================
echo.
where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js was not found.
  echo Install Node.js 22 or newer from https://nodejs.org/ then run this again.
  pause
  exit /b 1
)
echo Opening http://127.0.0.1:4181 - leave this window open while you use it.
start "" "http://127.0.0.1:4181"
node server.mjs
if errorlevel 1 (
  echo.
  echo Tune stopped with an error. Read the message above.
)
pause
