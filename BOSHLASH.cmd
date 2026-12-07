@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js topilmadi. https://nodejs.org saytidan Node.js 24 yoki yangiroq versiyani ornating.
  pause
  exit /b 1
)
node server.mjs
if errorlevel 1 pause
