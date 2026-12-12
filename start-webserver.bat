@echo off
rem Startet einen lokalen Webserver im Projektordner (nur fuer Tests im normalen Browser).
rem Danach im Browser oeffnen: http://localhost:8080/index.html
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
    py -3 -m http.server 8080
) else (
    python -m http.server 8080
)
pause
