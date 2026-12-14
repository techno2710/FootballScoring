// ELFMETER (Overlay)
// Zeigt den Elfmeterstand aus dem Serverzustand (Control.state.penalties).
// Je Schuss: 0 = offen (grau), 1 = Treffer (Teamfarbe bzw. Silber/Gold), 2 = Fehlschuss (rot).

function renderElfmeter() {
    if (!Control.state) {
        return;
    }
    const penalties = Control.state.penalties;
    const game = currentGame();
    const orgs = {
        A: game ? game.organisationA : null,
        B: game ? game.organisationB : null
    };

    ["A", "B"].forEach(function (side) {
        for (let i = 0; i < 5; i++) {
            const circle = byId("circle" + side + (i + 1));
            if (!circle) {
                continue;
            }
            const shot = penalties[side][i];
            CIRCLE_COLOR_CLASSES.forEach(function (c) {
                circle.classList.remove(c);
            });
            if (shot === 1) {
                circle.classList.add(modeCircleClass(orgs[side]));
            }
            if (shot === 2) {
                circle.classList.add("gradient-red");
            }
        }
    });

    const bonusA = byId("circleAB");
    const bonusB = byId("circleBB");
    setText(bonusA, "+" + penalties.bonusA);
    setText(bonusB, "+" + penalties.bonusB);
    setCircleClass(bonusA, modeCircleClass(orgs.A));
    setCircleClass(bonusB, modeCircleClass(orgs.B));
    [bonusA, bonusB].forEach(function (el) {
        if (el) {
            el.classList.toggle("num6", penalties.bonusVisible);
        }
    });
}
