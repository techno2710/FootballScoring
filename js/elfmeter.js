// ELFMETER
// Jeder Schuss hat einen Zustand: 0 = offen, 1 = Treffer, 2 = Fehlschuss.
// Ein Tipp auf den Button schaltet sofort weiter (offen -> Treffer -> Fehlschuss -> offen).
// Frueher war ein Mehrfachklick mit 1 s Wartezeit noetig, was am Touchscreen unzuverlaessig war.

const PENALTY_STATES = ["offen", "Treffer", "Fehlschuss"];

const penaltyState = {
    A: [0, 0, 0, 0, 0],
    B: [0, 0, 0, 0, 0],
    bonusA: 0,
    bonusB: 0,
    bonusVisible: false
};

function renderElfmeter() {
    const game = currentGame();
    const orgs = {
        A: game ? game.organisationA : null,
        B: game ? game.organisationB : null
    };

    ["A", "B"].forEach(function (side) {
        for (let i = 0; i < 5; i++) {
            const circle = byId("circle" + side + (i + 1));
            const state = penaltyState[side][i];
            if (!circle) {
                continue;
            }
            CIRCLE_COLOR_CLASSES.forEach(function (c) {
                circle.classList.remove(c);
            });
            if (state === 1) {
                circle.classList.add(modeCircleClass(orgs[side]));
            }
            if (state === 2) {
                circle.classList.add("gradient-red");
            }

            const button = document.querySelector("[data-pen=\"" + side + (i + 1) + "\"]");
            if (button) {
                button.dataset.state = String(state);
                setText(button.querySelector(".pen-state"), PENALTY_STATES[state]);
            }
        }
    });

    const bonusA = byId("circleAB");
    const bonusB = byId("circleBB");
    setText(bonusA, "+" + penaltyState.bonusA);
    setText(bonusB, "+" + penaltyState.bonusB);
    setCircleClass(bonusA, modeCircleClass(orgs.A));
    setCircleClass(bonusB, modeCircleClass(orgs.B));
    [bonusA, bonusB].forEach(function (el) {
        if (el) {
            el.classList.toggle("num6", penaltyState.bonusVisible);
        }
    });

    setText(byId("out-bonus"), "+" + penaltyState.bonusA + " : +" + penaltyState.bonusB);
    const bonusToggle = byId("EBonusStart");
    if (bonusToggle) {
        bonusToggle.classList.toggle("is-live", penaltyState.bonusVisible);
    }
}

function cyclePenalty(side, index) {
    penaltyState[side][index] = (penaltyState[side][index] + 1) % 3;
    renderElfmeter();
}

function changeBonus(side, delta) {
    const key = "bonus" + side;
    penaltyState[key] = Math.max(0, penaltyState[key] + delta);
    renderElfmeter();
}

function resetPenalties() {
    penaltyState.A = [0, 0, 0, 0, 0];
    penaltyState.B = [0, 0, 0, 0, 0];
    penaltyState.bonusA = 0;
    penaltyState.bonusB = 0;
    renderElfmeter();
}

document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-pen]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            const side = btn.dataset.pen.charAt(0);
            const index = Number(btn.dataset.pen.charAt(1)) - 1;
            cyclePenalty(side, index);
        });
    });

    onClick("EBonusStart", function () {
        penaltyState.bonusVisible = !penaltyState.bonusVisible;
        renderElfmeter();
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

    renderElfmeter();
});
