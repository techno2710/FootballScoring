"""
Synchronisiert die Turnierdaten fuer das Scoreboard-Overlay.

Alle Einstellungen kommen aus der zentralen Datei config.json im Projektordner
(Abschnitt "datenquellen"). Die Datei wird bei jedem Durchlauf neu gelesen, Aenderungen
greifen also ohne Neustart. Enthaelt sie einen Syntaxfehler, bleibt die letzte gueltige
Konfiguration aktiv.

Ziele (Ordner data/ im Projektordner, werden von overlay.html und control.html gelesen):
  - data/table-players.csv   aus dem Google Sheet (Torschuetzen)
  - data/table-teams.csv     aus dem Turnier-Backend
  - data/table-games.csv     aus dem Turnier-Backend

Alle Dateien werden atomar geschrieben (temporaere Datei + os.replace), damit der Browser
nie eine halb geschriebene CSV einliest.

Laeuft unter Windows und macOS. Quellen duerfen URLs oder lokale Pfade beider Systeme sein,
siehe sources.py.
"""

import json
import os
import sys
import tempfile
import time
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import pandas as pd

from sources import (
    SourceError,
    describe_source,
    lenient_json_loads,
    read_source_csv
)

PROJECT_DIR = SCRIPT_DIR.parent
CONFIG_FILE = PROJECT_DIR / "config.json"
DATA_DIR = PROJECT_DIR / "data"

# Internes Format von data/table-players.csv (erwartet von overlay.html und control.html).
PLAYER_COLUMNS = ["Spielername", "Mannschaftsname", "Toranzahl"]

paused = False
last_good_config = None
last_config_error = None
last_source_summary = None


def log(message):
    stamp = time.strftime("%H:%M:%S")
    print(f"[{stamp}] {message}", flush=True)


def toggle_pause():
    global paused
    paused = not paused
    if paused:
        state = "PAUSIERT"
    else:
        state = "AKTIV"
    log(f"[HOTKEY] Skript ist jetzt: {state}")


def register_hotkey():
    # Das Paket "keyboard" wird nur unter Windows installiert; unter macOS braeuchte es Root-Rechte.
    if os.name != "nt":
        log("Hinweis: Pause-Hotkey nur unter Windows. Beenden mit STRG + C.")
        return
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
    """Liest config.json; bei Fehlern wird die letzte gueltige Konfiguration geliefert."""
    global last_good_config, last_config_error
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8-sig") as handle:
            config = lenient_json_loads(handle.read())
        sources = config["datenquellen"]
        for key in ("torschuetzen", "teams", "spiele"):
            if key not in sources:
                raise KeyError(f"datenquellen.{key} fehlt")
        if last_config_error is not None:
            log("config.json wieder gueltig.")
        last_good_config = config
        last_config_error = None
    except json.JSONDecodeError as exc:
        report_config_error(f"Syntaxfehler in Zeile {exc.lineno}, Spalte {exc.colno}: {exc.msg}")
    except UnicodeDecodeError:
        report_config_error("Datei ist nicht als UTF-8 gespeichert (im Editor 'UTF-8' als Kodierung waehlen)")
    except (KeyError, TypeError) as exc:
        report_config_error(f"Feld fehlt oder falsch: {exc}")
    except OSError as exc:
        report_config_error(str(exc))
    return last_good_config


def report_config_error(message):
    global last_config_error
    if message != last_config_error:
        if last_good_config is None:
            log(f"FEHLER config.json: {message}")
        else:
            log(f"FEHLER config.json: {message} -> letzte gueltige Einstellungen bleiben aktiv")
    last_config_error = message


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


def update_players(source):
    columns = source.get("spalten", {})
    mapping = {
        columns.get("spielername", "Spielername"): "Spielername",
        columns.get("mannschaft", "Mannschaftsname"): "Mannschaftsname",
        columns.get("tore", "Toranzahl"): "Toranzahl"
    }

    df = read_source_csv(source["url"], PROJECT_DIR)
    df.columns = [str(c).strip() for c in df.columns]

    missing = [sheet_col for sheet_col in mapping if sheet_col not in df.columns]
    if missing:
        available = ", ".join(df.columns)
        raise ValueError(f"Spalte(n) fehlen im Google Sheet: {', '.join(missing)} (vorhanden: {available})")

    df = df.rename(columns=mapping)
    df["Toranzahl"] = pd.to_numeric(df["Toranzahl"], errors="coerce").fillna(0).astype(int)
    df = df.dropna(subset=["Spielername"])
    df = df.sort_values("Toranzahl", ascending=False)

    write_csv_atomic(df[PLAYER_COLUMNS], DATA_DIR / "table-players.csv")


def update_table(source, filename):
    df = read_source_csv(source, PROJECT_DIR)
    write_csv_atomic(df, DATA_DIR / filename)


def log_sources(sources):
    """Protokolliert die aufgeloesten Quellen, sobald sich die Konfiguration aendert."""
    global last_source_summary
    entries = [
        ("Torschuetzen", sources["torschuetzen"].get("url", "")),
        ("Teams", sources["teams"]),
        ("Spiele", sources["spiele"])
    ]
    lines = []
    for label, value in entries:
        try:
            lines.append(f"  {label:<13}{describe_source(value, PROJECT_DIR)}")
        except SourceError as exc:
            lines.append(f"  {label:<13}UNGUELTIG: {exc}")
    summary = "\n".join(lines)
    if summary != last_source_summary:
        log("Quellen:\n" + summary)
        last_source_summary = summary


def run_once(config):
    sources = config["datenquellen"]
    log_sources(sources)

    try:
        update_players(sources["torschuetzen"])
        log("OK  data/table-players.csv")
    except Exception as exc:
        log(f"FEHLER data/table-players.csv: {exc}")

    for key, filename in (("teams", "table-teams.csv"), ("spiele", "table-games.csv")):
        try:
            update_table(sources[key], filename)
            log(f"OK  data/{filename}")
        except Exception as exc:
            log(f"FEHLER data/{filename}: {exc}")


def main():
    register_hotkey()
    log(f"Sync gestartet. Konfiguration: {CONFIG_FILE}")
    log(f"Ausgabe: {DATA_DIR}")

    while True:
        config = load_config()

        if config is None:
            time.sleep(2)
            continue

        interval = 2.0
        try:
            interval = max(0.5, float(config["datenquellen"].get("syncIntervallSekunden", 2)))
        except (TypeError, ValueError):
            pass

        if not paused:
            run_once(config)

        waited = 0.0
        while waited < interval:
            time.sleep(0.2)
            waited += 0.2


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        log("Beendet.")
        sys.exit(0)
