@echo off
rem Startet den FootballScoring-Server (Overlay + Steuerung) und oeffnet die Steuerung.
rem Fenster offen lassen, solange gestreamt wird. Beenden durch Schliessen des Fensters.
chcp 65001 >nul
cd /d "%~dp0"

set "PY="
where py >nul 2>nul
if %errorlevel%==0 set "PY=py -3"
if not defined PY (
    where python >nul 2>nul
    if not errorlevel 1 set "PY=python"
)
if not defined PY (
    echo FEHLER: Python wurde nicht gefunden.
    echo Bitte Python 3 von https://www.python.org/downloads/ installieren
    echo und bei der Installation "Add python.exe to PATH" aktivieren.
    pause
    exit /b 1
)

%PY% server\server.py --open
pause
