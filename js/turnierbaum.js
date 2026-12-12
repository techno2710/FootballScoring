// TURNIERBAUM
// Jeder Slot (Viertelfinale v1-v4, Halbfinale h1-h2, Spiel um Platz 3 s2, Finale f1) wird
// unabhaengig befuellt: Name UND Farbe werden gesetzt, sobald das zugehoerige Spiel in
// table-games.csv existiert. Fehlende Spiele bleiben als "???" in neutraler Farbe stehen.
//
// Frueher brach addToTree() bei unvollstaendigem Baum mit einem TypeError ab, bevor die
// Farben gesetzt wurden, und der "Execute Turnierbaum"-Lock verhinderte Dauer-Iteration.
// Heute wird nur neu gerendert, wenn sich die relevanten Spieldaten aendern (Signatur).

const TREE_SLOTS = [
    { prefix: "v1", mode: "V", index: 0 },
    { prefix: "v2", mode: "V", index: 1 },
    { prefix: "v3", mode: "V", index: 2 },
    { prefix: "v4", mode: "V", index: 3 },
    { prefix: "h1", mode: "H", index: 0 },
    { prefix: "h2", mode: "H", index: 1 },
    { prefix: "s2", mode: "S", index: 0 },
    { prefix: "f1", mode: "F", index: 0 }
];

const TREE_PLACEHOLDER = "???";
let lastTreeSignature = null;

function treeGamesByMode() {
    const result = { V: [], H: [], S: [], F: [] };
    AppState.games.forEach(function (game) {
        if (result[game.mode]) {
            result[game.mode].push(game);
        }
    });
    return result;
}

function renderTree() {
    const byMode = treeGamesByMode();
    const signature = JSON.stringify(byMode);
    if (signature === lastTreeSignature) {
        return;
    }
    lastTreeSignature = signature;

    TREE_SLOTS.forEach(function (slot) {
        const game = byMode[slot.mode][slot.index] || null;

        ["A", "B"].forEach(function (side) {
            const cell = byId(slot.prefix + side + "T");
            const ellipse = cell ? cell.querySelector(".ellipse") : null;
            // Kreise fuer Platz 3 (Silber) und Finale (Gold) haben bewusst keine ID
            // und behalten ihre feste Farbe.
            const circle = byId(slot.prefix + side + "O");

            if (!game) {
                setText(ellipse, TREE_PLACEHOLDER);
                setBallClass(ellipse, null, "right");
                if (circle) {
                    setCircleClass(circle, orgCircleClass(null));
                }
                return;
            }

            const name = (side === "A") ? game.teamA : game.teamB;
            const org = (side === "A") ? game.organisationA : game.organisationB;

            setText(ellipse, name);
            setBallClass(ellipse, org, "right");
            if (circle) {
                setCircleClass(circle, orgCircleClass(org));
            }
        });
    });
}
