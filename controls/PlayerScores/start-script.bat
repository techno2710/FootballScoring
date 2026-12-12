@echo off
chcp 65001 >nul
cd /d "%~dp0"

rem Python-Launcher "py" bevorzugen (Standard bei python.org-Installationen), sonst "python".
where py >nul 2>nul
if %errorlevel%==0 (
    set "PY=py -3"
) else (
    set "PY=python"
)

%PY% -m pip install --disable-pip-version-check -q -r requirements.txt
%PY% load_scorers.py

pause
