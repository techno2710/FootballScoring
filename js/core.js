// CORE
// Gemeinsame Grundlage fuer overlay.html und control.html: Datenzustand, Grafikliste,
// Hilfsfunktionen. Diese Datei muss als erstes Skript geladen werden.
//
// AppState  = Daten aus config.json und data/*.csv (jede Seite laedt sie selbst)
// Control   = Steuerzustand vom Server (Einblendungen, Spiel, Modus, Timer, ...), siehe state-client.js
// Page      = Hooks, die overlay.js bzw. control.js setzen

const AppState = {
    players: [],
    teams: [],
    credits: [],
    rawGames: [],
    games: [],
    gameIndex: 0,
    mode: 0,
    eventTitle: "",
    configInfoText: "",
    manualInfoText: "",
    configError: "",
    groupedTeams: {},
    settings: {
        matchSeconds: 0,
        penaltyDefault: 5,
        torDelayMs: 10000,
        creditsDelayMs: 10000
    },
    lastStaticOk: 0,
    lastDynamicOk: 0,
    lastError: ""
};

// Hooks der jeweiligen Seite; dataloader.js und state-client.js rufen sie auf.
const Page = {
    onConfigChanged: function () {
        return;
    },
    onDataChanged: function () {
        return;
    },
    onStateChanged: function () {
        return;
    },
    onConnectionChanged: function () {
        return;
    }
};

// Alle Einblendungen. "slot" fasst Grafiken zusammen, die sich raeumlich ueberlagern:
// beim Einblenden einer Grafik blendet die Steuerung die anderen desselben Slots aus.
const GRAPHICS = {
    scorebug:     { label: "Scorebug",      selector: "#animScorebug",               activeClass: "active",               slot: null,    stagger: ".anim-item-scorebug" },
    endstand:     { label: "Endstand",      selector: "#animEndstand",               activeClass: "active",               slot: "lower", stagger: ".anim-item-endstand" },
    info:         { label: "Infotext",      selector: "#animInfographic",            activeClass: "active",               slot: "lower", stagger: ".anim-item-infographic" },
    elfmeter:     { label: "Elfmeter",      selector: "#animElfmeter",               activeClass: "active",               slot: "lower", stagger: null },
    coming:       { label: "Coming up",     selector: ".anim-wrapper-coming",        activeClass: "active-coming",        slot: "full",  stagger: null },
    groups:       { label: "Gruppen",       selector: ".anim-wrapper-groups",        activeClass: "active-groups",        slot: "full",  stagger: null },
    groupsPoints: { label: "Punktetabelle", selector: ".anim-wrapper-groups-points", activeClass: "active-groups-points", slot: "full",  stagger: null },
    tree:         { label: "Turnierbaum",   selector: ".anim-wrapper-turnierbaum",   activeClass: "active-turnierbaum",   slot: "full",  stagger: null },
    tor:          { label: "Torschützen",   selector: ".anim-wrapper-tor",           activeClass: "active-tor",           slot: "full",  stagger: null },
    credits:      { label: "Credits",       selector: ".anim-wrapper-credits",       activeClass: "active-credits",       slot: "full",  stagger: null },
    top3:         { label: "TOP 3",         selector: ".anim-wrapper-top3",          activeClass: "active-top3",          slot: "full",  stagger: null }
};

const MODE_NAMES = ["Regulär", "Kleines Finale", "Großes Finale"];

// Elfmeter: einstellbare Schussanzahl je Team (muss zu server/server.py passen).
const PENALTY_MIN_SHOTS = 3;
const PENALTY_MAX_SHOTS = 7;
const PENALTY_DEFAULT_SHOTS = 5;

// Aktuell eingestellte Schussanzahl aus dem Serverzustand.
function penaltyCount() {
    if (typeof Control === "undefined" || !Control.state) {
        return PENALTY_DEFAULT_SHOTS;
    }
    const count = Number(Control.state.penalties.count);
    if (!Number.isFinite(count)) {
        return PENALTY_DEFAULT_SHOTS;
    }
    return Math.min(PENALTY_MAX_SHOTS, Math.max(PENALTY_MIN_SHOTS, Math.round(count)));
}
const GROUP_LETTERS = ["A", "B", "C", "D", "E", "F"];

const CIRCLE_COLOR_CLASSES = [
    "gradient-blue",
    "gradient-orange",
    "gradient-borange",
    "gradient-silver",
    "gradient-gold",
    "gradient-red",
    "gradient-bronze"
];

const BALL_CLASSES = [
    "football-htl-right",
    "football-hak-right",
    "football-hak-htl-right",
    "football-htl-left",
    "football-hak-left",
    "football-hak-htl-left"
];

// Liefert die Kreis-Farbklasse einer Organisation (HTL, HAK, sonst gemischt).
function orgCircleClass(organisation) {
    switch (organisation) {
        case "HTL": {
            return "gradient-blue";
        }
        case "HAK": {
            return "gradient-orange";
        }
        default: {
            return "gradient-borange";
        }
    }
}

// Wie orgCircleClass, beruecksichtigt aber den Finalmodus (Silber/Gold).
function modeCircleClass(organisation) {
    if (AppState.mode === 1) {
        return "gradient-silver";
    }
    if (AppState.mode === 2) {
        return "gradient-gold";
    }
    return orgCircleClass(organisation);
}

// Liefert die Fussball-Hintergrundklasse; side ist "right" oder "left".
function orgBallClass(organisation, side) {
    switch (organisation) {
        case "HTL": {
            return "football-htl-" + side;
        }
        case "HAK": {
            return "football-hak-" + side;
        }
        default: {
            return "football-hak-htl-" + side;
        }
    }
}

function setCircleClass(element, className) {
    if (!element) {
        return;
    }
    CIRCLE_COLOR_CLASSES.forEach(function (c) {
        if (c !== className) {
            element.classList.remove(c);
        }
    });
    element.classList.add(className);
}

function setBallClass(element, organisation, side) {
    if (!element) {
        return;
    }
    const target = orgBallClass(organisation, side);
    BALL_CLASSES.forEach(function (c) {
        if (c !== target) {
            element.classList.remove(c);
        }
    });
    element.classList.add(target);
}

// Setzt Text nur bei Aenderung, damit keine unnoetigen Reflows entstehen.
function setText(element, text) {
    if (!element) {
        return;
    }
    const value = (text === null || text === undefined) ? "" : String(text);
    if (element.textContent !== value) {
        element.textContent = value;
    }
}

function setVisible(element, visible) {
    if (!element) {
        return;
    }
    element.classList.toggle("invisible", !visible);
}

function byId(id) {
    return document.getElementById(id);
}

// Index des aktuellen Spiels, begrenzt auf die geladene Spielliste. Der Index selbst gehoert
// dem Server; wird die Liste kuerzer, zeigt die Seite das letzte vorhandene Spiel.
function currentGameIndex() {
    if (!Array.isArray(AppState.games) || AppState.games.length === 0) {
        return 0;
    }
    return Math.min(Math.max(0, AppState.gameIndex), AppState.games.length - 1);
}

function currentGame() {
    if (!Array.isArray(AppState.games) || AppState.games.length === 0) {
        return null;
    }
    return AppState.games[currentGameIndex()] || null;
}

function formatTime(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const min = String(Math.floor(safe / 60)).padStart(2, "0");
    const sec = String(safe % 60).padStart(2, "0");
    return min + ":" + sec;
}

// Fasst die Teams nach Gruppe zusammen, absteigend nach Punkten.
function buildGroupedTeams() {
    const teams = AppState.teams.map(function (t) {
        return Object.assign({}, t, { punkte: Number(t.punkte) || 0 });
    });
    const grouped = groupBy(teams, "gruppe");
    const result = {};
    Object.keys(grouped).forEach(function (g) {
        result[g] = sortByKey(grouped[g], "punkte", "desc");
    });
    AppState.groupedTeams = result;
}

function currentInfoText() {
    if (AppState.manualInfoText.trim() !== "") {
        return AppState.manualInfoText;
    }
    return AppState.configInfoText;
}

// Registriert einen Klick-Handler, falls das Element existiert.
function onClick(id, handler) {
    const element = byId(id);
    if (!element) {
        return;
    }
    element.addEventListener("click", handler);
}
