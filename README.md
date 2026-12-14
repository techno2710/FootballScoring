# FootballScoring – Scoreboard-Overlay für Fußball-Livestreams (OBS)

Browserbasiertes Grafik-Overlay mit integriertem Touch-Steuerpanel für Turnier-Livestreams in OBS Studio.
Läuft unter **Windows und macOS**; für beide Systeme gibt es Startskripte, und Pfade in `config.json` dürfen im Format beider Systeme angegeben werden.
Eingesetzt beim Fußballturnier 2025 am SZ-Ybbs.

Die Seite `index.html` ist **3840 × 1080 px** groß und besteht aus zwei Hälften:

| Bereich | x-Pixel | Zweck | Wo sichtbar |
|---|---|---|---|
| Overlay | 0 – 1919 | Alle Grafiken (Scorebug, Tabellen, Turnierbaum …), transparenter Hintergrund | Im Stream (OBS-Canvas) |
| Steuerpanel | 1920 – 3839 | Touch-Bedienoberfläche | Nur im OBS-„Interagieren“-Fenster, auf dem Touchscreen |

Overlay und Panel laufen **in derselben Browser-Instanz** (der OBS-Browserquelle). Darum muss das Panel über das „Interagieren“-Fenster von OBS bedient werden – ein separat in Chrome geöffnetes `index.html` wäre eine eigene, unabhängige Instanz und würde den Stream nicht steuern.

---

## Inhalt

1. [Architektur und Datenfluss](#1-architektur-und-datenfluss)
2. [Voraussetzungen](#2-voraussetzungen)
3. [Ordnerstruktur](#3-ordnerstruktur)
4. [Einrichtung Schritt für Schritt](#4-einrichtung-schritt-für-schritt)
   – [Zentrale Konfiguration (config.json)](#schritt-2--zentrale-konfiguration-configjson)
5. [Bedienung des Steuerpanels](#5-bedienung-des-steuerpanels)
6. [Datenformate](#6-datenformate)
7. [Anpassungen](#7-anpassungen)
8. [Fehlersuche](#8-fehlersuche)
9. [Test ohne OBS](#9-test-ohne-obs)

---

## 1. Architektur und Datenfluss

```mermaid
flowchart LR
    CFG["config.json<br/>(einzige Datei für Techniker)"] -->|Quellen-URLs, Spalten| PY
    GS["Google Sheet<br/>(Torschützen)"] -->|CSV-Export| PY
    BE["Turnier-Backend<br/>(Teams, Spiele)"] -->|CSV-Export| PY
    PY["sync/load_data.py<br/>alle 2 s"] -->|schreibt atomar| CSV["data/*.csv"]
    CFG -->|Titel, Spielzeit, Infotext, Credits| WEB
    CSV -->|fetch, alle 1 s / 5 s| WEB["index.html<br/>(OBS-Browserquelle 3840x1080)"]
    WEB -->|linke Hälfte, zugeschnitten| STREAM["Stream-Canvas 1920x1080"]
    WEB -->|rechte Hälfte| TOUCH["Touchscreen<br/>(OBS 'Interagieren')"]
```

- **Alles, was ein Techniker eintragen muss, steht in `config.json`** im Projektordner: Datenquellen, Spaltennamen des Google Sheets, Spielzeit, Infotext, Veranstaltungstitel, Blätterzeiten und Credits.
- Das Sync-Skript liest `config.json` bei jedem Durchlauf, lädt die Online-Daten und legt sie in `data/` ab.
- Die Webseite liest `config.json` und `data/table-games.csv` jede Sekunde, Teams und Torschützen alle 5 s, und rendert **nur bei geänderten Daten** neu.
- Bedienaktionen im Panel (Einblendungen, Spielwechsel, Elfmeter …) passieren ausschließlich im Browser und werden nicht zurückgeschrieben.

## 2. Voraussetzungen

| Komponente | Windows | macOS |
|---|---|---|
| OBS Studio ≥ 28 | [obsproject.com](https://obsproject.com) | [obsproject.com](https://obsproject.com) (Apple Silicon und Intel) |
| Python ≥ 3.9 | [python.org](https://www.python.org/downloads/), bei der Installation **„Add python.exe to PATH“** aktivieren | [python.org](https://www.python.org/downloads/macos/) oder `brew install python` |
| Zweiter Monitor 1920 × 1080 für das Panel | Touch wird nativ unterstützt | Touch **nicht nativ** unterstützt, siehe [Schritt 4](#schritt-4--monitore-anordnen) |
| Internetverbindung | nur für das Sync-Skript, wenn Quellen URLs sind | wie Windows |
| Turnier-Backend | CSV-Exporte der Tabellen `teams` und `games` (vom Veranstalter) – oder lokale CSV-Dateien | wie Windows |

Python-Pakete (`pandas`, `certifi`, unter Windows zusätzlich `keyboard`) installieren die Startskripte selbst in eine eigene Umgebung `sync/.venv`; am System-Python wird nichts verändert.

## 3. Ordnerstruktur

```
config.json                    ZENTRALE KONFIGURATION – die einzige Datei, die man bearbeitet
index.html                     Overlay + Steuerpanel
start-webserver.bat            Lokaler Webserver für Tests im normalen Browser (Windows)
start-webserver.command        dasselbe für macOS
sync/
  load_data.py                 Sync-Skript (Quellen -> data/)
  sources.py                   Einlesen von config.json, Auflösen von URLs und Pfaden (Windows/macOS)
  start-sync.bat               Startet das Sync-Skript (Windows)
  start-sync.command           Startet das Sync-Skript (macOS)
  requirements.txt             Python-Abhängigkeiten
tests/
  test_sources.py              Tests der Pfadauflösung für beide Systeme
data/                          Vom Sync-Skript erzeugt – nicht von Hand bearbeiten
  table-players.csv            Torschützen
  table-teams.csv              Teams
  table-games.csv              Spiele
css/                           Styles (view.css = Seitenaufteilung + Panel)
js/
  core.js                      Gemeinsamer Zustand (AppState), Farb-/Klassen-Hilfen
  csvJSQL.js                   CSV-Parser (RFC 4180), fetch ohne Cache
  dataloader.js                Lädt config.json und data/*.csv mit Änderungserkennung
  match.js                     Scorebug, Endstand, Coming up, Modus
  graphics.js                  Ein-/Ausblenden aller Grafiken, Slot-Logik
  elfmeter.js, timer.js, turnierbaum.js, grouptable.js,
  torschuetzenliste.js, credits.js, top3.js, panel.js
images/, fonts/                Grafiken und Schriften
```

## 4. Einrichtung Schritt für Schritt

### Schritt 1 – Repository herunterladen

```bash
git clone https://github.com/techno2710/FootballScoring.git
```

oder auf GitHub „Code → Download ZIP“ und entpacken. Der Pfad sollte **keine Sonderzeichen** enthalten (z. B. `C:\Stream\FootballScoring`).

### Schritt 2 – Zentrale Konfiguration (config.json)

`config.json` im Projektordner ist die **einzige Datei, die vor und während des Turniers bearbeitet wird**. Sowohl die Webseite (nach ca. 1 s) als auch das Sync-Skript (beim nächsten Durchlauf) übernehmen Änderungen automatisch – kein Neustart, kein Neuladen der Browserquelle.

```json
{
  "veranstaltung": {
    "titel": "SZ-Ybbs Fußballturnier 2025"
  },
  "spiel": {
    "spielzeitSekunden": 480
  },
  "infotext": "INFOTEXT HIER EINTRAGEN!",
  "datenquellen": {
    "torschuetzen": {
      "url": "https://docs.google.com/spreadsheets/d/<SHEET-ID>/export?format=csv&gid=0",
      "spalten": {
        "spielername": "Spielername",
        "mannschaft": "Mannschaftsname",
        "tore": "Toranzahl"
      }
    },
    "teams": "https://<backend>/table-teams.csv",
    "spiele": "https://<backend>/table-games.csv",
    "syncIntervallSekunden": 2
  },
  "anzeige": {
    "torlisteBlaetternSekunden": 10,
    "creditsBlaetternSekunden": 10
  },
  "credits": [
    {"name": "Sebastian Zöchbauer", "gruppe": "Regie", "organisation": "HTL"},
    {"name": "Anna Müller", "gruppe": "Kamera", "organisation": "HAK"}
  ]
}
```

| Feld | Bedeutung | Gelesen von |
|---|---|---|
| `veranstaltung.titel` | Überschrift der Credits und Titel des Browser-Tabs | Webseite |
| `spiel.spielzeitSekunden` | Startwert des Timers (480 = 8 min). Wird nur übernommen, solange der Timer nicht läuft. | Webseite |
| `infotext` | Text der Info-Einblendung. Kann im Panel temporär überschrieben werden. | Webseite |
| `datenquellen.torschuetzen.url` | CSV-Export-Link des Google Sheets. Das Sheet muss per Link lesbar sein („Jeder mit dem Link: Betrachter“). `gid` = ID des Tabellenblatts (in der Sheet-URL hinter `#gid=`). | Sync-Skript |
| `datenquellen.torschuetzen.spalten` | Wie die Spalten **im Google Sheet** heißen. Heißt die Spalte dort z. B. „Tore“, trägt man bei `"tore"` den Wert `"Tore"` ein. | Sync-Skript |
| `datenquellen.teams`, `datenquellen.spiele` | CSV-Exporte des Turnier-Backends (URL) oder lokale CSV-Dateien (Pfad, siehe unten) | Sync-Skript |
| `datenquellen.syncIntervallSekunden` | Abfrageintervall (mindestens 0,5) | Sync-Skript |
| `anzeige.torlisteBlaetternSekunden`, `anzeige.creditsBlaetternSekunden` | Blätterzeit von Torliste und Credits; gilt ab dem nächsten Einblenden | Webseite |
| `credits` | Eine Zeile pro Person: `name`, `gruppe` (Rolle, danach wird sortiert), `organisation` (`HTL`, `HAK`, sonst gemischte Farbe) | Webseite |

Regeln beim Bearbeiten (JSON-Format):
- Texte immer in doppelten Anführungszeichen `"…"`, Zahlen ohne.
- Zwischen Einträgen ein Komma, **nach dem letzten Eintrag einer Liste/eines Blocks kein Komma**.
- Ein Anführungszeichen innerhalb eines Textes als `\"` schreiben.
- Am einfachsten mit einem Editor mit JSON-Prüfung bearbeiten (z. B. VS Code, Notepad++ mit JSON-Plugin).

#### Datenquellen: URLs und Pfade unter Windows und macOS

Jede der drei Quellen (`torschuetzen.url`, `teams`, `spiele`) darf eine Web-Adresse **oder** eine lokale Datei sein. Lokale Dateien eignen sich, wenn das Backend nicht erreichbar ist oder die Daten von einem USB-Stick bzw. Netzlaufwerk kommen.

| Angabe | Windows | macOS |
|---|---|---|
| Web-Adresse | `"https://…/table-teams.csv"` | `"https://…/table-teams.csv"` |
| Absoluter Pfad | `"C:\\Turnier\\teams.csv"`, `"C:/Turnier/teams.csv"` oder auch `"C:\Turnier\teams.csv"` | `"/Users/max/Turnier/teams.csv"` |
| Benutzerordner | `"~/Documents/Turnier/teams.csv"` | `"~/Documents/Turnier/teams.csv"` |
| USB-Stick / externes Laufwerk | `"E:/teams.csv"` | `"/Volumes/USB-STICK/teams.csv"` |
| Netzlaufwerk | `"//server/freigabe/teams.csv"` | `"/Volumes/freigabe/teams.csv"` (vorher im Finder verbinden) |
| Relativ zum Projektordner | `"eigene/teams.csv"` oder `"eigene\\teams.csv"` | `"eigene/teams.csv"` |
| file-URL | `"file:///C:/Turnier/teams%20neu.csv"` | `"file:///Users/max/Turnier/teams.csv"` |

Hinweise:
- **Windows-Pfade dürfen direkt aus dem Explorer kopiert werden**, auch mit einfachen Backslashes. „Als Pfad kopieren“ (Umschalt + Rechtsklick) liefert den Pfad bereits in Anführungszeichen: Dann den **ganzen Wert samt der vorhandenen Anführungszeichen** ersetzen, sonst entsteht `""C:\…""` und damit ein Syntaxfehler. Streng genommen verlangt JSON doppelte Backslashes (`C:\\Turnier`); Webseite und Sync-Skript reparieren einfache Backslashes aber automatisch, auch Kombinationen wie `\t` in `C:\turnier`, die JSON sonst als Tabulator lesen würde.
- **Am sichersten sind Schrägstriche** (`C:/Turnier/teams.csv`): Sie funktionieren unter Windows und brauchen keine Sonderbehandlung.
- **Netzlaufwerke unter Windows** am besten mit Schrägstrichen (`//server/freigabe/…`) oder als Laufwerksbuchstabe angeben.
- **Relative Pfade** (ohne Laufwerk bzw. ohne führenden `/`) beziehen sich immer auf den Projektordner. Damit funktioniert dieselbe `config.json` unverändert auf Windows und macOS – die beste Wahl, wenn das Projekt zwischen Rechnern wandert.
- Ein Windows-Pfad (`C:\…`) auf einem Mac führt zu einer klaren Fehlermeldung im Sync-Fenster statt zu einem stillen Fehler.
- Beim Start und nach jeder Änderung schreibt das Sync-Skript, auf welche Datei bzw. URL jede Quelle aufgelöst wurde:
  ```
  [14:02:10] Quellen:
    Torschuetzen https://docs.google.com/spreadsheets/d/…/export?format=csv&gid=0
    Teams        C:\Stream\FootballScoring\eigene\teams.csv
    Spiele       E:\games.csv
  ```

Bei einem Tippfehler passiert nichts Schlimmes: Webseite und Sync-Skript **behalten die letzte gültige Konfiguration**. Die Statusleiste im Panel wird rot und zeigt z. B. „config.json: Syntaxfehler in Zeile 9“, das Sync-Skript meldet Zeile und Spalte. Nach dem Korrigieren und Speichern wird die Leiste wieder grün.

### Schritt 3 – Sync-Skript starten

| System | Start |
|---|---|
| Windows | Doppelklick auf `sync\start-sync.bat` |
| macOS | Doppelklick auf `sync/start-sync.command` (öffnet das Terminal) |

Beim ersten Start legt das Skript eine eigene Python-Umgebung in `sync/.venv` an und installiert die Pakete aus `requirements.txt` (einmalig, ca. 1 Minute, Internet nötig). Danach läuft es dauerhaft; das Fenster offen lassen.

**macOS, erster Start:** Dateien aus dem Internet blockiert macOS beim Doppelklick („kann nicht geöffnet werden, da es von einem nicht verifizierten Entwickler stammt“). Einmalig **Rechtsklick → Öffnen → Öffnen** wählen. Falls „keine Berechtigung“ erscheint (Ausführrecht ging beim Entpacken verloren), im Terminal im Projektordner:

```bash
chmod +x sync/start-sync.command start-webserver.command
xattr -dr com.apple.quarantine .
```

Manuell starten (beide Systeme):

```bash
cd sync
python3 -m venv .venv                                   # Windows: py -3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt     # Windows: .venv\Scripts\python -m pip install -r requirements.txt
.venv/bin/python load_data.py                           # Windows: .venv\Scripts\python load_data.py
```

Erwartete Ausgabe (Windows; unter macOS entsprechend mit `/Users/...`-Pfaden):

```
[14:02:10] Hotkey: STRG + ALT + UMSCHALT + 5 -> Pause / Fortsetzen
[14:02:10] Sync gestartet. Konfiguration: C:\Stream\FootballScoring\config.json
[14:02:10] Ausgabe: C:\Stream\FootballScoring\data
[14:02:10] Quellen:
  Torschuetzen https://docs.google.com/spreadsheets/d/…/export?format=csv&gid=0
  Teams        https://…/table-teams.csv
  Spiele       https://…/table-games.csv
[14:02:11] OK  data/table-players.csv
[14:02:11] OK  data/table-teams.csv
[14:02:11] OK  data/table-games.csv
```

`FEHLER …`-Zeilen betreffen nur die jeweilige Quelle, die anderen werden weiter aktualisiert. Fehlt eine Spalte im Google Sheet, nennt die Meldung die tatsächlich vorhandenen Spalten – diese dann unter `datenquellen.torschuetzen.spalten` eintragen.

Pausieren: unter Windows mit **STRG + ALT + UMSCHALT + 5** (z. B. um eine Datei in `data/` manuell zu korrigieren). Unter macOS gibt es keinen globalen Hotkey (er bräuchte Administratorrechte); dort das Skript mit **STRG + C** beenden und später neu starten.

> Ohne Internet bzw. ohne Backend kann man die CSVs in `data/` auch von Hand pflegen (Sync-Skript dann nicht starten oder pausieren) oder in `config.json` auf lokale Dateien zeigen lassen – das Overlay merkt Änderungen innerhalb von 1–5 s.

### Schritt 4 – Monitore anordnen

**Windows** – Einstellungen → System → Bildschirm:

1. Hauptmonitor und Touchscreen auf **1920 × 1080** und **Skalierung 100 %** stellen.
2. Den Touchscreen **rechts neben** dem Hauptmonitor anordnen, Oberkanten bündig.
3. Systemsteuerung → „Tablet PC-Einstellungen“ → **Setup/Kalibrieren** und den Touch dem richtigen Bildschirm zuordnen (sonst landen Touch-Eingaben auf dem Hauptmonitor).

**macOS** – Systemeinstellungen → Displays:

1. Beide Monitore auf **1920 × 1080** stellen („Mehr Platz“/„Skaliert“ so wählen, dass 1920 × 1080 angezeigt wird).
2. **Anordnen …**: zweiten Monitor **rechts neben** den Hauptmonitor ziehen, Oberkanten bündig.
3. **Wichtig:** Systemeinstellungen → Schreibtisch & Dock → Mission Control → **„Monitore verwenden verschiedene Spaces“ ausschalten**, danach ab- und wieder anmelden. Sonst kann ein Fenster nicht über beide Monitore reichen und Schritt 8 funktioniert nicht.
4. **Touch:** macOS unterstützt Touchscreens nicht nativ. Manche Touch-Monitore funktionieren ohne Treiber als Maus (ein Finger = Klick), andere brauchen einen Treiber des Herstellers oder eine Lösung wie UPDD (Touch-Base). Vor dem Turnier testen; notfalls das Panel mit der Maus bedienen.

### Schritt 5 – OBS-Canvas prüfen

Einstellungen → Video:

- Basis-Auflösung (Canvas): **1920 × 1080**
- Ausgabe-Auflösung: nach Bedarf (meist 1920 × 1080)

### Schritt 6 – Browserquelle anlegen

1. In der Szene: **Quellen → + → Browser**, Name z. B. `Scoreboard`.
2. Eigenschaften:

| Einstellung | Wert |
|---|---|
| Lokale Datei | **aktiviert**, `index.html` aus dem Projektordner wählen |
| Breite | **3840** |
| Höhe | **1080** |
| Benutzerdefinierte Bildrate | aus (oder 60, passend zum Stream) |
| Benutzerdefiniertes CSS | Standardwert belassen (`body { background-color: rgba(0, 0, 0, 0); margin: 0px auto; overflow: hidden; }`) |
| Quelle herunterfahren, wenn nicht sichtbar | **aus** (sonst gehen Zustand, Timer und Elfmeterstand verloren) |
| Browser aktualisieren, wenn Szene aktiv wird | **aus** (aus demselben Grund) |

3. OK.

### Schritt 7 – Quelle auf die linke Hälfte zuschneiden

Damit ausschließlich das Overlay im Stream landet und das Panel garantiert unsichtbar bleibt:

1. Rechtsklick auf die Quelle → **Transformieren → Transformation bearbeiten** (Strg + E).
2. Werte setzen:

| Feld | Wert |
|---|---|
| Position | 0 px, 0 px |
| Rotation | 0 |
| Größe | 3840 × 1080 (Originalgröße, *nicht* skalieren) |
| Zuschneiden rechts | **1920 px** |
| Begrenzungsrahmen-Typ | Kein Begrenzungsrahmen |

Ergebnis: Die Quelle ist effektiv 1920 × 1080 groß und füllt den Canvas exakt. (Die frühere Variante „rechte Hälfte über den Canvas hinausragen lassen“ funktioniert ebenfalls, ist aber anfälliger für versehentliches Verschieben.)

> Das Zuschneiden betrifft nur die Darstellung im Canvas. Im Interagieren-Fenster bleibt die volle Seite inklusive Panel bedienbar.

### Schritt 8 – Steuerpanel auf den Touchscreen bringen

1. Rechtsklick auf die Browserquelle → **Interagieren**. Es öffnet sich ein Fenster mit der gesamten 3840 × 1080-Seite.
2. Das Fenster so ziehen und aufziehen, dass es **beide Monitore überspannt**: linke Fensterkante an der linken Kante des Hauptmonitors, rechte Kante an der rechten Kante des Touchscreens, volle Höhe.
   OBS skaliert den Inhalt auf die Fenstergröße; bei ca. 3840 px Fensterbreite liegt das Panel damit ungefähr 1:1 auf dem Touchscreen.
3. Das Fenster mit OBS-Hauptfenster in den Vordergrund/Hintergrund schalten nach Bedarf. Der linke Teil (Overlay-Vorschau) darf vom OBS-Fenster verdeckt werden; nur die rechte Hälfte muss auf dem Touchscreen frei sichtbar sein.

Unter macOS muss dafür „Monitore verwenden verschiedene Spaces“ ausgeschaltet sein (Schritt 4); das Fenster lässt sich dann über die rechte untere Ecke auf beide Monitore aufziehen. Nicht die grüne Vollbild-Taste verwenden – sie legt das Fenster auf einen einzelnen Monitor.

Tipps:
- Die Leiste unten links im Panel zeigt den **Datenstatus**: grün = Daten aktuell, rot = Ladefehler oder keine Aktualisierung seit über 5 s.
- Touch-Eingaben werden von Windows als Mausklicks an das Interagieren-Fenster übergeben. Das Fenster muss den Fokus haben; im Zweifel einmal auf die Titelleiste tippen.
- Wird das Interagieren-Fenster geschlossen, läuft die Browserquelle unverändert weiter (Zustand bleibt erhalten).

### Schritt 9 – Funktionstest vor dem Stream

1. Panel: **Scorebug** antippen → erscheint oben links im OBS-Vorschaubild, der Button leuchtet rot mit „LIVE“.
2. **Nächstes ▶** → Teamnamen im Scorebug wechseln.
3. **Start** → Timer läuft im Scorebug.
4. **Alles aus** → alle Grafiken verschwinden.
5. Status-Leiste ist grün.

## 5. Bedienung des Steuerpanels

Das Panel ist in drei Spalten gegliedert.

### Spalte 1 – Aktuelles Spiel, Modus, Zeit, Infotext

| Element | Funktion |
|---|---|
| Spielkarte | Aktuelles Spiel mit Stand und Teamfarben, darunter „Spiel x / y  \|  Modus G/V/H/S/F“ |
| ◀ Vorheriges / Nächstes ▶ | Wechselt das aktuelle Spiel (Reihenfolge = Zeilen in `table-games.csv`). Am Listenanfang/-ende ausgegraut. |
| Modus: Regulär / Kl. Finale / Gr. Finale | Färbt Ergebnis-Kreise (Scorebug, Endstand, Elfmeter, Coming up) in Teamfarben, Silber oder Gold. Der aktive Modus ist hervorgehoben. |
| Timer | Countdown ab `spiel.spielzeitSekunden` aus `config.json`. Grün = läuft, rot = abgelaufen. |
| Start / Stopp / Reset | Reset setzt auf den Startwert aus `config.json` zurück. |
| − 1 min / + 1 min | Korrektur der laufenden Zeit (z. B. Nachspielzeit). |
| Infotext | Zeigt den Text der Info-Einblendung (`infotext` aus `config.json`). |
| Manueller Infotext | Überschreibt den Text aus `config.json` sofort, solange das Feld nicht leer ist. „Leeren“ kehrt zum Text aus `config.json` zurück. |
| Statusleiste | Datenstatus mit Anzahl geladener Spiele/Teams/Torschützen bzw. Fehlermeldung (Ladefehler oder Syntaxfehler in `config.json`). |

### Spalte 2 – Einblendungen

Jeder Button schaltet eine Grafik ein bzw. aus. Ein **leuchtend roter Button mit „LIVE“** bedeutet: Die Grafik ist gerade im Stream sichtbar.

| Button | Grafik | Position |
|---|---|---|
| Scorebug | Teams, Stand, Timer | oben links, unabhängig |
| Endstand | Ergebnis groß | unten mittig |
| Infotext | Info-Laufzeile | unten mittig |
| Elfmeter | Elfmeterschießen | unten mittig |
| Coming up | Nächste drei Spiele | Vollbild |
| Gruppen | Gruppenübersicht ohne Punkte | Vollbild |
| Punktetabelle | Gruppen mit Rang und Punkten, ausgeschiedene Teams rot | Vollbild |
| Turnierbaum | Viertelfinale bis Finale, füllt sich automatisch | Vollbild |
| Torschützen | Torschützenliste, blättert (Zeit in `config.json`), blendet sich nach der letzten Seite aus | Vollbild |
| Credits | Mitwirkende aus `config.json`, blättert, blendet sich danach aus | Vollbild |
| TOP 3 | Podest mit den Namen aus Spalte 3 | Vollbild |
| Alles aus | Blendet alles aus („Panik-Knopf“) | – |

**Gegenseitiger Ausschluss:** Die Vollbild-Grafiken liegen übereinander, ebenso die drei unteren Einblendungen. Wird eine Grafik eingeblendet, werden andere Grafiken derselben Gruppe automatisch ausgeblendet. Der Scorebug ist davon unabhängig.

### Spalte 3 – Elfmeter, Gruppenvorschau, TOP 3

| Element | Funktion |
|---|---|
| A1 – A5, B1 – B5 | Jeder Tipp schaltet weiter: **offen** (grau) → **Treffer** (grün, im Overlay Teamfarbe bzw. Silber/Gold) → **Fehlschuss** (rot) → offen. Sofortige Reaktion, keine Wartezeit. |
| Bonus +x : +y | Blendet die Bonus-Kreise (Schüsse ab dem 6.) im Overlay ein/aus; leuchtet, wenn sichtbar. |
| A − / A + / B − / B + | Zähler der Bonus-Treffer |
| Elfmeter komplett zurücksetzen | Alle zehn Schüsse auf „offen“, Bonus auf +0. **Vor jedem neuen Elfmeterschießen drücken.** |
| Gruppenvorschau ◀ ▶ | Blättert durch die Gruppen (nur Vorschau im Panel, ausgeschiedene Teams durchgestrichen) |
| TOP 3 Podest | Platz 1 (Gold, Mitte), Platz 2 (Silber, links), Platz 3 (Bronze, rechts). Änderungen erscheinen sofort. |

### Typischer Ablauf eines Spiels

1. Vor Anpfiff: **Coming up** zeigen, danach ausblenden.
2. **Nächstes ▶** bis das richtige Spiel aktiv ist, **Scorebug** einblenden, **Reset**, **Start** beim Anpfiff.
3. Tore werden im Backend eingetragen und erscheinen automatisch (≤ 3 s Verzögerung).
4. Abpfiff: **Stopp**, **Endstand** einblenden.
5. Bei Gleichstand in der K.-o.-Phase: **Elfmeter komplett zurücksetzen**, **Elfmeter** einblenden, Schüsse antippen.
6. Für Finalspiele vorher **Kl. Finale** bzw. **Gr. Finale** wählen, danach zurück auf **Regulär**.

## 6. Datenformate

Die Dateien in `data/` werden vom Sync-Skript erzeugt. Man muss sie nur kennen, wenn man ohne Backend arbeitet oder Fehler sucht.
Alle CSV-Dateien: UTF-8, Komma als Trennzeichen, erste Zeile = Spaltennamen. Felder mit Komma stehen in Anführungszeichen (`"Huber, Max"`).

### `data/table-teams.csv`

| Spalte | Inhalt |
|---|---|
| `teamname` | Eindeutiger Teamname (Schlüssel für alle Verknüpfungen) |
| `gruppe` | `A` – `F` |
| `punkte` | Gruppenpunkte (Zahl) |
| `organisation` | `HTL` (blau), `HAK` (orange), alles andere = gemischt (blau/orange) |
| `qualified` | `NQ` = ausgeschieden (rot in der Punktetabelle), `Q` oder leer = normal |

### `data/table-games.csv`

| Spalte | Inhalt |
|---|---|
| `teamnameA`, `teamnameB` | Teamnamen (sollten in `table-teams.csv` existieren, sonst neutrale Farbe) |
| `punkteA`, `punkteB` | Aktueller Spielstand |
| `modus` | `G` Gruppenspiel, `V` Viertelfinale, `H` Halbfinale, `S` Spiel um Platz 3, `F` Finale |

Der Turnierbaum nimmt die ersten vier `V`-Spiele (in Dateireihenfolge) als Viertelfinale 1–4, die ersten zwei `H`-Spiele als Halbfinale 1–2, das erste `S`- und das erste `F`-Spiel. Jeder Slot erscheint mit Name und Farbe, sobald das Spiel in der Datei steht; noch unbekannte Slots zeigen `???`.

### `data/table-players.csv`

`Spielername,Mannschaftsname,Toranzahl` – internes Format. Die Spaltennamen im Google Sheet dürfen anders lauten; die Zuordnung steht in `config.json` unter `datenquellen.torschuetzen.spalten`.

### Wichtig für passende Daten

Teamnamen sind der Schlüssel zwischen allen Quellen. Ein Team muss im Google Sheet (Mannschaft), in `table-teams.csv` und in `table-games.csv` **exakt gleich** geschrieben sein (Groß-/Kleinschreibung, Leerzeichen, Bindestriche). Sonst erscheint es in neutraler Farbe bzw. fehlt in der Torschützenliste die Teamfarbe.

## 7. Anpassungen

Alles Inhaltliche (Titel, Zeiten, Texte, Credits, Datenquellen) steht in `config.json`, siehe Schritt 2. Darüber hinaus nur im Code:

| Was | Wo |
|---|---|
| Ladeintervalle der Webseite | `js/dataloader.js`: `STATIC_RELOAD_INTERVAL`, `DYNAMIC_RELOAD_INTERVAL` |
| Farben | `css/style.css`, Abschnitt `COLOR SECTION` |
| Welche Grafiken sich ausschließen | `js/graphics.js`, Feld `slot` (`null` = unabhängig) |

## 8. Fehlersuche

| Symptom | Ursache / Lösung |
|---|---|
| Statusleiste rot „config.json: Syntaxfehler in Zeile …“ | Tippfehler in `config.json` (fehlendes Komma, Komma zu viel, fehlendes Anführungszeichen). In der genannten Zeile oder der Zeile davor korrigieren. Bis dahin gelten die letzten gültigen Werte. |
| Statusleiste rot „Ladefehler … HTTP 404“ | Datei in `data/` fehlt: Sync-Skript läuft nicht oder hat noch nichts geschrieben. `sync/start-sync.bat` (Windows) bzw. `sync/start-sync.command` (macOS) starten, Ausgabe prüfen. |
| Sync meldet „Datei nicht gefunden: …“ | Der angezeigte, bereits aufgelöste Pfad existiert nicht. Tippfehler, falscher Laufwerksbuchstabe, USB-Stick bzw. Netzlaufwerk nicht verbunden? |
| Sync meldet „… ist ein Windows-Pfad und funktioniert auf diesem System nicht“ | Die `config.json` stammt von einem Windows-Rechner. Pfad im macOS-Format eintragen oder – besser für beide Systeme – einen relativen Pfad zum Projektordner verwenden. |
| Sync meldet „Zertifikatsfehler“ (macOS) | Python von python.org: im Finder unter Programme → Python 3.x einmalig `Install Certificates.command` doppelklicken. |
| `.command`-Datei lässt sich nicht öffnen (macOS) | Rechtsklick → Öffnen; bei „keine Berechtigung“ `chmod +x` und `xattr -dr com.apple.quarantine .` (siehe Schritt 3). |
| Interagieren-Fenster lässt sich nicht über beide Monitore ziehen (macOS) | „Monitore verwenden verschiedene Spaces“ ausschalten und neu anmelden (Schritt 4). |
| Statusleiste rot, Seite im normalen Browser per Doppelklick geöffnet | Browser blockieren `fetch` auf `file://`. Siehe [Test ohne OBS](#9-test-ohne-obs). |
| Daten werden nicht aktualisiert | Sync-Skript pausiert (Hotkey)? Konsole des Skripts zeigt `FEHLER`? Google Sheet noch freigegeben? URLs in `config.json` korrekt? |
| Grauer statt transparenter Hintergrund in OBS | Benutzerdefiniertes CSS der Browserquelle wurde gelöscht. Standardwert wiederherstellen (siehe Schritt 6). |
| Panel im Stream sichtbar | Zuschneiden rechts 1920 px fehlt (Schritt 7). |
| Touch reagiert nicht / trifft falsch | Windows: Touch-Kalibrierung (Schritt 4), Skalierung 100 %, Interagieren-Fenster fokussieren. macOS: Touch-Treiber nötig (Schritt 4). |
| Zustand nach Szenenwechsel weg | „Quelle herunterfahren, wenn nicht sichtbar“ bzw. „Browser aktualisieren, wenn Szene aktiv wird“ deaktivieren. |
| Team erscheint in neutraler Farbe | Teamname in `table-games.csv` / Google Sheet weicht von `table-teams.csv` ab (Groß-/Kleinschreibung, Leerzeichen). |
| Sync meldet „Spalte(n) fehlen im Google Sheet“ | Spaltennamen im Sheet unter `datenquellen.torschuetzen.spalten` eintragen; die Meldung listet die vorhandenen Spalten auf. |
| JavaScript-Fehler ansehen | OBS mit `--remote-debugging-port=9222` starten, in Chrome `http://localhost:9222` öffnen. |

## 9. Test ohne OBS

Browser verbieten `fetch()` auf lokale Dateien. Zum Testen im normalen Browser:

1. `start-webserver.bat` (Windows) bzw. `start-webserver.command` (macOS) im Projektordner per Doppelklick starten. Die Seite öffnet sich automatisch unter `http://localhost:8080/index.html`.
2. Mit **Strg + Minus** (macOS: **Cmd + Minus**) auf 50 % zoomen, dann sind Overlay und Panel nebeneinander sichtbar.

Außerhalb von OBS bekommt die Overlay-Hälfte zur besseren Lesbarkeit einen grauen Hintergrund; in OBS bleibt sie transparent.

Die Pfadauflösung lässt sich auf jedem System mit den mitgelieferten Tests prüfen (simuliert Windows und macOS):

```bash
python3 -m unittest discover tests        # Windows: py -3 -m unittest discover tests
```

---

Änderungshistorie: siehe [CHANGELOG.md](CHANGELOG.md). Lizenz: siehe [LICENSE](LICENSE).
