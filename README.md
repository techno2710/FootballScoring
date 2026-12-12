# FootballScoring – Scoreboard-Overlay für Fußball-Livestreams (OBS)

Browserbasiertes Grafik-Overlay mit integriertem Touch-Steuerpanel für Turnier-Livestreams in OBS Studio.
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
5. [Bedienung des Steuerpanels](#5-bedienung-des-steuerpanels)
6. [Datenformate](#6-datenformate)
7. [Anpassungen](#7-anpassungen)
8. [Fehlersuche](#8-fehlersuche)
9. [Test ohne OBS](#9-test-ohne-obs)

---

## 1. Architektur und Datenfluss

```mermaid
flowchart LR
    GS["Google Sheet<br/>(Torschützen)"] -->|CSV-Export| PY
    BE["Turnier-Backend<br/>(Teams, Spiele)"] -->|CSV-Export| PY
    PY["load_scorers.py<br/>alle 2 s"] -->|schreibt atomar| CSV["controls/PlayerScores/output/*.csv"]
    TXT["controls/startTime.txt<br/>controls/infographics.txt<br/>controls/table-credits.csv"] --> WEB
    CSV -->|fetch, alle 1 s / 5 s| WEB["index.html<br/>(OBS-Browserquelle 3840x1080)"]
    WEB -->|linke Hälfte, zugeschnitten| STREAM["Stream-Canvas 1920x1080"]
    WEB -->|rechte Hälfte| TOUCH["Touchscreen<br/>(OBS 'Interagieren')"]
```

- Das Python-Skript lädt die Online-Daten und legt sie als lokale CSV-Dateien ab.
- Die Webseite liest die lokalen Dateien zyklisch (Spiele/Timer/Infotext jede Sekunde, Teams/Spieler/Credits alle 5 s) und rendert **nur bei geänderten Daten** neu.
- Bedienaktionen (Einblendungen, Spielwechsel, Elfmeter …) passieren ausschließlich im Browser und werden nicht zurückgeschrieben.

## 2. Voraussetzungen

| Komponente | Hinweis |
|---|---|
| OBS Studio ≥ 28 | Browserquelle ist ab Werk enthalten |
| Python ≥ 3.9 (Windows: [python.org](https://www.python.org/downloads/), „Add to PATH“ aktivieren) | Für das Sync-Skript; Pakete: `pandas`, optional `keyboard` |
| Zweiter Monitor mit Touch, 1920 × 1080 | Für das Steuerpanel |
| Internetverbindung | Nur für das Sync-Skript (Google Sheet + Backend) |
| Zugang zum Turnier-Backend | CSV-Exporte der Tabellen `teams` und `games` (vom Veranstalter) |

## 3. Ordnerstruktur

```
index.html                     Overlay + Steuerpanel
start-webserver.bat            Lokaler Webserver für Tests im normalen Browser
css/                           Styles (view.css = Seitenaufteilung + Panel)
js/
  core.js                      Gemeinsamer Zustand (AppState), Farb-/Klassen-Hilfen
  csvJSQL.js                   CSV-Parser (RFC 4180), fetch ohne Cache
  dataloader.js                Zyklisches Laden mit Änderungserkennung
  match.js                     Scorebug, Endstand, Coming up, Modus
  graphics.js                  Ein-/Ausblenden aller Grafiken, Slot-Logik
  elfmeter.js, timer.js, turnierbaum.js, grouptable.js,
  torschuetzenliste.js, credits.js, top3.js, panel.js
controls/
  startTime.txt                Startwert des Timers in Sekunden (z. B. 480 = 8 min)
  infographics.txt             Text der Info-Einblendung
  table-credits.csv            Credits (name, gruppe, organisation)
  PlayerScores/
    config.json                Datenquellen des Sync-Skripts
    load_scorers.py            Sync-Skript
    requirements.txt           Python-Abhängigkeiten
    start-script.bat           Startet das Sync-Skript (Windows)
    output/                    Von load_scorers.py erzeugte CSVs (werden von index.html gelesen)
images/, fonts/                Grafiken und Schriften
```

## 4. Einrichtung Schritt für Schritt

### Schritt 1 – Repository herunterladen

```bash
git clone https://github.com/techno2710/FootballScoring.git
```

oder auf GitHub „Code → Download ZIP“ und entpacken. Der Pfad sollte **keine Sonderzeichen** enthalten (z. B. `C:\Stream\FootballScoring`).

### Schritt 2 – Datenquellen konfigurieren

`controls/PlayerScores/config.json` öffnen:

```json
{
  "inputFile": "https://docs.google.com/spreadsheets/d/<SHEET-ID>/export?format=csv&gid=0",
  "interval": 2,
  "outputFolder": "output",
  "externalTables": [
    { "name": "teams", "url": "https://<backend>/table-teams.csv", "path": "tables/table-teams.csv" },
    { "name": "games", "url": "https://<backend>/table-games.csv", "path": "tables/table-games.csv" }
  ]
}
```

| Feld | Bedeutung |
|---|---|
| `inputFile` | CSV-Export-Link des Google Sheets mit den Torschützen. Das Sheet muss per Link lesbar sein („Jeder mit dem Link: Betrachter“). `gid` = ID des Tabellenblatts (steht in der Sheet-URL hinter `#gid=`). |
| `interval` | Abfrageintervall in Sekunden |
| `outputFolder` | Zielordner, relativ zum Skriptordner. **Nicht ändern**, `index.html` erwartet `output/`. |
| `externalTables` | Öffentliche CSV-Exporte des Backends. `path` **nicht ändern**. |

### Schritt 3 – Sync-Skript starten

Windows: Doppelklick auf `controls/PlayerScores/start-script.bat`.
Das Skript installiert beim ersten Start die Pakete aus `requirements.txt` und läuft dann dauerhaft.

Manuell (alle Betriebssysteme):

```bash
cd controls/PlayerScores
python -m pip install -r requirements.txt
python load_scorers.py
```

Erwartete Ausgabe:

```
[14:02:10] Hotkey: STRG + ALT + UMSCHALT + 5 -> Pause / Fortsetzen
[14:02:10] Sync gestartet, Intervall 2.0 s, Ausgabe: C:\Stream\FootballScoring\controls\PlayerScores\output
[14:02:11] OK  generated/table-players.csv
[14:02:11] OK  tables/table-teams.csv
[14:02:11] OK  tables/table-games.csv
```

`FEHLER …`-Zeilen betreffen nur die jeweilige Quelle, die anderen werden weiter aktualisiert.
Mit **STRG + ALT + UMSCHALT + 5** lässt sich der Sync pausieren (z. B. um eine Datei manuell zu korrigieren).

> Ohne Internet bzw. ohne Backend kann man die CSVs in `output/` auch von Hand pflegen – das Overlay merkt Änderungen innerhalb von 1–5 s.

### Schritt 4 – Monitore anordnen (Windows)

Einstellungen → System → Bildschirm:

1. Hauptmonitor und Touchscreen auf **1920 × 1080** und **Skalierung 100 %** stellen.
2. Den Touchscreen **rechts neben** dem Hauptmonitor anordnen, Oberkanten bündig.
3. Systemsteuerung → „Tablet PC-Einstellungen“ → **Setup/Kalibrieren** und den Touch dem richtigen Bildschirm zuordnen (sonst landen Touch-Eingaben auf dem Hauptmonitor).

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
| Timer | Countdown ab dem Wert in `startTime.txt`. Grün = läuft, rot = abgelaufen. |
| Start / Stopp / Reset | Reset setzt auf den Startwert aus der Datei zurück. |
| − 1 min / + 1 min | Korrektur der laufenden Zeit (z. B. Nachspielzeit). |
| Infotext | Zeigt den Text der Info-Einblendung (aus `infographics.txt`). |
| Manueller Infotext | Überschreibt den Dateitext sofort, solange das Feld nicht leer ist. „Leeren“ kehrt zum Dateitext zurück. |
| Statusleiste | Datenstatus mit Anzahl geladener Spiele/Teams/Torschützen bzw. Fehlermeldung. |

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
| Torschützen | Torschützenliste, blättert alle 10 s, blendet sich nach der letzten Seite aus | Vollbild |
| Credits | Mitwirkende, blättert alle 10 s, blendet sich danach aus | Vollbild |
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

Alle CSV-Dateien: UTF-8, Komma als Trennzeichen, erste Zeile = Spaltennamen. Felder mit Komma müssen in Anführungszeichen stehen (`"Huber, Max"`) – `pandas` macht das automatisch.

### `output/tables/table-teams.csv`

| Spalte | Inhalt |
|---|---|
| `teamname` | Eindeutiger Teamname (Schlüssel für alle Verknüpfungen) |
| `gruppe` | `A` – `F` |
| `punkte` | Gruppenpunkte (Zahl) |
| `organisation` | `HTL` (blau), `HAK` (orange), alles andere = gemischt (blau/orange) |
| `qualified` | `NQ` = ausgeschieden (rot in der Punktetabelle), `Q` oder leer = normal |

### `output/tables/table-games.csv`

| Spalte | Inhalt |
|---|---|
| `teamnameA`, `teamnameB` | Teamnamen (sollten in `table-teams.csv` existieren, sonst neutrale Farbe) |
| `punkteA`, `punkteB` | Aktueller Spielstand |
| `modus` | `G` Gruppenspiel, `V` Viertelfinale, `H` Halbfinale, `S` Spiel um Platz 3, `F` Finale |

Der Turnierbaum nimmt die ersten vier `V`-Spiele (in Dateireihenfolge) als Viertelfinale 1–4, die ersten zwei `H`-Spiele als Halbfinale 1–2, das erste `S`- und das erste `F`-Spiel. Jeder Slot erscheint mit Name und Farbe, sobald das Spiel in der Datei steht; noch unbekannte Slots zeigen `???`.

### `output/generated/table-players.csv`

`Spielername,Mannschaftsname,Toranzahl` – wird aus dem Google Sheet erzeugt (dieselben Spaltennamen müssen im Sheet stehen).

### `controls/table-credits.csv`

`name,gruppe,organisation` – wird nach `gruppe` sortiert, 14 Einträge pro Seite.

### `controls/startTime.txt` / `controls/infographics.txt`

Eine Zahl (Sekunden) bzw. ein Text. Änderungen werden innerhalb von 1 s übernommen; der Timer übernimmt einen neuen Startwert nur, solange er nicht läuft.

## 7. Anpassungen

| Was | Wo |
|---|---|
| Titel der Credits („SZ-Ybbs Fußballturnier 2025“) | `index.html`, Abschnitt `<!--Credits-->` |
| Ladeintervalle | `js/dataloader.js`: `STATIC_RELOAD_INTERVAL`, `DYNAMIC_RELOAD_INTERVAL` |
| Blätterzeit Torliste / Credits | `TOR_AUTO_DELAY` in `js/torschuetzenliste.js`, `CRE_AUTO_DELAY` in `js/credits.js` |
| Farben | `css/style.css`, Abschnitt `COLOR SECTION` |
| Welche Grafiken sich ausschließen | `js/graphics.js`, Feld `slot` (`null` = unabhängig) |

## 8. Fehlersuche

| Symptom | Ursache / Lösung |
|---|---|
| Statusleiste rot „Ladefehler … HTTP 404“ | Sync-Skript läuft nicht oder hat noch nichts geschrieben. `start-script.bat` starten, Ausgabe prüfen. |
| Statusleiste rot, Seite im normalen Browser per Doppelklick geöffnet | Browser blockieren `fetch` auf `file://`. Siehe [Test ohne OBS](#9-test-ohne-obs). |
| Daten werden nicht aktualisiert | Sync-Skript pausiert (Hotkey)? Konsole des Skripts zeigt `FEHLER`? Google Sheet noch freigegeben? |
| Grauer statt transparenter Hintergrund in OBS | Benutzerdefiniertes CSS der Browserquelle wurde gelöscht. Standardwert wiederherstellen (siehe Schritt 6). |
| Panel im Stream sichtbar | Zuschneiden rechts 1920 px fehlt (Schritt 7). |
| Touch reagiert nicht / trifft falsch | Touch-Kalibrierung in Windows (Schritt 4), Skalierung 100 %, Interagieren-Fenster fokussieren. |
| Zustand nach Szenenwechsel weg | „Quelle herunterfahren, wenn nicht sichtbar“ bzw. „Browser aktualisieren, wenn Szene aktiv wird“ deaktivieren. |
| Team erscheint in neutraler Farbe | Teamname in `table-games.csv` / Google Sheet weicht von `table-teams.csv` ab (Groß-/Kleinschreibung, Leerzeichen). |
| JavaScript-Fehler ansehen | OBS mit `--remote-debugging-port=9222` starten, in Chrome `http://localhost:9222` öffnen. |

## 9. Test ohne OBS

Browser verbieten `fetch()` auf lokale Dateien. Zum Testen im normalen Browser:

1. `start-webserver.bat` im Projektordner starten (oder `python -m http.server 8080`).
2. `http://localhost:8080/index.html` öffnen, Browserfenster auf 3840 × 1080 bzw. mit Zoom 50 % betrachten.

Außerhalb von OBS bekommt die Overlay-Hälfte zur besseren Lesbarkeit einen grauen Hintergrund; in OBS bleibt sie transparent.

---

Änderungshistorie: siehe [CHANGELOG.md](CHANGELOG.md). Lizenz: siehe [LICENSE](LICENSE).
