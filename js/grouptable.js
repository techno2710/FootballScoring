// GRUPPENTABELLEN
// Gruppenuebersicht (ohne Punkte) und Punktetabelle. Rote Markierung = ausgeschieden.
// Die Markierung folgt ausschliesslich der Spalte "qualified" aus table-teams.csv:
//   "NQ" -> ausgeschieden (rot), "Q" oder leer -> normal.
// Frueher wurden rote Markierungen nie zurueckgesetzt und blieben bei Umsortierung an der
// falschen Zeile haengen; ausserdem konnte ein Team mit "Q" auf Rang 4 rot werden.

let GROUPED_TEAMS = {};

function initGroupTable() {
    const teams = AppState.teams.map(function (t) {
        return Object.assign({}, t, { punkte: Number(t.punkte) || 0 });
    });

    const grouped = groupBy(teams, "gruppe");
    GROUPED_TEAMS = {};
    Object.keys(grouped).forEach(function (g) {
        GROUPED_TEAMS[g] = sortByKey(grouped[g], "punkte", "desc");
    });

    renderOverview();
    renderWithPoints();
    renderPanelGroup();
}

function resetRowElements(elements, extraClasses) {
    elements.forEach(function (el) {
        el.classList.add("invisible");
        CIRCLE_COLOR_CLASSES.forEach(function (c) {
            el.classList.remove(c);
        });
        BALL_CLASSES.forEach(function (c) {
            el.classList.remove(c);
        });
        extraClasses.forEach(function (c) {
            el.classList.remove(c);
        });
    });
}

function renderOverview() {
    GROUP_LETTERS.forEach(function (group) {
        const teams = GROUPED_TEAMS[group] || [];
        const circles = document.querySelectorAll(".anim-wrapper-groups .circle.stack-" + group);
        const names = document.querySelectorAll(".anim-wrapper-groups .stack-" + group + " .ellipse");

        resetRowElements(circles, []);
        resetRowElements(names, []);
        circles.forEach(function (el) {
            setText(el, "");
        });

        if (teams.length === 0) {
            return;
        }

        // Zeile 0 ist die Gruppen-Ueberschrift.
        names[0].classList.remove("invisible");
        setBallClass(names[0], null, "right");

        teams.forEach(function (team, index) {
            const row = index + 1;
            if (!names[row] || !circles[row]) {
                return;
            }
            circles[row].classList.remove("invisible");
            names[row].classList.remove("invisible");
            setText(names[row], team.teamname);
            setCircleClass(circles[row], orgCircleClass(team.organisation));
            setBallClass(names[row], team.organisation, "right");
        });
    });
}

function renderWithPoints() {
    GROUP_LETTERS.forEach(function (group) {
        const teams = GROUPED_TEAMS[group] || [];
        const circles = document.querySelectorAll(".anim-wrapper-groups-points .circle.stack-" + group);
        const names = document.querySelectorAll(".anim-wrapper-groups-points .name-width.stack-" + group + " .ellipse");
        const points = document.querySelectorAll(".anim-wrapper-groups-points .points-width.stack-" + group + " .ellipse");

        resetRowElements(circles, []);
        resetRowElements(names, ["font-bold-red"]);
        resetRowElements(points, ["font-bold-red"]);
        circles.forEach(function (el) {
            setText(el, "");
        });

        if (teams.length === 0) {
            return;
        }

        names[0].classList.remove("invisible");
        points[0].classList.remove("invisible");
        setBallClass(names[0], null, "right");

        let lastPoints = null;
        let lastRank = 0;

        teams.forEach(function (team, index) {
            const row = index + 1;
            if (!names[row] || !points[row] || !circles[row]) {
                return;
            }

            // Punktgleiche Teams teilen sich den Rang.
            let rank = row;
            if (team.punkte === lastPoints) {
                rank = lastRank;
            }
            lastPoints = team.punkte;
            lastRank = rank;

            circles[row].classList.remove("invisible");
            names[row].classList.remove("invisible");
            points[row].classList.remove("invisible");

            setText(circles[row], rank);
            setText(names[row], team.teamname);
            setText(points[row], team.punkte);
            setBallClass(names[row], team.organisation, "right");

            const eliminated = (String(team.qualified || "").toUpperCase() === "NQ");
            if (eliminated) {
                setCircleClass(circles[row], "gradient-red");
                names[row].classList.add("font-bold-red");
                points[row].classList.add("font-bold-red");
            } else {
                setCircleClass(circles[row], orgCircleClass(team.organisation));
            }
        });
    });
}
