// STEUERUNG
// Einstieg fuer control.html. Jede Bedienaktion wird als Patch an den Server geschickt
// (sendPatch); angezeigt wird ausschliesslich der Zustand, den der Server zurueckmeldet.
// So bleiben mehrere offene Steuerungen (Touchscreen, Laptop, Tablet) und alle Overlays synchron.

const PENALTY_LABELS = ["offen", "Treffer", "Fehlschuss"];
// Kurzform fuer schmale Buttons (6 oder 7 Schuss), siehe control.css.
const PENALTY_SHORT_LABELS = ["offen", "Tor", "Fehl"];
const SLOT_LABELS = { lower: "unten", full: "Vollbild" };
const INPUT_DEBOUNCE_MS = 300;
const PREVIEW_STORAGE_KEY = "footballscoring.preview";

let groupIndex = 0;
const inputTimers = {};

// ---------------------------------------------------------------------------
// Aktionen
// ---------------------------------------------------------------------------

function isGraphicLive(key) {
    return Boolean(Control.state && Control.state.graphics[key]);
}

function toggleGraphic(key) {
    const next = !isGraphicLive(key);
    const graphics = {};
    graphics[key] = next;

    // Grafiken desselben Slots ueberlagern sich: beim Einblenden die anderen ausblenden.
    const slot = GRAPHICS[key].slot;
    if (next && slot) {
        Object.keys(GRAPHICS).forEach(function (other) {
            if (other !== key && GRAPHICS[other].slot === slot) {
                graphics[other] = false;
            }
        });
    }
    sendPatch({ graphics: graphics });
}

function hideAllGraphics() {
    const graphics = {};
    Object.keys(GRAPHICS).forEach(function (key) {
        graphics[key] = false;
    });
    sendPatch({ graphics: graphics });
}

function changeGame(delta) {
    const count = AppState.games.length;
    if (count === 0) {
        return;
    }
    const target = Math.min(count - 1, Math.max(0, currentGameIndex() + delta));
    sendPatch({ gameIndex: target });
}

function timerStart() {
    const remaining = timerRemainingSeconds();
    if (isTimerRunning() || remaining <= 0) {
        return;
    }
    sendPatch({ timer: { running: true, remaining: remaining } });
}

function timerStop() {
    sendPatch({ timer: { running: false, remaining: timerRemainingSeconds() } });
}

function timerReset() {
    sendPatch({ timer: { running: false, remaining: null } });
}

function timerAdjust(deltaSeconds) {
    const remaining = Math.max(0, timerRemainingSeconds() + deltaSeconds);
    sendPatch({ timer: { running: isTimerRunning() && remaining > 0, remaining: remaining } });
}

function cyclePenalty(side, index) {
    if (!Control.state || index >= penaltyCount()) {
        return;
    }
    const shots = Control.state.penalties[side].slice();
    shots[index] = (shots[index] + 1) % 3;
    const penalties = {};
    penalties[side] = shots;
    sendPatch({ penalties: penalties });
}

function changeBonus(side, delta) {
    if (!Control.state) {
        return;
    }
    const key = "bonus" + side;
    const penalties = {};
    penalties[key] = Math.max(0, Control.state.penalties[key] + delta);
    sendPatch({ penalties: penalties });
}

function toggleBonusVisible() {
    if (!Control.state) {
        return;
    }
    sendPatch({ penalties: { bonusVisible: !Control.state.penalties.bonusVisible } });
}

// Aendert die Schussanzahl (3 bis 7). Schuesse ueber der neuen Anzahl setzt der Server auf "offen".
function changePenaltyCount(delta) {
    const target = Math.min(PENALTY_MAX_SHOTS, Math.max(PENALTY_MIN_SHOTS, penaltyCount() + delta));
    if (target !== penaltyCount()) {
        sendPatch({ penalties: { count: target } });
    }
}

// Setzt alle Schuesse und den Bonus zurueck und stellt die Standardanzahl aus config.json ein.
function resetPenalties() {
    const empty = [];
    for (let i = 0; i < PENALTY_MAX_SHOTS; i++) {
        empty.push(0);
    }
    sendPatch({
        penalties: {
            count: AppState.settings.penaltyDefault,
            A: empty,
            B: empty.slice(),
            bonusA: 0,
            bonusB: 0
        }
    });
}

// Texteingaben verzoegert senden, damit nicht jeder Tastendruck einen Patch erzeugt.
function sendDebounced(name, buildPatch) {
    clearTimeout(inputTimers[name]);
    inputTimers[name] = setTimeout(function () {
        sendPatch(buildPatch());
    }, INPUT_DEBOUNCE_MS);
}

function sendTop3() {
    sendDebounced("top3", function () {
        return {
            top3: [1, 2, 3].map(function (place) {
                return byId("top" + place + "-in").value;
            })
        };
    });
}

function sendInfoOverride() {
    sendDebounced("info", function () {
        return { manualInfoText: byId("info-override").value };
    });
}

// ---------------------------------------------------------------------------
// Anzeige
// ---------------------------------------------------------------------------

function renderMatchCard() {
    const game = currentGame();
    setText(byId("out-name-A"), game ? game.teamA : "-");
    setText(byId("out-name-B"), game ? game.teamB : "-");
    setText(byId("out-points-A"), game ? game.pointsA : "-");
    setText(byId("out-points-B"), game ? game.pointsB : "-");
    setCircleClass(byId("out-points-A"), modeCircleClass(game ? game.organisationA : null));
    setCircleClass(byId("out-points-B"), modeCircleClass(game ? game.organisationB : null));

    let position = "Keine Spiele geladen";
    if (game) {
        position = "Spiel " + (currentGameIndex() + 1) + " / " + AppState.games.length + "  ·  Modus " + (game.mode || "-");
    }
    setText(byId("out-game-position"), position);

    const prev = byId("prev-game");
    const next = byId("next-game");
    prev.disabled = !game || currentGameIndex() <= 0;
    next.disabled = !game || currentGameIndex() >= AppState.games.length - 1;
}

function renderModeButtons() {
    document.querySelectorAll("[data-mode]").forEach(function (btn) {
        btn.classList.toggle("is-live", Number(btn.dataset.mode) === AppState.mode);
    });
}

function renderGraphicButtons() {
    document.querySelectorAll("[data-graphic]").forEach(function (btn) {
        btn.classList.toggle("is-live", isGraphicLive(btn.dataset.graphic));
    });
}

function renderTimerDisplay() {
    const display = byId("out-timer");
    setText(display, timerDisplayText());
    const running = isTimerRunning();
    const expired = running && timerRemainingSeconds() <= 0;
    display.classList.toggle("is-running", running && !expired);
    display.classList.toggle("is-expired", expired);
    setText(byId("timer-base"), "config.json: " + formatTime(AppState.settings.matchSeconds));
}

let builtPenaltyCount = 0;

// Erzeugt das Raster der Schuss-Buttons fuer die aktuelle Anzahl (eine Zeile je Team).
function buildPenaltyGrid(count) {
    const grid = byId("pen-grid");
    const children = [];
    ["A", "B"].forEach(function (side) {
        const label = document.createElement("span");
        label.className = "pen-label";
        label.textContent = side;
        children.push(label);
        for (let i = 1; i <= count; i++) {
            const btn = document.createElement("button");
            btn.className = "pbtn pbtn-pen";
            btn.dataset.pen = side + i;
            btn.dataset.state = "0";
            btn.appendChild(document.createTextNode(String(i)));
            const state = document.createElement("span");
            state.className = "pen-state";
            state.textContent = PENALTY_LABELS[0];
            btn.appendChild(state);
            const shortState = document.createElement("span");
            shortState.className = "pen-state-short";
            shortState.textContent = PENALTY_SHORT_LABELS[0];
            btn.appendChild(shortState);
            children.push(btn);
        }
    });
    grid.style.setProperty("--pen-count", String(count));
    grid.classList.toggle("pen-grid-dense", count >= 6);
    grid.replaceChildren.apply(grid, children);
    builtPenaltyCount = count;
}

function penaltyHits(penalties, side, count) {
    let hits = penalties["bonus" + side];
    for (let i = 0; i < count; i++) {
        if (penalties[side][i] === 1) {
            hits++;
        }
    }
    return hits;
}

function renderPenalties() {
    if (!Control.state) {
        return;
    }
    const penalties = Control.state.penalties;
    const count = penaltyCount();

    if (count !== builtPenaltyCount) {
        buildPenaltyGrid(count);
    }
    setText(byId("pen-count"), count);
    byId("pen-count-minus").disabled = count <= PENALTY_MIN_SHOTS;
    byId("pen-count-plus").disabled = count >= PENALTY_MAX_SHOTS;
    setText(byId("pen-score"), penaltyHits(penalties, "A", count) + " : " + penaltyHits(penalties, "B", count));

    document.querySelectorAll("[data-pen]").forEach(function (btn) {
        const side = btn.dataset.pen.charAt(0);
        const index = Number(btn.dataset.pen.slice(1)) - 1;
        const shot = penalties[side][index];
        btn.dataset.state = String(shot);
        setText(btn.querySelector(".pen-state"), PENALTY_LABELS[shot]);
        setText(btn.querySelector(".pen-state-short"), PENALTY_SHORT_LABELS[shot]);
    });
    setText(byId("out-bonus"), "+" + penalties.bonusA + " : +" + penalties.bonusB);
    byId("EBonusStart").classList.toggle("is-live", penalties.bonusVisible);
}

// Eingabefelder nur ueberschreiben, wenn gerade niemand darin tippt.
function syncInput(id, value) {
    const input = byId(id);
    if (input && document.activeElement !== input && input.value !== value) {
        input.value = value;
    }
}

function renderTexts() {
    setText(byId("out-infotext"), currentInfoText() || "-");
    if (!Control.state) {
        return;
    }
    syncInput("info-override", Control.state.manualInfoText);
    [1, 2, 3].forEach(function (place) {
        syncInput("top" + place + "-in", Control.state.top3[place - 1]);
    });
}

function availableGroups() {
    return GROUP_LETTERS.filter(function (g) {
        return Array.isArray(AppState.groupedTeams[g]) && AppState.groupedTeams[g].length > 0;
    });
}

function renderGroupPreview() {
    const groups = availableGroups();
    if (groupIndex > groups.length - 1) {
        groupIndex = Math.max(0, groups.length - 1);
    }
    const letter = groups[groupIndex];
    const teams = letter ? AppState.groupedTeams[letter] : [];
    setText(byId("out-group"), letter ? "Gruppe " + letter : "Keine Gruppen");

    const body = byId("group-table").querySelector("tbody");
    const rows = teams.map(function (team) {
        const row = document.createElement("tr");
        const name = document.createElement("td");
        const points = document.createElement("td");
        name.textContent = team.teamname;
        points.textContent = team.punkte;
        points.className = "points";
        if (String(team.qualified || "").toUpperCase() === "NQ") {
            row.className = "is-eliminated";
        }
        row.append(name, points);
        return row;
    });
    body.replaceChildren.apply(body, rows);
}

function changeGroup(delta) {
    const count = availableGroups().length;
    if (count === 0) {
        return;
    }
    groupIndex = (groupIndex + delta + count) % count;
    renderGroupPreview();
}

function setChip(id, level, text, title) {
    const chip = byId(id);
    chip.classList.remove("is-ok", "is-warn", "is-error");
    chip.classList.add("is-" + level);
    setText(chip, text);
    chip.title = title;
}

function renderConnection() {
    const online = Control.connected && Control.state !== null;
    document.body.classList.toggle("offline", !online);

    if (online) {
        setChip("chip-server", "ok", "Server", "Mit dem Server verbunden");
    } else {
        setChip("chip-server", "error", "Server getrennt", "Keine Verbindung: läuft start-server? Die Seite verbindet sich automatisch neu.");
    }

    const overlays = Control.clients.overlay || 0;
    if (!online) {
        setChip("chip-overlay", "error", "Overlay ?", "Ohne Server unbekannt");
    } else if (overlays === 0) {
        setChip("chip-overlay", "warn", "Kein Overlay", "Keine OBS-Browserquelle verbunden (overlay.html)");
    } else if (overlays === 1) {
        setChip("chip-overlay", "ok", "Overlay", "1 Overlay verbunden");
    } else {
        setChip("chip-overlay", "ok", "Overlay ×" + overlays, overlays + " Overlays verbunden (z. B. mehrere Szenen oder OBS-Vorschau)");
    }

    const age = (Date.now() - AppState.lastDynamicOk) / 1000;
    const problem = AppState.configError || AppState.lastError;
    const line = byId("status-line");
    if (problem) {
        setChip("chip-data", "error", "Daten", problem);
        line.hidden = false;
        setText(line, problem + (AppState.configError ? " (letzte gültige Einstellungen bleiben aktiv)" : ""));
    } else if (AppState.lastDynamicOk === 0 || age > 5) {
        setChip("chip-data", "warn", "Daten", "Keine aktuellen Daten");
        line.hidden = true;
    } else {
        setChip("chip-data", "ok", "Daten", AppState.games.length + " Spiele, " + AppState.teams.length + " Teams, " + AppState.players.length + " Torschützen");
        line.hidden = true;
    }
}

function renderAllControls() {
    renderMatchCard();
    renderModeButtons();
    renderGraphicButtons();
    renderTimerDisplay();
    renderPenalties();
    renderTexts();
    renderConnection();
}

// ---------------------------------------------------------------------------
// Vorschau (overlay.html als skalierter iframe)
// ---------------------------------------------------------------------------

function readPreviewPreference() {
    try {
        const stored = window.localStorage.getItem(PREVIEW_STORAGE_KEY);
        if (stored === "on" || stored === "off") {
            return stored === "on";
        }
    } catch (err) {
        console.warn("localStorage nicht verfuegbar", err);
    }
    // Standard: auf breiten Bildschirmen an, auf Handys/Tablets im Hochformat aus.
    return window.matchMedia("(min-width: 900px)").matches;
}

function storePreviewPreference(enabled) {
    try {
        window.localStorage.setItem(PREVIEW_STORAGE_KEY, enabled ? "on" : "off");
    } catch (err) {
        console.warn("localStorage nicht verfuegbar", err);
    }
}

function setPreview(enabled) {
    const box = byId("preview-box");
    const frame = byId("preview-frame");
    box.hidden = !enabled;
    byId("preview-off-hint").hidden = enabled;
    setText(byId("preview-toggle"), enabled ? "Vorschau aus" : "Vorschau an");

    if (enabled && frame.dataset.loaded !== "1") {
        frame.src = "overlay.html?preview=1";
        frame.dataset.loaded = "1";
    }
    if (!enabled && frame.dataset.loaded === "1") {
        // iframe entladen, damit die Vorschau keine Leistung und keine Verbindung verbraucht.
        frame.src = "about:blank";
        frame.dataset.loaded = "0";
    }
    scalePreview();
}

function scalePreview() {
    const box = byId("preview-box");
    const frame = byId("preview-frame");
    const scale = box.clientWidth / 1920;
    frame.style.transform = "scale(" + scale + ")";
    box.style.height = (1080 * scale) + "px";
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

function buildGraphicButtons() {
    const grid = byId("graphic-grid");
    Object.keys(GRAPHICS).forEach(function (key) {
        const btn = document.createElement("button");
        btn.className = "pbtn pbtn-graphic";
        btn.dataset.graphic = key;

        const label = document.createElement("span");
        label.className = "graphic-label";
        label.textContent = GRAPHICS[key].label;
        btn.appendChild(label);

        const slot = GRAPHICS[key].slot;
        if (slot) {
            const tag = document.createElement("span");
            tag.className = "graphic-slot";
            tag.textContent = SLOT_LABELS[slot];
            btn.appendChild(tag);
        }

        btn.addEventListener("click", function () {
            toggleGraphic(key);
        });
        grid.appendChild(btn);
    });
}

function bindControls() {
    onClick("hide-all", function () {
        hideAllGraphics();
    });
    onClick("prev-game", function () {
        changeGame(-1);
    });
    onClick("next-game", function () {
        changeGame(1);
    });
    document.querySelectorAll("[data-mode]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            sendPatch({ mode: Number(btn.dataset.mode) });
        });
    });

    onClick("startBtn", function () {
        timerStart();
    });
    onClick("stopBtn", function () {
        timerStop();
    });
    onClick("resetBtn", function () {
        timerReset();
    });
    onClick("timerMinus", function () {
        timerAdjust(-60);
    });
    onClick("timerMinus10", function () {
        timerAdjust(-10);
    });
    onClick("timerPlus10", function () {
        timerAdjust(10);
    });
    onClick("timerPlus", function () {
        timerAdjust(60);
    });

    // Ein Listener fuer das ganze Raster: die Buttons werden bei jeder Anzahl neu erzeugt.
    byId("pen-grid").addEventListener("click", function (event) {
        const btn = event.target.closest("[data-pen]");
        if (!btn) {
            return;
        }
        cyclePenalty(btn.dataset.pen.charAt(0), Number(btn.dataset.pen.slice(1)) - 1);
    });
    onClick("pen-count-minus", function () {
        changePenaltyCount(-1);
    });
    onClick("pen-count-plus", function () {
        changePenaltyCount(1);
    });
    onClick("EBonusStart", function () {
        toggleBonusVisible();
    });
    onClick("EBonusA", function () {
        changeBonus("A", 1);
    });
    onClick("EBonusAminus", function () {
        changeBonus("A", -1);
    });
    onClick("EBonusB", function () {
        changeBonus("B", 1);
    });
    onClick("EBonusBminus", function () {
        changeBonus("B", -1);
    });
    onClick("EBonusR", function () {
        resetPenalties();
    });

    byId("info-override").addEventListener("input", function () {
        sendInfoOverride();
    });
    onClick("info-override-clear", function () {
        byId("info-override").value = "";
        clearTimeout(inputTimers.info);
        sendPatch({ manualInfoText: "" });
    });
    [1, 2, 3].forEach(function (place) {
        byId("top" + place + "-in").addEventListener("input", function () {
            sendTop3();
        });
    });

    onClick("group-prev", function () {
        changeGroup(-1);
    });
    onClick("group-next", function () {
        changeGroup(1);
    });

    onClick("preview-toggle", function () {
        const enabled = byId("preview-box").hidden;
        storePreviewPreference(enabled);
        setPreview(enabled);
    });
}

Page.onDataChanged = function () {
    renderMatchCard();
    renderPenalties();
    renderGroupPreview();
    renderConnection();
};

Page.onConfigChanged = function () {
    const title = AppState.eventTitle || "Scoreboard";
    setText(byId("event-title"), title);
    document.title = title + " - Steuerung";
    renderTimerDisplay();
    renderTexts();
    renderConnection();
};

Page.onStateChanged = function () {
    renderAllControls();
};

Page.onConnectionChanged = function () {
    renderConnection();
};

document.addEventListener("DOMContentLoaded", function () {
    buildGraphicButtons();
    buildPenaltyGrid(PENALTY_DEFAULT_SHOTS);
    bindControls();
    renderAllControls();
    renderGroupPreview();

    setPreview(readPreviewPreference());
    if (window.ResizeObserver) {
        new ResizeObserver(scalePreview).observe(byId("preview-box"));
    }
    window.addEventListener("resize", scalePreview);

    connectState("control");
    startDataLoading();

    setInterval(renderTimerDisplay, 200);
    setInterval(renderConnection, 1000);
});
