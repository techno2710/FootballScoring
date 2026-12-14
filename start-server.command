#!/bin/bash
# Startet den FootballScoring-Server (Overlay + Steuerung) unter macOS und oeffnet die Steuerung.
# Fenster offen lassen, solange gestreamt wird. Beenden mit STRG + C.

cd "$(dirname "$0")" || exit 1

if ! command -v python3 >/dev/null 2>&1; then
    echo "FEHLER: python3 wurde nicht gefunden."
    echo "Bitte Python 3 von https://www.python.org/downloads/macos/ installieren"
    echo "oder im Terminal: brew install python"
    read -r -p "Enter druecken zum Schliessen ..."
    exit 1
fi

python3 server/server.py --open

echo
read -r -p "Enter druecken zum Schliessen ..."
