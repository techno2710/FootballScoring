#!/bin/bash
# Startet das Sync-Skript unter macOS (Doppelklick im Finder).
# Beim ersten Start wird eine eigene Python-Umgebung in sync/.venv angelegt.

cd "$(dirname "$0")" || exit 1

pause_and_exit() {
    echo
    read -r -p "Enter druecken zum Schliessen ..."
    exit "$1"
}

if ! command -v python3 >/dev/null 2>&1; then
    echo "FEHLER: python3 wurde nicht gefunden."
    echo "Bitte Python 3 von https://www.python.org/downloads/macos/ installieren"
    echo "oder im Terminal: brew install python"
    pause_and_exit 1
fi

if [ ! -x ".venv/bin/python" ]; then
    echo "Lege Python-Umgebung an, einmalig ..."
    if ! python3 -m venv .venv; then
        echo "FEHLER: Python-Umgebung konnte nicht angelegt werden."
        pause_and_exit 1
    fi
fi

.venv/bin/python -m pip install --disable-pip-version-check -q -r requirements.txt
.venv/bin/python load_data.py

pause_and_exit 0
