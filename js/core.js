// CORE
// Gemeinsamer Anwendungszustand und Hilfsfunktionen, die von allen Modulen genutzt werden.
// Diese Datei muss als erstes Skript geladen werden.

const AppState = {
    players: [],
    teams: [],
    credits: [],
    rawGames: [],
    games: [],
    gameIndex: 0,
    mode: 0,
    configInfoText: "",
    manualInfoText: "",
    configError: "",
    settings: {
        torDelayMs: 10000,
        creditsDelayMs: 10000
    },
    lastStaticOk: 0,
    lastDynamicOk: 0,
    lastError: ""
};

const MODE_NAMES = ["Regulär", "Kleines Finale", "Großes Finale"];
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

function currentGame() {
    if (!Array.isArray(AppState.games) || AppState.games.length === 0) {
        return null;
    }
    return AppState.games[AppState.gameIndex] || null;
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
        console.warn("Element fehlt: #" + id);
        return;
    }
    element.addEventListener("click", handler);
}
