# Changelog

## 2026-12 – Windows und macOS

### Pfade in `config.json`

Datenquellen (`datenquellen.torschuetzen.url`, `datenquellen.teams`, `datenquellen.spiele`) dürfen jetzt neben URLs auch lokale Dateien in der Schreibweise beider Systeme sein (neues Modul `sync/sources.py`):

| Form | Beispiel |
|---|---|
| Windows absolut | `C:\\Turnier\\teams.csv`, `C:/Turnier/teams.csv`, `C:\Turnier\teams.csv` (einfache Backslashes) |
| Windows-Netzlaufwerk | `//server/freigabe/teams.csv` |
| macOS absolut | `/Users/max/Turnier/teams.csv`, `/Volumes/USB-STICK/teams.csv` |
| Benutzerordner | `~/Documents/Turnier/teams.csv` |
| Relativ zum Projektordner | `eigene/teams.csv` oder `eigene\teams.csv` (auf beiden Systemen gleich) |
| file-URL | `file:///C:/Turnier/teams%20neu.csv`, `file:///Users/max/teams.csv` |

- **Einfache Backslashes** aus Windows-Pfaden (in JSON eigentlich ungültig) werden von Webseite und Sync-Skript gleich toleriert. Auch Kombinationen, die JSON als Steuerzeichen liest (`\t` in `C:\turnier`, `\n` in `C:\neu`), werden in der Pfadauflösung zurückgewandelt. Echte Syntaxfehler werden weiterhin gemeldet.
- Ein Windows-Pfad auf macOS führt zu einer klaren Fehlermeldung.
- Das Sync-Skript protokolliert die aufgelösten Quellen beim Start und nach jeder Änderung.
- HTTPS: zuerst Zertifikatsspeicher des Systems (wichtig in Schul-/Firmennetzen mit eigenem Proxy-Zertifikat), bei Zertifikatsfehlern Rückfall auf `certifi` (macOS-Python von python.org bringt keine Zertifikate mit). Verständliche Meldungen für HTTP-Fehler, Verbindungs- und Zertifikatsfehler.
- CSV-Quellen mit UTF-8-BOM werden korrekt gelesen; `config.json` mit BOM oder falscher Kodierung liefert eine klare Meldung.

### Startskripte

- Neu: `sync/start-sync.command` und `start-webserver.command` für macOS (Doppelklick im Finder, ausführbar im Repo hinterlegt).
- `sync/start-sync.bat` und `sync/start-sync.command` legen eine eigene Python-Umgebung `sync/.venv` an. Verhindert den „externally-managed-environment“-Fehler von Homebrew-Python (PEP 668) und Konflikte mit anderen Python-Projekten.
- Klare Meldung, wenn Python fehlt, mit Installationshinweis.
- `start-webserver.*` öffnet die Seite automatisch im Browser.
- `requirements.txt`: `certifi` neu; `keyboard` nur noch unter Windows (unter macOS bräuchte es Administratorrechte). Unter macOS beendet man den Sync mit STRG + C.
- `.gitattributes`: `.bat` immer mit CRLF, `.command`/`.sh`/`.py` immer mit LF, unabhängig von der Git-Einstellung des Rechners (ein Shellskript mit CRLF startet unter macOS nicht).

### Dokumentation und Tests

- README: Voraussetzungen für beide Systeme, Tabelle der Pfadformen, macOS-Startanleitung inklusive Gatekeeper (Rechtsklick → Öffnen, `xattr`), Monitoranordnung unter macOS inklusive „Monitore verwenden verschiedene Spaces“ (ohne das lässt sich das Interagieren-Fenster nicht über zwei Monitore ziehen) und Hinweis auf fehlende native Touch-Unterstützung in macOS, neue Einträge in der Fehlersuche.
- Neu: `tests/test_sources.py` mit 23 Tests (simuliert Windows und macOS auf jedem System, nur Standardbibliothek + pandas).
- Verifikation: 23/23 Unit-Tests; Browser-Testsuite 47/47 (zwei neue Fälle: `config.json` mit Windows-Pfad in einfachen Backslashes bzw. macOS-Pfad bleibt gültig); Ende-zu-Ende-Lauf von `start-sync.command` in frischer Kopie (venv-Einrichtung, file-URL mit Leerzeichen, relativer Pfad mit `\t`, `~`-Pfad); Gegenproben für Windows-Pfad auf Nicht-Windows, HTTP 404, nicht erreichbaren Host und Zertifikatsfehler.
- Nicht getestet: echte Ausführung auf Windows- und macOS-Hardware (Windows-Verhalten simuliert, macOS-Verhalten mit bash unter Linux nachgestellt).

## 2026-12 – Zentrale Konfiguration

Alles, was ein Techniker eintragen muss, steht jetzt in **einer Datei: `config.json`** im Projektordner.

| Vorher (verteilt auf 5 Dateien) | Jetzt in `config.json` |
|---|---|
| `controls/PlayerScores/config.json` → `inputFile` | `datenquellen.torschuetzen.url` |
| fest im Python-Code: Spaltennamen `Spielername`, `Mannschaftsname`, `Toranzahl` | `datenquellen.torschuetzen.spalten` (frei wählbar) |
| `controls/PlayerScores/config.json` → `externalTables` | `datenquellen.teams`, `datenquellen.spiele` |
| `controls/PlayerScores/config.json` → `interval` | `datenquellen.syncIntervallSekunden` |
| `controls/startTime.txt` | `spiel.spielzeitSekunden` |
| `controls/infographics.txt` | `infotext` |
| `controls/table-credits.csv` | `credits` (eine Zeile pro Person) |
| fest in `index.html`: Credits-Titel | `veranstaltung.titel` |
| fest im JS-Code: Blätterzeit Torliste/Credits | `anzeige.torlisteBlaetternSekunden`, `anzeige.creditsBlaetternSekunden` |

- **Live-Übernahme:** Webseite liest `config.json` jede Sekunde, das Sync-Skript bei jedem Durchlauf. Neue URLs greifen ohne Neustart.
- **Fehlertoleranz:** Bei einem Syntaxfehler bleiben in Webseite und Sync-Skript die letzten gültigen Werte aktiv. Das Panel zeigt „config.json: Syntaxfehler in Zeile N“, das Skript meldet Zeile und Spalte.
- **Spalten-Mapping:** Fehlt eine Spalte im Google Sheet, nennt die Fehlermeldung die vorhandenen Spalten.
- **Neue Ordnerstruktur:** `sync/` (Skript, `start-sync.bat`, `requirements.txt`) und `data/` (generierte CSVs). Der Ordner `controls/` entfällt.
  - `controls/PlayerScores/load_scorers.py` → `sync/load_data.py`
  - `controls/PlayerScores/start-script.bat` → `sync/start-sync.bat`
  - `controls/PlayerScores/output/generated/table-players.csv` → `data/table-players.csv`
  - `controls/PlayerScores/output/tables/table-*.csv` → `data/table-*.csv`
- Verifikation: Testsuite um 9 Prüfungen für `config.json` erweitert (Infotext, Spielzeit, Titel, Credits live; Syntaxfehler mit Zeilenangabe, Beibehalten der letzten Werte, Wiederherstellung), 45/45 bestanden. Sync-Skript getestet mit abweichenden Spaltennamen sowie Syntaxfehler und Reparatur während des Laufs.

## 2026-12 – Überarbeitung

Alle Punkte wurden mit einer automatisierten Browser-Testsuite (Headless-Chromium, 3840 × 1080, 36 Prüfungen, alle bestanden) sowie Vorher/Nachher-Screenshots verifiziert.

### Gemeldete Fehler

| # | Fehler | Ursache | Behebung | Verifikation |
|---|---|---|---|---|
| 1 | Endstand: linker Kreis versetzt | `css/animations.css`: `nth-child(1)` hatte `translateY(-50px)`, alle anderen `-60px` | Einheitlicher Versatz für alle Elemente, nur noch die Verzögerung unterscheidet sich | Vertikale Mittelpunkte aller vier Elemente identisch (Abweichung < 0,5 px, vorher 10 px) |
| 2 | Turnierbaum: Farben erst bei vollständigem Baum | `addToTree()` griff hart auf `VTree[0..3]`, `HTree[0..1]` usw. zu; bei fehlenden Spielen `TypeError` vor `setColorsTurnierbaum()` (22 Fehler im Testlauf) | Neuer Slot-Renderer: jeder Slot wird unabhängig mit Name und Farbe befüllt, fehlende Slots zeigen `???` | Teilweise gefüllter Baum zeigt korrekte HAK/HTL/gemischt-Farben; Live-Nachladen weiterer Spiele ohne Neustart |
| 3 | „Execute Turnierbaum“-Hack | Lock gegen Dauer-Iteration; zusätzlich Toggle-Bug (zwei `if` statt `if/else`), dadurch nie wieder abschaltbar | Lock entfernt. Rendering nur bei geänderten Daten (Signaturvergleich) | Kein Button mehr nötig; Baum aktualisiert sich innerhalb von 1 s |

### Weitere gefundene Fehler

| Bereich | Fehler | Behebung |
|---|---|---|
| Datenladen | Leere oder fehlende `table-games.csv` führte alle 500 ms zu `TypeError` in `renderScores()`, wodurch auch `applyMode()` nie lief | Alle Renderer arbeiten mit Platzhaltern („Team A“, `???`), kein Absturz |
| Datenladen | Browser-Cache in OBS (CEF) konnte veraltete CSVs liefern | `fetch(..., { cache: "no-store" })` |
| CSV-Parser | Naives `split(",")`: Felder mit Komma (`"Huber, Max"`, von pandas in Anführungszeichen geschrieben) zerbrachen die Zeile; BOM im Header nicht entfernt | RFC-4180-Parser mit Quotes, CRLF und BOM |
| Spiele | Spiele mit Team ohne Eintrag in `table-teams.csv` wurden still verworfen (Index-Verschiebung) | Spiel bleibt erhalten, neutrale Farbe |
| Coming up | Einmal ausgeblendete Zeilen (Listenende) wurden nie wieder eingeblendet; Farben nur gesetzt, wenn 3 Folgespiele existierten | Sichtbarkeit wird bei jedem Rendern neu gesetzt |
| Coming up | Zeile 3 hatte falsche Animationsgruppe (`group2`) | `group3` |
| Farben | Default-Zweig für Team B setzte die Panel-Farbe von Team A (`toChangeOutPointsA`) | Zentrale Farbfunktionen in `core.js` |
| Punktetabelle | Rote Markierung (ausgeschieden) wurde nie entfernt und blieb bei Umsortierung an der falschen Zeile; Team mit `Q` auf Rang 4 wurde rot | Vollständiges Zurücksetzen pro Rendering; Markierung nur noch über `qualified = NQ` |
| Torschützen | Rang-Kreis wurde nach der Organisationsfarbe immer zusätzlich blau gefärbt | Entfernt |
| Credits | Seitengröße 15, aber nur 14 Zeilen im HTML: jeder 15. Eintrag pro Seite fehlte | Seitengröße 14 |
| Credits | Namen per `innerHTML` (HTML aus CSV wurde interpretiert) | DOM-Knoten mit `textContent` |
| Panel-Gruppenvorschau | Wurde bei neuen Daten nicht aktualisiert; Gruppenbuchstabe aus Array-Index statt aus Daten | Aktualisierung bei jedem Laden, Buchstabe aus den Daten |
| TOP 3 | IDs vertauscht (Eingabe „Rang1“ schrieb in `top2-out`) – funktional korrekt, aber irreführend | IDs bereinigt: `top1` = Platz 1 (Gold) |
| Elfmeter | Wahl des Zustands über Mehrfachklick mit 1 s Wartezeit (am Touchscreen unzuverlässig); kein Zurücksetzen der Schüsse | Jeder Tipp schaltet sofort weiter; Reset-Button; Zustand sichtbar auf den Buttons; Farben folgen Modus und Spielwechsel |
| Elfmeter | `animItemsElfmeter` suchte im Scorebug-Wrapper | Entfernt (Logik in `graphics.js`) |
| Hintergrund | `body` war grau (`#4e4e4e`); ohne OBS-Standard-CSS kein transparentes Overlay | `body` transparent; graue Vorschau nur außerhalb von OBS (`window.obsstudio`), Panel mit eigenem Hintergrund |
| Torliste/Credits | Nach automatischem Ausblenden wusste das Panel nichts davon | Ausblenden über zentrale Grafikverwaltung, Button-Zustand stimmt |

### Steuerpanel (neu)

- Drei Spalten: Spiel/Modus/Timer/Infotext – Einblendungen – Elfmeter/Gruppenvorschau/TOP 3.
- Jeder Einblendungs-Button zeigt **LIVE/AUS**.
- „Alles aus“-Button.
- Modus als drei direkte Buttons statt Durchschalten.
- Timer-Korrektur ± 1 min, farbige Laufanzeige.
- Manueller Infotext, der die Datei überschreibt.
- Datenstatus-Anzeige (grün/rot mit Fehlermeldung).
- Vor/Zurück am Listenende deaktiviert.
- Grafiken, die sich räumlich überlagern, schließen sich gegenseitig aus (Vollbild-Grafiken untereinander; Endstand/Infotext/Elfmeter untereinander).
- Touch-Zielgrößen ≥ 56 px.

### Python-Sync (`controls/PlayerScores`)

- Atomares Schreiben (temporäre Datei + `os.replace`): der Browser liest nie halbe Dateien.
- Fehler einer Quelle blockieren die anderen nicht mehr (vorher brach ein Fehler im Google Sheet den ganzen Durchlauf ab).
- Konfigurations- und Ausgabepfade relativ zum Skript statt zum Arbeitsverzeichnis.
- Emojis aus der Konsolenausgabe entfernt (mögliche `UnicodeEncodeError` in der Windows-Konsole).
- `keyboard` optional; Zeitstempel in der Ausgabe.
- `start-script.bat` ohne hart codierten Benutzerpfad (`py -3` bzw. `python`), installiert `requirements.txt`.

### Struktur

- Neu: `js/core.js` (Zustand, Farbhilfen), `js/match.js`, `js/graphics.js`, `js/panel.js`, `start-webserver.bat`, `requirements.txt`, `.gitignore`, `CHANGELOG.md`.
- Entfernt (in neue Module überführt): `js/scorebug.js`, `js/endstand.js`, `js/coming.js`, `js/modes.js`, `js/infographic.js`, `js/view.js`, leere `css/tables.css`.
- README komplett neu mit Einrichtungs- und Bedienungsanleitung.
