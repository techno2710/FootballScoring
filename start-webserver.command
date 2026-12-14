#!/bin/bash
# Startet einen lokalen Webserver im Projektordner (nur fuer Tests im normalen Browser)
# und oeffnet die Seite. Beenden mit STRG + C oder durch Schliessen des Fensters.

cd "$(dirname "$0")" || exit 1

if ! command -v python3 >/dev/null 2>&1; then
    echo "FEHLER: python3 wurde nicht gefunden (https://www.python.org/downloads/macos/)."
    read -r -p "Enter druecken zum Schliessen ..."
    exit 1
fi

(sleep 1; open "http://localhost:8080/index.html") &
python3 -m http.server 8080
