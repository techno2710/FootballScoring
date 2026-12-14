// OVERLAY
// Einstieg fuer overlay.html (OBS-Browserquelle, 1920 x 1080). Verbindet Datenladen und
// Serverzustand mit den Render-Funktionen. Keine Bedienelemente: gesteuert wird ueber control.html.

function renderEverything() {
    renderMatch();
    renderComingUp();
    renderTree();
    renderGroupTables();
    renderInfoText();
    renderTop3();
    renderTimer();
}

Page.onDataChanged = function () {
    renderMatch();
    renderComingUp();
    renderTree();
    renderGroupTables();
    initTorListe();
};

Page.onConfigChanged = function (creditsChanged) {
    renderInfoText();
    renderTimer();
    if (creditsChanged) {
        initCREListe();
    }
};

Page.onStateChanged = function (previous, state) {
    const matchChanged = !previous
        || previous.gameIndex !== state.gameIndex
        || previous.mode !== state.mode;

    if (matchChanged) {
        renderMatch();
        renderComingUp();
    }
    renderElfmeter();
    renderInfoText();
    renderTop3();
    renderTimer();
    applyGraphics(state.graphics);
};

document.addEventListener("DOMContentLoaded", function () {
    const params = new URLSearchParams(window.location.search);
    const isPreview = params.has("preview");

    // In OBS bleibt der Hintergrund transparent, im normalen Browser grau (bessere Lesbarkeit).
    // ?transparent erzwingt den transparenten Hintergrund auch im Browser.
    if (window.obsstudio || params.has("transparent")) {
        document.documentElement.classList.add("obs");
    }

    renderEverything();
    connectState(isPreview ? "preview" : "overlay");
    startDataLoading();

    // Timeranzeige laufend aus der Serveruhr berechnen.
    setInterval(renderTimer, 200);
});
