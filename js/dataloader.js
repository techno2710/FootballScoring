// DATALOADER
// Laedt Stammdaten (Spieler, Teams, Credits) und dynamische Daten (Spiele, Timer, Infotext)
// zyklisch nach. Gerendert wird ausschliesslich, wenn sich der Dateiinhalt tatsaechlich
// geaendert hat. Dadurch entfaellt der fruehere "Execute Turnierbaum"-Lock.

const PATHS = {
    players: "controls/PlayerScores/output/generated/table-players.csv",
    teams: "controls/PlayerScores/output/tables/table-teams.csv",
    games: "controls/PlayerScores/output/tables/table-games.csv",
    credits: "controls/table-credits.csv",
    startTime: "controls/startTime.txt",
    infoText: "controls/infographics.txt"
};

const STATIC_RELOAD_INTERVAL = 5000;
const DYNAMIC_RELOAD_INTERVAL = 1000;

// Zuletzt geladener Rohtext je Quelle, fuer die Aenderungserkennung.
const lastRaw = {};
let staticBusy = false;
let dynamicBusy = false;

// Laedt eine Datei und meldet, ob sich der Inhalt seit dem letzten Laden geaendert hat.
async function loadIfChanged(key) {
    const text = await fetchText(PATHS[key]);
    if (lastRaw[key] === text) {
        return { changed: false, text: text };
    }
    lastRaw[key] = text;
    return { changed: true, text: text };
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
        const credits = await loadIfChanged("credits");

        if (players.changed) {
            AppState.players = parseCSV(players.text);
            changed = true;
        }
        if (teams.changed) {
            AppState.teams = parseCSV(teams.text);
            changed = true;
        }
        if (credits.changed) {
            AppState.credits = parseCSV(credits.text);
            initCREListe();
        }

        AppState.lastStaticOk = Date.now();
        AppState.lastError = "";
    } catch (err) {
        AppState.lastError = String(err.message || err);
        console.error("Fehler beim Laden der Stammdaten:", err);
    } finally {
        staticBusy = false;
    }

    if (changed) {
        buildGames();
        renderAll();
    }
}

async function loadDynamicData() {
    if (dynamicBusy) {
        return;
    }
    dynamicBusy = true;
    let changed = false;

    try {
        const games = await loadIfChanged("games");
        const timer = await loadIfChanged("startTime");
        const info = await loadIfChanged("infoText");

        if (games.changed) {
            AppState.rawGames = parseCSV(games.text);
            changed = true;
        }
        if (timer.changed) {
            applyStartTime(parseInt(timer.text, 10) || 0);
        }
        if (info.changed) {
            AppState.fileInfoText = info.text.trim();
            renderInfoText();
        }

        AppState.lastDynamicOk = Date.now();
        AppState.lastError = "";
    } catch (err) {
        AppState.lastError = String(err.message || err);
        console.error("Fehler beim Laden der dynamischen Daten:", err);
    } finally {
        dynamicBusy = false;
    }

    if (changed) {
        buildGames();
        renderAll();
    }
}

// Verknuepft Spiele mit den Teamdaten. Spiele mit unbekannten Teams (z. B. Platzhalter wie
// "Sieger Gruppe A") werden nicht mehr verworfen, sondern mit neutraler Farbe angezeigt.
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

    if (AppState.gameIndex > AppState.games.length - 1) {
        AppState.gameIndex = Math.max(0, AppState.games.length - 1);
    }
}

// Zentrales Rendering aller datenabhaengigen Grafiken.
function renderAll() {
    renderMatch();
    renderComingUp();
    renderTree();
    initGroupTable();
    initTorListe();
    renderPanel();
}

function changeGame(forward) {
    if (forward === true && AppState.gameIndex < AppState.games.length - 1) {
        AppState.gameIndex++;
    }
    if (forward === false && AppState.gameIndex > 0) {
        AppState.gameIndex--;
    }
    renderMatch();
    renderComingUp();
    renderPanel();
}

document.addEventListener("DOMContentLoaded", function () {
    onClick("next-game", function () {
        changeGame(true);
    });
    onClick("prev-game", function () {
        changeGame(false);
    });

    loadStaticData().then(function () {
        return loadDynamicData();
    });
    setInterval(loadStaticData, STATIC_RELOAD_INTERVAL);
    setInterval(loadDynamicData, DYNAMIC_RELOAD_INTERVAL);
});
