# Changelog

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
