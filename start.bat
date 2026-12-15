@echo off
title StudyBuddy
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
if not exist node_modules\katex (echo Installing math renderer... & call npm install --silent)
start "" http://localhost:4321
node server.js
pause
