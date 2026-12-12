// MATCH
// Aktuelles Spiel (Scorebug, Endstand, Elfmeter-Teamnamen), Spielmodus und "Coming up".
// Ersetzt die frueheren Dateien scorebug.js, endstand.js, coming.js und modes.js.

function renderMatch() {
    const game = currentGame();

    const nameA = game ? game.teamA : "Team A";
    const nameB = game ? game.teamB : "Team B";
    const pointsA = game ? game.pointsA : 0;
    const pointsB = game ? game.pointsB : 0;
    const orgA = game ? game.organisationA : null;
    const orgB = game ? game.organisationB : null;

    // Scorebug
    setText(byId("teamA"), nameA);
    setText(byId("teamB"), nameB);
    setText(byId("scoreA"), pointsA);
    setText(byId("scoreB"), pointsB);
    setCircleClass(byId("scoreA"), modeCircleClass(orgA));
    setCircleClass(byId("scoreB"), modeCircleClass(orgB));
    setBallClass(byId("teamA"), orgA, "right");
    setBallClass(byId("teamB"), orgB, "left");

    // Endstand
    setText(byId("teamAEndstand"), nameA);
    setText(byId("teamBEndstand"), nameB);
    setText(byId("scoreAEndstand"), pointsA);
    setText(byId("scoreBEndstand"), pointsB);
    setCircleClass(byId("scoreAEndstand"), modeCircleClass(orgA));
    setCircleClass(byId("scoreBEndstand"), modeCircleClass(orgB));
    setBallClass(byId("teamAEndstand"), orgA, "right");
    setBallClass(byId("teamBEndstand"), orgB, "left");

    // Elfmeter
    setText(byId("elfmeterA"), nameA);
    setText(byId("elfmeterB"), nameB);
    setBallClass(byId("elfmeterA"), orgA, "right");
    setBallClass(byId("elfmeterB"), orgB, "left");
    renderElfmeter();
}

function renderComingUp() {
    for (let k = 1; k <= 3; k++) {
        const game = AppState.games[AppState.gameIndex + k];
        const ids = {
            orgA: byId("comingUp" + k + "Aorg"),
            orgB: byId("comingUp" + k + "Borg"),
            teamA: byId("comingUp" + k + "Ateam"),
            teamB: byId("comingUp" + k + "Bteam"),
            vs: byId("vs" + k)
        };
        const exists = Boolean(game);

        Object.keys(ids).forEach(function (key) {
            setVisible(ids[key], exists);
        });

        if (!exists) {
            continue;
        }

        setText(ids.teamA, game.teamA);
        setText(ids.teamB, game.teamB);
        setCircleClass(ids.orgA, modeCircleClass(game.organisationA));
        setCircleClass(ids.orgB, modeCircleClass(game.organisationB));
        setBallClass(ids.teamA, game.organisationA, "right");
        setBallClass(ids.teamB, game.organisationB, "left");
    }
}

// Modus: 0 = Regulaer, 1 = Kleines Finale (Silber), 2 = Grosses Finale (Gold).
function setMode(mode) {
    AppState.mode = mode;
    renderMatch();
    renderComingUp();
    renderPanel();
}

document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-mode]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            setMode(Number(btn.dataset.mode));
        });
    });
});
