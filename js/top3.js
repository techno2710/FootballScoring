// TOP 3
// Die drei Eingabefelder im Steuerpanel schreiben direkt auf das Podest.
// top1 = Platz 1 (Gold, Mitte), top2 = Platz 2 (Silber, links), top3 = Platz 3 (Bronze, rechts).

document.addEventListener("DOMContentLoaded", function () {
    [1, 2, 3].forEach(function (place) {
        const input = byId("top" + place + "-in");
        const output = byId("top" + place + "-out");
        if (!input || !output) {
            return;
        }
        input.addEventListener("input", function () {
            setText(output, input.value);
        });
    });
});
