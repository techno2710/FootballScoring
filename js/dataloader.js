// DATALOADER
// Liest zyklisch:
//   config.json          (zentrale Konfiguration, jede Sekunde)
//   data/table-games.csv (Spiele, jede Sekunde)
//   data/table-teams.csv, data/table-players.csv (alle 5 s)
// Die CSV-Dateien in data/ werden vom Sync-Skript (sync/load_data.py) geschrieben.
// Gerendert wird nur, wenn sich der Dateiinhalt tatsaechlich geaendert hat.

const PATHS = {
    config: "config.json",
    players: "data/table-players.csv",
    teams: "data/table-teams.csv",
    games: "data/table-games.csv"
};

const STATIC_RELOAD_INTERVAL = 5000;
const DYNAMIC_RELOAD_INTERVAL = 1000;

// Zuletzt geladener Rohtext je Quelle, fuer die Aenderungserkennung.
const lastRaw = {};
let staticBusy = false;
let dynamicBusy = false;

// Fehler je Ladeschleife getrennt halten: sonst loescht ein erfolgreicher Stammdaten-Durchlauf
// (alle 5 s) die Fehlermeldung der Spiele-Schleife, und die Statusanzeige flackert grün,
// obwohl z. B. table-games.csv fehlt.
const loadErrors = { static: "", dynamic: "" };

function setLoadError(source, message) {
    loadErrors[source] = message;
    AppState.lastError = loadErrors.dynamic || loadErrors.static;
}

// Laedt eine Datei und meldet, ob sich der Inhalt seit dem letzten Laden geaendert hat.
async function loadIfChanged(key) {
    const text = await fetchText(PATHS[key]);
    if (lastRaw[key] === text) {
        return { changed: false, text: text };
    }
    lastRaw[key] = text;
    return { changed: true, text: text };
}

// Liest einen Wert ueber einen Punkt-Pfad ("spiel.spielzeitSekunden") aus einem Objekt.
function readPath(source, path, fallback) {
    let current = source;
    const parts = path.split(".");
    for (let i = 0; i < parts.length; i++) {
        if (current === null || typeof current !== "object" || !(parts[i] in current)) {
            return fallback;
        }
        current = current[parts[i]];
    }
    return current;
}

function readNumber(source, path, fallback) {
    const value = Number(readPath(source, path, fallback));
    if (!Number.isFinite(value) || value < 0) {
        return fallback;
    }
    return value;
}

// Repariert einfache Backslashes aus Windows-Pfaden (C:\Users\...), die in JSON eigentlich
// verdoppelt werden muessten. Gueltige Escapes bleiben unveraendert. Entspricht
// lenient_json_loads() in sync/sources.py, damit Webseite und Sync-Skript gleich reagieren.
function lenientJsonParse(text) {
    let source = text;
    if (source.charCodeAt(0) === 0xFEFF) {
        source = source.slice(1);
    }
    const repaired = source.replace(/\\(u[0-9a-fA-F]{4}|["\\/bfnrt]|[\s\S])/g, function (match, sequence) {
        if (/^(u[0-9a-fA-F]{4}|["\\/bfnrt])$/.test(sequence)) {
            return "\\" + sequence;
        }
        return "\\\\" + sequence;
    });
    return JSON.parse(repaired);
}

// Wandelt die Fehlermeldung von JSON.parse in eine Zeilenangabe um, soweit moeglich.
function describeJsonError(text, err) {
    const match = /position (\d+)/i.exec(String(err.message));
    if (!match) {
        return String(err.message);
    }
    const position = Number(match[1]);
    const line = text.slice(0, position).split("\n").length;
    return "Syntaxfehler in Zeile " + line;
}

function applyConfig(config) {
    const title = String(readPath(config, "veranstaltung.titel", ""));
    AppState.eventTitle = title;
    setText(byId("credits-title"), title);
    if (title !== "") {
        document.title = title + " - Scoreboard";
    }

    AppState.settings.matchSeconds = Math.round(readNumber(config, "spiel.spielzeitSekunden", 0));
    const shots = Math.round(readNumber(config, "spiel.elfmeterSchuesse", PENALTY_DEFAULT_SHOTS));
    AppState.settings.penaltyDefault = Math.min(PENALTY_MAX_SHOTS, Math.max(PENALTY_MIN_SHOTS, shots));
    AppState.configInfoText = String(readPath(config, "infotext", "")).trim();

    AppState.settings.torDelayMs = readNumber(config, "anzeige.torlisteBlaetternSekunden", 10) * 1000;
    AppState.settings.creditsDelayMs = readNumber(config, "anzeige.creditsBlaetternSekunden", 10) * 1000;

    const credits = readPath(config, "credits", []);
    const newCredits = Array.isArray(credits) ? credits.filter(function (c) {
        return c && typeof c === "object" && String(c.name || "").trim() !== "";
    }).map(function (c) {
        return {
            name: String(c.name).trim(),
            gruppe: String(c.gruppe || "").trim(),
            organisation: String(c.organisation || "").trim()
        };
    }) : [];

    const creditsChanged = (JSON.stringify(newCredits) !== JSON.stringify(AppState.credits));
    AppState.credits = newCredits;

    Page.onConfigChanged(creditsChanged);
}

async function loadConfig() {
    const config = await loadIfChanged("config");
    if (!config.changed) {
        return;
    }
    let parsed = null;
    try {
        parsed = lenientJsonParse(config.text);
    } catch (err) {
        // Letzte gueltige Konfiguration bleibt aktiv, bis die Datei repariert ist.
        AppState.configError = "config.json: " + describeJsonError(config.text, err);
        console.error(AppState.configError);
        return;
    }
    AppState.configError = "";
    applyConfig(parsed);
}

async function loadStaticData() {
    if (staticBusy) {
        return;
    }
    staticBusy = true;
    let changed = false;

    try {
        const players = await loadIfChanged("players");
        const teams = await loadIfChanged("teams");

        if (players.changed) {
            AppState.players = parseCSV(players.text);
            changed = true;
        }
        if (teams.changed) {
            AppState.teams = parseCSV(teams.text);
            changed = true;
        }

        AppState.lastStaticOk = Date.now();
        setLoadError("static", "");
    } catch (err) {
        setLoadError("static", String(err.message || err));
        console.error("Fehler beim Laden der Stammdaten:", err);
    } finally {
        staticBusy = false;
    }

    if (changed) {
        buildGames();
        buildGroupedTeams();
        Page.onDataChanged();
    }
}

async function loadDynamicData() {
    if (dynamicBusy) {
        return;
    }
    dynamicBusy = true;
    let changed = false;

    try {
        await loadConfig();
        const games = await loadIfChanged("games");

        if (games.changed) {
            AppState.rawGames = parseCSV(games.text);
            changed = true;
        }

        AppState.lastDynamicOk = Date.now();
        setLoadError("dynamic", "");
    } catch (err) {
        setLoadError("dynamic", String(err.message || err));
        console.error("Fehler beim Laden der dynamischen Daten:", err);
    } finally {
        dynamicBusy = false;
    }

    if (changed) {
        buildGames();
        buildGroupedTeams();
        Page.onDataChanged();
    }
}

// Verknuepft Spiele mit den Teamdaten. Spiele mit unbekannten Teams (z. B. Platzhalter wie
// "Sieger Gruppe A") werden nicht verworfen, sondern mit neutraler Farbe angezeigt.
function buildGames() {
    const teamLookup = new Map();
    AppState.teams.forEach(function (t) {
        teamLookup.set(t.teamname, t);
    });

    AppState.games = AppState.rawGames
        .filter(function (row) {
            return (row.teamnameA || "") !== "" && (row.teamnameB || "") !== "";
        })
        .map(function (row) {
            const teamA = teamLookup.get(row.teamnameA);
            const teamB = teamLookup.get(row.teamnameB);
            return {
                teamA: row.teamnameA,
                teamB: row.teamnameB,
                pointsA: Number(row.punkteA) || 0,
                pointsB: Number(row.punkteB) || 0,
                organisationA: teamA ? teamA.organisation : null,
                organisationB: teamB ? teamB.organisation : null,
                mode: (row.modus || "").toUpperCase()
            };
        });
}

// Startet das zyklische Laden; wird von overlay.js bzw. control.js aufgerufen.
function startDataLoading() {
    loadStaticData().then(function () {
        return loadDynamicData();
    });
    setInterval(loadStaticData, STATIC_RELOAD_INTERVAL);
    setInterval(loadDynamicData, DYNAMIC_RELOAD_INTERVAL);
}
