@echo off
rem Startet einen lokalen Webserver im Projektordner (nur fuer Tests im normalen Browser)
rem und oeffnet die Seite. Beenden durch Schliessen dieses Fensters.
cd /d "%~dp0"

set "PY="
where py >nul 2>nul
if %errorlevel%==0 set "PY=py -3"
if not defined PY set "PY=python"

start "" "http://localhost:8080/index.html"
%PY% -m http.server 8080
pause
