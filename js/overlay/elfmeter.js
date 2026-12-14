// ELFMETER (Overlay)
// Zeigt den Elfmeterstand aus dem Serverzustand (Control.state.penalties).
// Je Schuss: 0 = offen (grau), 1 = Treffer (Teamfarbe bzw. Silber/Gold), 2 = Fehlschuss (rot).
//
// Die Anzahl der Schuesse ist einstellbar (PENALTY_MIN_SHOTS bis PENALTY_MAX_SHOTS). Im Markup
// gibt es immer PENALTY_MAX_SHOTS Kreise je Team; ueberzaehlige bekommen .pen-unused und
// verschwinden aus dem Layout. Die Einblend-Staffelung (--pen-delay) wird aus der Anzahl
// berechnet, siehe css/animations.css.

const PENALTY_STAGGER_SECONDS = 0.1;

function penaltyDelay(step) {
    return (step * PENALTY_STAGGER_SECONDS).toFixed(2) + "s";
}

function setPenaltyVisibility(element, used, shown, step) {
    if (!element) {
        return;
    }
    element.classList.toggle("pen-unused", !used);
    element.classList.toggle("pen-shown", used && shown);
    element.style.setProperty("--pen-delay", penaltyDelay(step));
}

function renderElfmeter() {
    if (!Control.state) {
        return;
    }
    const penalties = Control.state.penalties;
    const count = penaltyCount();
    const game = currentGame();
    const orgs = {
        A: game ? game.organisationA : null,
        B: game ? game.organisationB : null
    };

    ["A", "B"].forEach(function (side) {
        for (let i = 1; i <= PENALTY_MAX_SHOTS; i++) {
            const circle = byId("circle" + side + i);
            if (!circle) {
                continue;
            }
            const used = (i <= count);
            setPenaltyVisibility(circle, used, true, i - 1);

            const shot = used ? penalties[side][i - 1] : 0;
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

        // Teamnamen gemeinsam mit dem letzten Schuss, Bonus direkt danach.
        setPenaltyVisibility(byId("elfmeter" + side), true, true, count - 1);

        const bonus = byId("circle" + side + "B");
        setPenaltyVisibility(bonus, true, penalties.bonusVisible, count);
        setText(bonus, "+" + penalties["bonus" + side]);
        setCircleClass(bonus, modeCircleClass(orgs[side]));
    });
}
