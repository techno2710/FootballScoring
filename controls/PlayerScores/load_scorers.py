"""
Synchronisiert die Turnierdaten fuer das Scoreboard-Overlay.

Quellen (siehe config.json):
  - inputFile:       Google-Sheet (CSV-Export) mit Spalten Spielername, Mannschaftsname, Toranzahl
  - externalTables:  CSV-Exporte des Turnier-Backends (Teams, Spiele)

Ziele (relativ zu outputFolder):
  - generated/table-players.csv
  - tables/table-teams.csv, tables/table-games.csv

Alle Dateien werden atomar geschrieben (temporaere Datei + os.replace), damit der Browser
nie eine halb geschriebene CSV einliest.
"""

import json
import os
import sys
import tempfile
import time
from pathlib import Path

import pandas as pd

SCRIPT_DIR = Path(__file__).resolve().parent
CONFIG_FILE = SCRIPT_DIR / "config.json"
REQUIRED_PLAYER_COLUMNS = ["Spielername", "Mannschaftsname", "Toranzahl"]

paused = False


def toggle_pause():
    global paused
    paused = not paused
    if paused:
        state = "PAUSIERT"
    else:
        state = "AKTIV"
    log(f"[HOTKEY] Skript ist jetzt: {state}")


def log(message):
    stamp = time.strftime("%H:%M:%S")
    print(f"[{stamp}] {message}", flush=True)


def register_hotkey():
    # Das Paket "keyboard" ist optional (unter Linux/macOS sind Root-Rechte noetig).
    try:
        import keyboard
    except ImportError:
        log("Hinweis: Paket 'keyboard' nicht installiert, Pause-Hotkey deaktiviert.")
        return
    try:
        keyboard.add_hotkey("ctrl+alt+shift+5", toggle_pause)
        log("Hotkey: STRG + ALT + UMSCHALT + 5 -> Pause / Fortsetzen")
    except Exception as exc:
        log(f"Hinweis: Hotkey konnte nicht registriert werden ({exc}).")


def load_config():
    with open(CONFIG_FILE, "r", encoding="utf-8") as handle:
        return json.load(handle)


def write_csv_atomic(df, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", suffix=".csv", dir=str(target.parent))
    os.close(fd)
    try:
        df.to_csv(tmp_name, index=False, encoding="utf-8")
        os.replace(tmp_name, target)
    finally:
        if os.path.exists(tmp_name):
            os.remove(tmp_name)


def update_players(config, base_output):
    df = pd.read_csv(config["inputFile"])

    missing = [c for c in REQUIRED_PLAYER_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"Spalte(n) fehlen im Google-Sheet: {', '.join(missing)}")

    df["Toranzahl"] = pd.to_numeric(df["Toranzahl"], errors="coerce").fillna(0).astype(int)
    df = df.dropna(subset=["Spielername"])
    df = df.sort_values("Toranzahl", ascending=False)

    write_csv_atomic(df[REQUIRED_PLAYER_COLUMNS], base_output / "generated" / "table-players.csv")


def update_external(table, base_output):
    df = pd.read_csv(table["url"])
    write_csv_atomic(df, base_output / table["path"])


def main():
    register_hotkey()
    config = load_config()

    base_output = Path(config.get("outputFolder", "output"))
    if not base_output.is_absolute():
        base_output = SCRIPT_DIR / base_output

    interval = float(config.get("interval", 2))
    external_tables = config.get("externalTables", [])

    log(f"Sync gestartet, Intervall {interval} s, Ausgabe: {base_output}")

    while True:
        if paused:
            time.sleep(0.2)
            continue

        try:
            update_players(config, base_output)
            log("OK  generated/table-players.csv")
        except Exception as exc:
            log(f"FEHLER Torschuetzen: {exc}")

        for table in external_tables:
            try:
                update_external(table, base_output)
                log(f"OK  {table['path']}")
            except Exception as exc:
                log(f"FEHLER {table.get('name', 'unbekannt')}: {exc}")

        time.sleep(interval)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        log("Beendet.")
        sys.exit(0)
