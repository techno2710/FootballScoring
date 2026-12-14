@echo off
rem Startet das Sync-Skript unter Windows (Doppelklick).
rem Beim ersten Start wird eine eigene Python-Umgebung in sync\.venv angelegt.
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

if not exist ".venv\Scripts\python.exe" (
    echo Lege Python-Umgebung an, einmalig ...
    %PY% -m venv .venv
    if errorlevel 1 (
        echo FEHLER: Python-Umgebung konnte nicht angelegt werden.
        pause
        exit /b 1
    )
)

".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r requirements.txt
".venv\Scripts\python.exe" load_data.py

pause
