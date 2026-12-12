// STEUERPANEL
// Rechte Bildhaelfte (x = 1920..3840). Zeigt den aktuellen Zustand aller Einblendungen,
// das aktuelle Spiel, den Modus, eine Gruppenvorschau und den Datenstatus.

let panelGroupIndex = 0;

function renderPanel() {
    const game = currentGame();

    setText(byId("out-scorebug-name-A"), game ? game.teamA : "-");
    setText(byId("out-scorebug-name-B"), game ? game.teamB : "-");
    setText(byId("out-scorebug-points-A"), game ? game.pointsA : "-");
    setText(byId("out-scorebug-points-B"), game ? game.pointsB : "-");
    setCircleClass(byId("out-scorebug-points-A"), modeCircleClass(game ? game.organisationA : null));
    setCircleClass(byId("out-scorebug-points-B"), modeCircleClass(game ? game.organisationB : null));

    let position = "Keine Spiele geladen";
    if (game) {
        position = "Spiel " + (AppState.gameIndex + 1) + " / " + AppState.games.length + "  |  Modus " + (game.mode || "-");
    }
    setText(byId("out-game-position"), position);

    const prev = byId("prev-game");
    const next = byId("next-game");
    if (prev) {
        prev.disabled = AppState.gameIndex <= 0;
    }
    if (next) {
        next.disabled = AppState.gameIndex >= AppState.games.length - 1;
    }

    document.querySelectorAll("[data-mode]").forEach(function (btn) {
        btn.classList.toggle("is-live", Number(btn.dataset.mode) === AppState.mode);
    });

    renderPanelGraphics();
}

function renderPanelGraphics() {
    document.querySelectorAll("[data-graphic]").forEach(function (btn) {
        btn.classList.toggle("is-live", isGraphicActive(btn.dataset.graphic));
    });
}

function availableGroups() {
    return GROUP_LETTERS.filter(function (g) {
        return Array.isArray(GROUPED_TEAMS[g]) && GROUPED_TEAMS[g].length > 0;
    });
}

function renderPanelGroup() {
    const groups = availableGroups();
    const names = document.querySelectorAll(".out-team-name");
    const points = document.querySelectorAll(".out-team-points");

    if (panelGroupIndex > groups.length - 1) {
        panelGroupIndex = Math.max(0, groups.length - 1);
    }

    const letter = groups[panelGroupIndex];
    const teams = letter ? GROUPED_TEAMS[letter] : [];
    setText(byId("out-group"), letter ? "Gruppe " + letter : "Keine Gruppen");

    names.forEach(function (el, i) {
        const team = teams[i];
        setText(el, team ? team.teamname : "-");
        el.classList.toggle("is-eliminated", Boolean(team) && String(team.qualified).toUpperCase() === "NQ");
        setText(points[i], team ? team.punkte : "-");
    });
}

function changePanelGroup(delta) {
    const count = availableGroups().length;
    if (count === 0) {
        return;
    }
    panelGroupIndex = (panelGroupIndex + delta + count) % count;
    renderPanelGroup();
}

// Datenstatus: gruen, wenn die letzte erfolgreiche Aktualisierung juenger als 5 s ist.
function renderDataStatus() {
    const status = byId("out-status");
    if (!status) {
        return;
    }
    const age = (Date.now() - AppState.lastDynamicOk) / 1000;
    const ok = AppState.lastDynamicOk > 0 && age < 5 && AppState.lastError === "" && AppState.configError === "";
    status.classList.toggle("is-ok", ok);
    status.classList.toggle("is-error", !ok);

    if (ok) {
        setText(status, "Daten aktuell  |  " + AppState.games.length + " Spiele, " + AppState.teams.length + " Teams, " + AppState.players.length + " Torschützen");
    } else if (AppState.configError !== "") {
        setText(status, AppState.configError + " (letzte gültige Einstellungen bleiben aktiv)");
    } else if (AppState.lastError !== "") {
        setText(status, "Ladefehler: " + AppState.lastError);
    } else {
        setText(status, "Keine Daten seit " + Math.round(age) + " s");
    }
}

document.addEventListener("DOMContentLoaded", function () {
    // In OBS bleibt die Overlay-Haelfte transparent; im normalen Browser grauer Vorschau-Hintergrund.
    if (window.obsstudio) {
        document.documentElement.classList.add("obs");
    }

    onClick("out-prev", function () {
        changePanelGroup(-1);
    });
    onClick("out-next", function () {
        changePanelGroup(1);
    });

    const infoInput = byId("info-override");
    if (infoInput) {
        infoInput.addEventListener("input", function () {
            AppState.manualInfoText = infoInput.value;
            renderInfoText();
        });
    }
    onClick("info-override-clear", function () {
        if (infoInput) {
            infoInput.value = "";
        }
        AppState.manualInfoText = "";
        renderInfoText();
    });

    renderPanel();
    setInterval(renderDataStatus, 1000);
});
