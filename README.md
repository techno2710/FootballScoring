# FootballScoring – Scoreboard-Overlay für Fußball-Livestreams (OBS)

Browserbasiertes Grafik-Overlay mit eigener Steuerseite für Turnier-Livestreams in OBS Studio.
Läuft unter **Windows und macOS**; für beide Systeme gibt es Startskripte, und Pfade in `config.json` dürfen im Format beider Systeme angegeben werden.
Eingesetzt beim Fußballturnier 2025 am SZ-Ybbs.

Das Projekt besteht aus **zwei getrennten Seiten**, die ein kleiner lokaler Server verbindet:

| Seite | Größe | Zweck | Wo geöffnet |
|---|---|---|---|
| `overlay.html` | fest **1920 × 1080**, transparenter Hintergrund | Alle Grafiken (Scorebug, Tabellen, Turnierbaum …) | als **OBS-Browserquelle** |
| `control.html` | **responsive** (Touchscreen, Laptop, Tablet, Handy) | Steuerung aller Einblendungen, Timer, Elfmeter … | in einem **normalen Browser-Tab** |

Jede Aktion in der Steuerung geht an den Server (`server/server.py`), der sie sofort an alle offenen Overlays und Steuerungen weitergibt. Dadurch funktioniert die Steuerung, obwohl OBS und Chrome getrennte Browser sind. Mehrere Steuerungen gleichzeitig (z. B. Touchscreen und Laptop) bleiben synchron, und der Zustand übersteht ein Neuladen der OBS-Quelle oder einen Neustart des Servers.

---

## Inhalt

1. [Architektur und Datenfluss](#1-architektur-und-datenfluss)
2. [Voraussetzungen](#2-voraussetzungen)
3. [Ordnerstruktur](#3-ordnerstruktur)
4. [Einrichtung Schritt für Schritt](#4-einrichtung-schritt-für-schritt)
   – [Zentrale Konfiguration (config.json)](#schritt-2--zentrale-konfiguration-configjson)
5. [Bedienung der Steuerung](#5-bedienung-der-steuerung)
6. [Datenformate](#6-datenformate)
7. [Anpassungen](#7-anpassungen)
8. [Fehlersuche](#8-fehlersuche)
9. [Tests](#9-tests)

---

## 1. Architektur und Datenfluss

```mermaid
flowchart LR
    CFG["config.json<br/>(einzige Datei für Techniker)"] -->|Quellen, Spalten| PY
    GS["Google Sheet<br/>(Torschützen)"] -->|CSV-Export| PY
    BE["Turnier-Backend<br/>(Teams, Spiele)"] -->|CSV-Export| PY
    PY["sync/load_data.py<br/>alle 2 s"] -->|schreibt atomar| CSV["data/*.csv"]
    SRV["server/server.py<br/>Steuerzustand"]
    CTL["control.html<br/>Browser-Tab, Touchscreen, Tablet"] -->|Aktion als Patch| SRV
    SRV -->|Zustand live per SSE| CTL
    SRV -->|Zustand live per SSE| OVL["overlay.html<br/>OBS-Browserquelle 1920x1080"]
    CSV -->|lesen alle 1 s / 5 s| OVL
    CSV --> CTL
    CFG --> OVL
    CFG --> CTL
    OVL --> STREAM["Stream"]
```

- **Alles, was ein Techniker eintragen muss, steht in `config.json`** im Projektordner: Datenquellen, Spaltennamen des Google Sheets, Spielzeit, Infotext, Veranstaltungstitel, Blätterzeiten, Credits und die Server-Einstellungen.
- **Zwei Hintergrundprogramme:**
  - Das **Sync-Skript** lädt Online-Daten in `data/`.
  - Der **Server** liefert beide Seiten aus und hält den Steuerzustand (welche Grafik sichtbar ist, aktuelles Spiel, Modus, Timer, Elfmeter, TOP 3, manueller Infotext).
- **Overlay und Steuerung** lesen `config.json` und `data/*.csv` selbst und rendern nur bei Änderungen neu. Den Steuerzustand bekommen sie per Server-Sent Events, Änderungen schickt die Steuerung als kleine JSON-Patches.
- **Timer über die Serveruhr:** Startzeitpunkt plus Restzeit. Alle Seiten zeigen dieselbe Zeit, auch nach einem Neuladen.
- **Gespeicherter Zustand:** Der Steuerzustand liegt in `data/control-state.json` und wird beim Serverstart wiederhergestellt.

## 2. Voraussetzungen

| Komponente | Windows | macOS |
|---|---|---|
| OBS Studio ≥ 28 | [obsproject.com](https://obsproject.com) | [obsproject.com](https://obsproject.com) (Apple Silicon und Intel) |
| Python ≥ 3.9 | [python.org](https://www.python.org/downloads/), bei der Installation **„Add python.exe to PATH“** aktivieren | [python.org](https://www.python.org/downloads/macos/) oder `brew install python` |
| Gerät für die Steuerung | beliebiger Browser: zweiter Monitor/Touchscreen, Laptop, Tablet oder Handy | wie Windows; ein Touch-Monitor am Mac braucht ggf. einen Treiber, siehe [Schritt 6](#schritt-6--steuerung-öffnen) |
| Browser | aktuelles Chrome, Edge, Firefox oder Safari | wie Windows |
| Internetverbindung | nur für das Sync-Skript, wenn Quellen URLs sind | wie Windows |
| Turnier-Backend | CSV-Exporte der Tabellen `teams` und `games` (vom Veranstalter) – oder lokale CSV-Dateien | wie Windows |
| Jetbrains Mono | [Download](https://www.jetbrains.com/lp/mono/) | Installation notwendig |

Der Server braucht nur Python selbst (Standardbibliothek). Die Pakete für das Sync-Skript (`pandas`, `certifi`, unter Windows zusätzlich `keyboard`) installiert dessen Startskript in eine eigene Umgebung `sync/.venv`; am System-Python wird nichts verändert.

## 3. Ordnerstruktur

```
config.json                    ZENTRALE KONFIGURATION – die einzige Datei, die man bearbeitet
overlay.html                   Overlay für OBS (1920 x 1080)
control.html                   Steuerung (responsive)
index.html                     Startseite mit Links zu beiden Seiten
start-server.bat               Startet den Server und öffnet die Steuerung (Windows)
start-server.command           dasselbe für macOS
server/
  server.py                    Server: liefert die Seiten aus, hält und verteilt den Steuerzustand
sync/
  load_data.py                 Sync-Skript (Quellen -> data/)
  sources.py                   Einlesen von config.json, Auflösen von URLs und Pfaden (Windows/macOS)
  start-sync.bat               Startet das Sync-Skript (Windows)
  start-sync.command           Startet das Sync-Skript (macOS)
  requirements.txt             Python-Abhängigkeiten des Sync-Skripts
data/                          Vom Sync-Skript bzw. Server erzeugt – nicht von Hand bearbeiten
  table-players.csv            Torschützen
  table-teams.csv              Teams
  table-games.csv              Spiele
  control-state.json           Gespeicherter Steuerzustand (nicht im Repository)
css/
  base.css                     Schriften und Organisationsfarben (Overlay und Steuerung)
  control.css                  Steuerung
  view.css, style.css, ...     Overlay
js/
  core.js                      Gemeinsame Hilfen, Grafikliste (GRAPHICS), Datenzustand
  csvJSQL.js                   CSV-Parser (RFC 4180), fetch ohne Cache
  dataloader.js                Lädt config.json und data/*.csv mit Änderungserkennung
  state-client.js              Verbindung zum Server (SSE, Patches, Serveruhr)
  overlay/                     Nur Overlay: Rendern der Grafiken
  control/control.js           Nur Steuerung: Bedienung und Anzeige
tests/
  test_sources.py              Tests der Pfadauflösung für beide Systeme
  browser_test.py              Browser-Funktionstest Overlay + Steuerung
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
    "spielzeitSekunden": 480,
    "elfmeterSchuesse": 5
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
  "server": {
    "port": 8080,
    "netzwerkfreigabe": false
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
| `spiel.elfmeterSchuesse` | Standard-Schussanzahl pro Team beim Elfmeterschießen (3 bis 7). Gilt beim ersten Serverstart und bei jedem „Elfmeter zurücksetzen“; während des Turniers lässt sich die Anzahl in der Steuerung jederzeit ändern. | Steuerung, Server |
| `infotext` | Text der Info-Einblendung. Kann in der Steuerung temporär überschrieben werden. | Webseite |
| `datenquellen.torschuetzen.url` | CSV-Export-Link des Google Sheets. Das Sheet muss per Link lesbar sein („Jeder mit dem Link: Betrachter“). `gid` = ID des Tabellenblatts (in der Sheet-URL hinter `#gid=`). | Sync-Skript |
| `datenquellen.torschuetzen.spalten` | Wie die Spalten **im Google Sheet** heißen. Heißt die Spalte dort z. B. „Tore“, trägt man bei `"tore"` den Wert `"Tore"` ein. | Sync-Skript |
| `datenquellen.teams`, `datenquellen.spiele` | CSV-Exporte des Turnier-Backends (URL) oder lokale CSV-Dateien (Pfad, siehe unten) | Sync-Skript |
| `datenquellen.syncIntervallSekunden` | Abfrageintervall (mindestens 0,5) | Sync-Skript |
| `server.port` | Port des Servers (Standard `8080`). Ändert man ihn, ändert sich auch die URL in OBS. Wird beim Serverstart gelesen. | Server |
| `server.netzwerkfreigabe` | `false`: Steuerung nur auf diesem Rechner erreichbar. `true`: auch von Tablet/Handy im selben Netzwerk (siehe [Schritt 6](#schritt-6--steuerung-öffnen)). Wird beim Serverstart gelesen. | Server |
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

Bei einem Tippfehler passiert nichts Schlimmes: Webseite und Sync-Skript **behalten die letzte gültige Konfiguration**. In der Steuerung wird „Daten“ rot, und eine Leiste zeigt z. B. „config.json: Syntaxfehler in Zeile 9“, das Sync-Skript meldet Zeile und Spalte. Nach dem Korrigieren und Speichern wird die Anzeige wieder grün.

### Schritt 3 – Server starten

| System | Start |
|---|---|
| Windows | Doppelklick auf `start-server.bat` |
| macOS | Doppelklick auf `start-server.command` (beim ersten Mal Rechtsklick → Öffnen, siehe Schritt 4) |

Der Server braucht keine Installation außer Python. Er öffnet die Steuerung automatisch im Browser und zeigt im Fenster die Adressen an:

```
[14:00:02] FootballScoring-Server laeuft. Fenster offen lassen, beenden mit STRG + C.
[14:00:02]   Overlay (OBS-Browserquelle, 1920 x 1080):  http://localhost:8080/overlay.html
[14:00:02]   Steuerung (Browser-Tab):                   http://localhost:8080/control.html
[14:00:02]   Netzwerkfreigabe aus: nur von diesem Rechner erreichbar (config.json -> server.netzwerkfreigabe).
```

Das Fenster während des ganzen Streams offen lassen. Wird es geschlossen, bleiben die Grafiken im Stream stehen, aber die Steuerung zeigt „Server getrennt“. Nach einem Neustart verbinden sich alle Seiten von selbst wieder, und der letzte Zustand ist wiederhergestellt.

### Schritt 4 – Sync-Skript starten

| System | Start |
|---|---|
| Windows | Doppelklick auf `sync\start-sync.bat` |
| macOS | Doppelklick auf `sync/start-sync.command` (öffnet das Terminal) |

Das Sync-Skript läuft unabhängig vom Server in einem eigenen Fenster. Beim ersten Start legt das Skript eine eigene Python-Umgebung in `sync/.venv` an und installiert die Pakete aus `requirements.txt` (einmalig, ca. 1 Minute, Internet nötig). Danach läuft es dauerhaft; das Fenster offen lassen.

**macOS, erster Start:** Dateien aus dem Internet blockiert macOS beim Doppelklick („kann nicht geöffnet werden, da es von einem nicht verifizierten Entwickler stammt“). Einmalig **Rechtsklick → Öffnen → Öffnen** wählen. Falls „keine Berechtigung“ erscheint (Ausführrecht ging beim Entpacken verloren), im Terminal im Projektordner:

```bash
chmod +x start-server.command sync/start-sync.command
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

### Schritt 5 – OBS einrichten

**Canvas prüfen** – Einstellungen → Video:

- Basis-Auflösung (Canvas): **1920 × 1080**
- Ausgabe-Auflösung: nach Bedarf (meist 1920 × 1080)

**Browserquelle anlegen** – in der Szene: **Quellen → + → Browser**, Name z. B. `Scoreboard`:

| Einstellung | Wert |
|---|---|
| Lokale Datei | **aus** |
| URL | `http://localhost:8080/overlay.html` (bei anderem Port entsprechend) |
| Breite | **1920** |
| Höhe | **1080** |
| Benutzerdefinierte Bildrate | aus (oder 60, passend zum Stream) |
| Benutzerdefiniertes CSS | Standardwert belassen |
| Quelle herunterfahren, wenn nicht sichtbar | kann an oder aus sein – der Zustand liegt im Server und geht nicht mehr verloren. „Aus“ vermeidet kurzes Nachladen beim Szenenwechsel. |
| Browser aktualisieren, wenn Szene aktiv wird | aus |

Die Quelle füllt den Canvas exakt; Zuschneiden ist nicht nötig. Der Hintergrund ist in OBS transparent (im normalen Browser grau, damit man etwas sieht).

> Soll das Overlay in mehreren Szenen erscheinen, dieselbe Quelle per „Vorhandene hinzufügen“ einfügen statt eine zweite Browserquelle anzulegen. Mehrere Quellen funktionieren auch, sie zeigen dann alle denselben Zustand; die Steuerung zeigt die Anzahl als „Overlay ×2“ usw.

### Schritt 6 – Steuerung öffnen

Die Steuerung ist eine normale Webseite: `http://localhost:8080/control.html`. Sie passt sich an die Bildschirmgröße an (Full-HD-Touchscreen: alles auf einen Blick; Tablet: zwei Spalten; Handy: eine Spalte, „Alles aus“ bleibt oben fixiert).

**Auf einem zweiten Monitor / Touchscreen am Streaming-Rechner:**

1. Browserfenster mit der Steuerung auf den zweiten Monitor ziehen.
2. Vollbild: **F11** (Windows) bzw. **Ctrl + Cmd + F** (macOS).
3. Touch unter **Windows**: Systemsteuerung → „Tablet PC-Einstellungen“ → **Setup/Kalibrieren**, damit Touch-Eingaben auf dem richtigen Bildschirm landen. Skalierung des Touchscreens am besten 100 %.
4. Touch unter **macOS**: macOS unterstützt Touchscreens nicht nativ. Manche Touch-Monitore funktionieren ohne Treiber als Maus, andere brauchen einen Treiber des Herstellers oder eine Lösung wie UPDD (Touch-Base). Vor dem Turnier testen; alternativ ein Tablet verwenden (siehe unten).

**Auf einem Tablet oder Handy (WLAN):**

1. In `config.json` `"netzwerkfreigabe": true` setzen und den Server neu starten.
2. Das Serverfenster zeigt dann zusätzlich eine Adresse wie `http://192.168.1.20:8080/control.html` – diese auf dem Tablet öffnen.
3. Beim ersten Start fragt Windows ggf., ob Python im Netzwerk kommunizieren darf: für **private Netzwerke** erlauben.

> Mit Netzwerkfreigabe kann **jeder im selben Netzwerk** die Grafiken steuern, der die Adresse kennt. In offenen Schul- oder Gäste-WLANs deshalb besser ausgeschaltet lassen oder ein eigenes WLAN (z. B. Hotspot) verwenden.

**Status oben rechts in der Steuerung:**

| Anzeige | Bedeutung |
|---|---|
| Server (grün) | Verbindung zum Server steht. Rot: Server läuft nicht – Bedienelemente sind gesperrt, bis er wieder da ist. |
| Overlay (grün) | Mindestens eine OBS-Browserquelle ist verbunden („Overlay ×2“ = zwei). Orange „Kein Overlay“: OBS hat `overlay.html` nicht geladen – URL der Browserquelle prüfen. Die Vorschau in der Steuerung zählt nicht mit. |
| Daten (grün) | `config.json` und `data/*.csv` werden geladen. Rot: Fehlermeldung erscheint darunter als Leiste. |

### Schritt 7 – Funktionstest vor dem Stream

1. Steuerung: **Scorebug** antippen → erscheint in der OBS-Vorschau und in der Vorschau der Steuerung, der Button wird rot mit „LIVE“.
2. **Nächstes ▶** → Teamnamen im Scorebug wechseln.
3. **Start** → Timer läuft im Scorebug und in der Steuerung.
4. In OBS die Browserquelle mit Rechtsklick → „Aktualisieren“ neu laden → Scorebug und Timer sind sofort wieder da.
5. **Alles aus** → alle Grafiken verschwinden.
6. Alle drei Statusanzeigen sind grün.

## 5. Bedienung der Steuerung

Die Steuerung besteht aus Karten, die sich je nach Bildschirmbreite anordnen. Alle Änderungen gelten sofort für alle Overlays und alle anderen offenen Steuerungen.

### Kopfleiste

| Element | Funktion |
|---|---|
| Titel | `veranstaltung.titel` aus `config.json` |
| Server / Overlay / Daten | Status, siehe [Schritt 6](#schritt-6--steuerung-öffnen) |
| Alles aus | Blendet alle Grafiken aus („Panik-Knopf“); bleibt auch beim Scrollen sichtbar |

### Vorschau

Zeigt das Overlay verkleinert so, wie es im Stream erscheint (grauer statt transparenter Hintergrund). „Vorschau aus“ spart Leistung, z. B. auf Tablets; auf schmalen Bildschirmen ist sie standardmäßig aus. Die Einstellung merkt sich der Browser.

### Aktuelles Spiel

| Element | Funktion |
|---|---|
| Spielkarte | Aktuelles Spiel mit Stand und Teamfarben, daneben „Spiel x / y · Modus G/V/H/S/F“ |
| ◀ Vorheriges / Nächstes ▶ | Wechselt das aktuelle Spiel (Reihenfolge = Zeilen in `table-games.csv`). Am Listenanfang/-ende gesperrt. |
| Modus: Regulär / Kl. Finale / Gr. Finale | Färbt Ergebnis-Kreise (Scorebug, Endstand, Elfmeter, Coming up) in Teamfarben, Silber oder Gold. |

### Einblendungen

Jeder Button schaltet eine Grafik ein bzw. aus. **Rot mit „LIVE“** = im Stream sichtbar. Die kleine Beschriftung („unten“, „Vollbild“) zeigt die Gruppe.

| Button | Grafik | Gruppe |
|---|---|---|
| Scorebug | Teams, Stand, Timer | unabhängig |
| Endstand | Ergebnis groß | unten |
| Infotext | Info-Laufzeile | unten |
| Elfmeter | Elfmeterschießen | unten |
| Coming up | Nächste drei Spiele | Vollbild |
| Gruppen | Gruppenübersicht ohne Punkte | Vollbild |
| Punktetabelle | Gruppen mit Rang und Punkten, ausgeschiedene Teams rot | Vollbild |
| Turnierbaum | Viertelfinale bis Finale, füllt sich automatisch | Vollbild |
| Torschützen | Torschützenliste, blättert (Zeit in `config.json`), blendet sich nach der letzten Seite selbst aus | Vollbild |
| Credits | Mitwirkende aus `config.json`, blättert, blendet sich danach aus | Vollbild |
| TOP 3 | Podest mit den Namen aus der Karte „Infotext“ | Vollbild |

**Gegenseitiger Ausschluss:** Grafiken derselben Gruppe liegen übereinander. Wird eine eingeblendet, blendet die Steuerung die anderen derselben Gruppe aus. Der Scorebug ist davon unabhängig.

### Spielzeit

| Element | Funktion |
|---|---|
| Anzeige | Countdown ab `spiel.spielzeitSekunden` (rechts oben angezeigt). Grün = läuft, rot = abgelaufen. |
| Start / Stopp / Reset | Reset setzt auf die Spielzeit aus `config.json` zurück. |
| − 1 min / − 10 s / + 10 s / + 1 min | Korrektur, auch während der Timer läuft (z. B. Nachspielzeit). |

### Elfmeter

| Element | Funktion |
|---|---|
| Stand (oben rechts) | Treffer je Team inklusive Bonus, z. B. „3 : 2“ |
| Schüsse pro Team − / + | Anzahl der Schüsse je Team, **3 bis 7**. Wirkt sofort im Overlay: Die Kreise ordnen sich ohne Lücken mittig an, die Einblend-Animation passt sich an. Beim Verringern werden die wegfallenden Schüsse auf „offen“ gesetzt. |
| A1 … B7 | Ein Button je Schuss. Jeder Tipp schaltet weiter: **offen** (grau) → **Treffer** (grün, im Overlay Teamfarbe bzw. Silber/Gold) → **Fehlschuss** (rot) → offen. Bei 6 oder 7 Schuss steht auf den Buttons die Kurzform „Tor“ / „Fehl“. |
| Bonus +x : +y | Blendet die Bonus-Kreise (Sudden Death nach den regulären Schüssen) im Overlay ein/aus; rot, wenn sichtbar. |
| A − / A + / B − / B + | Zähler der Bonus-Treffer |
| Elfmeter zurücksetzen | Alle Schüsse auf „offen“, Bonus auf +0, Schussanzahl auf `spiel.elfmeterSchuesse` aus `config.json`. **Vor jedem neuen Elfmeterschießen drücken.** |

**Animation im Overlay:** Die Kreise gleiten von innen nach außen gestaffelt ein (Schuss *i* nach (*i* − 1) × 0,1 s), die Teamnamen gemeinsam mit dem letzten Schuss, der Bonus direkt danach. Bei 5 Schuss entspricht das exakt der bisherigen Animation.

### Infotext und TOP 3

| Element | Funktion |
|---|---|
| Aktueller Text | Text der Info-Einblendung |
| Manueller Infotext | Überschreibt `infotext` aus `config.json`, solange das Feld nicht leer ist. „Leeren“ kehrt zum Text aus `config.json` zurück. |
| TOP 3 Podest | Platz 1 (Gold, Mitte), Platz 2 (Silber, links), Platz 3 (Bronze, rechts). Erscheint nach kurzer Tipp-Pause im Overlay. |

### Gruppen

Vorschau der Gruppentabellen in der Steuerung (◀ ▶ blättert); ausgeschiedene Teams sind durchgestrichen. Ändert nichts am Overlay.

### Typischer Ablauf eines Spiels

1. Vor Anpfiff: **Coming up** zeigen, danach ausblenden.
2. **Nächstes ▶** bis das richtige Spiel aktiv ist, **Scorebug** einblenden, **Reset**, **Start** beim Anpfiff.
3. Tore werden im Backend eingetragen und erscheinen automatisch (≤ 3 s Verzögerung).
4. Abpfiff: **Stopp**, **Endstand** einblenden.
5. Bei Gleichstand in der K.-o.-Phase: **Elfmeter zurücksetzen**, ggf. die Schussanzahl anpassen, **Elfmeter** einblenden, Schüsse antippen.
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
| Farben der Organisationen | `css/base.css` (gilt für Overlay und Steuerung) |
| Welche Grafiken sich ausschließen, Beschriftung der Buttons | `js/core.js`, Objekt `GRAPHICS`, Felder `slot` (`null` = unabhängig) und `label` |
| Aussehen der Steuerung | `css/control.css` |

## 8. Fehlersuche

| Symptom | Ursache / Lösung |
|---|---|
| Steuerung zeigt „Server getrennt“ | Server läuft nicht: `start-server.bat` bzw. `start-server.command` starten. Die Seite verbindet sich danach von selbst neu. |
| Serverfenster meldet „Port 8080 ist belegt“ | Läuft der Server schon in einem anderen Fenster? Sonst belegt ein anderes Programm den Port: in `config.json` `server.port` ändern (z. B. 8090) und die URL in OBS anpassen. |
| Steuerung zeigt „Kein Overlay“ | OBS hat das Overlay nicht geladen: URL der Browserquelle prüfen (`http://localhost:8080/overlay.html`, „Lokale Datei“ aus), Quelle per Rechtsklick → Aktualisieren neu laden. |
| Tablet erreicht die Steuerung nicht | `server.netzwerkfreigabe` auf `true`, Server neu starten, Adresse aus dem Serverfenster verwenden; Windows-Firewall-Abfrage für private Netzwerke erlauben; Tablet im selben WLAN? Manche Gäste-WLANs blockieren Verbindungen zwischen Geräten. |
| Statusleiste rot „config.json: Syntaxfehler in Zeile …“ | Tippfehler in `config.json` (fehlendes Komma, Komma zu viel, fehlendes Anführungszeichen). In der genannten Zeile oder der Zeile davor korrigieren. Bis dahin gelten die letzten gültigen Werte. |
| Statusleiste rot „Ladefehler … HTTP 404“ | Datei in `data/` fehlt: Sync-Skript läuft nicht oder hat noch nichts geschrieben. `sync/start-sync.bat` (Windows) bzw. `sync/start-sync.command` (macOS) starten, Ausgabe prüfen. |
| Sync meldet „Datei nicht gefunden: …“ | Der angezeigte, bereits aufgelöste Pfad existiert nicht. Tippfehler, falscher Laufwerksbuchstabe, USB-Stick bzw. Netzlaufwerk nicht verbunden? |
| Sync meldet „… ist ein Windows-Pfad und funktioniert auf diesem System nicht“ | Die `config.json` stammt von einem Windows-Rechner. Pfad im macOS-Format eintragen oder – besser für beide Systeme – einen relativen Pfad zum Projektordner verwenden. |
| Sync meldet „Zertifikatsfehler“ (macOS) | Python von python.org: im Finder unter Programme → Python 3.x einmalig `Install Certificates.command` doppelklicken. |
| `.command`-Datei lässt sich nicht öffnen (macOS) | Rechtsklick → Öffnen; bei „keine Berechtigung“ `chmod +x` und `xattr -dr com.apple.quarantine .` (siehe Schritt 4). |
| Seite per Doppelklick als Datei geöffnet (`file://…`) zeigt nichts an | Die Seiten funktionieren nur über den Server: `http://localhost:8080/control.html` bzw. `/overlay.html`. |
| Daten werden nicht aktualisiert | Sync-Skript pausiert (Hotkey)? Konsole des Skripts zeigt `FEHLER`? Google Sheet noch freigegeben? URLs in `config.json` korrekt? |
| Grauer statt transparenter Hintergrund in OBS | Benutzerdefiniertes CSS der Browserquelle wurde gelöscht. Standardwert wiederherstellen; alternativ `overlay.html?transparent` als URL verwenden. |
| Touch reagiert nicht / trifft falsch | Windows: Touch-Kalibrierung (Schritt 6), Skalierung 100 %. macOS: Touch-Treiber nötig (Schritt 6). |
| Grafiken nach Szenenwechsel kurz weg | „Quelle herunterfahren, wenn nicht sichtbar“ ausschalten; der Zustand bleibt aber in jedem Fall erhalten. |
| Team erscheint in neutraler Farbe | Teamname in `table-games.csv` / Google Sheet weicht von `table-teams.csv` ab (Groß-/Kleinschreibung, Leerzeichen). |
| Sync meldet „Spalte(n) fehlen im Google Sheet“ | Spaltennamen im Sheet unter `datenquellen.torschuetzen.spalten` eintragen; die Meldung listet die vorhandenen Spalten auf. |
| JavaScript-Fehler ansehen | OBS mit `--remote-debugging-port=9222` starten, in Chrome `http://localhost:9222` öffnen. |

## 9. Tests

**Ohne OBS ansehen:** Server starten und im Browser `http://localhost:8080/overlay.html` (Overlay) und `http://localhost:8080/control.html` (Steuerung) in zwei Tabs öffnen. Die Startseite `http://localhost:8080/` verlinkt beide.

**Pfadauflösung** (simuliert Windows und macOS, nur Standardbibliothek + pandas):

```bash
python3 -m unittest discover tests        # Windows: py -3 -m unittest discover tests
```

**Browser-Funktionstest** von Overlay und Steuerung (startet einen eigenen Server mit einer Kopie des Projekts; ändert nichts an `data/` oder `config.json`). Prüft u. a. Einblendungen und Ausschluss, Synchronität zweier Steuerungen, Timer, Elfmeter (jede Schussanzahl von 3 bis 7 mit Layout und Animation), Turnierbaum, Neuladen des Overlays, Serverneustart, Datenfehler und das Layout auf Touchscreen, Tablet und Handy:

```bash
python3 -m pip install playwright pandas
python3 -m playwright install chromium
python3 tests/browser_test.py                  # Windows: py -3 tests\browser_test.py
python3 tests/browser_test.py --shots bilder   # zusätzlich Screenshots
```

---

Änderungshistorie: siehe [CHANGELOG.md](CHANGELOG.md). Lizenz: siehe [LICENSE](LICENSE).
Für Links zu externen Seiten wird keine Verantwortung übernommen.
