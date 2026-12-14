// TORSCHUETZENLISTE
// Blaettert automatisch um 15 Eintraege weiter (Intervall: config.json, anzeige.torlisteBlaetternSekunden) und blendet sich nach der
// letzten Seite selbst aus.

let allPlayers = [];
let pagedPlayers = [];
let currentPageTOR = 0;
let torAutoInterval = null;

const PAGE_SIZE_TOR = 15;

function startTorAutoplay() {
    stopTorAutoplay();
    currentPageTOR = 0;
    renderPageTOR();
    torAutoInterval = setInterval(nextTorPage, AppState.settings.torDelayMs);
}

function stopTorAutoplay() {
    clearInterval(torAutoInterval);
    torAutoInterval = null;
}

function nextTorPage() {
    if (currentPageTOR >= pagedPlayers.length - 1) {
        // Letzte Seite gezeigt: Grafik fuer alle Seiten ausblenden (Steuerung zeigt dann "AUS").
        sendPatch({ graphics: { tor: false } });
        return;
    }
    animatePageFade(".anim-item-tor", function () {
        currentPageTOR++;
        renderPageTOR();
    });
}

function initTorListe() {
    const teamLookup = new Map();
    AppState.teams.forEach(function (t) {
        teamLookup.set(t.teamname, t);
    });

    // Spieler ohne bekanntes Team werden mit neutraler Farbe trotzdem angezeigt.
    allPlayers = AppState.players.map(function (p) {
        const team = teamLookup.get(p.Mannschaftsname);
        return {
            spielername: p.Spielername,
            teamname: p.Mannschaftsname,
            toranzahl: Number(p.Toranzahl) || 0,
            organisation: team ? team.organisation : null
        };
    });

    allPlayers = sortByKey(allPlayers, "toranzahl", "desc");
    assignRanks(allPlayers);

    pagedPlayers = [];
    for (let i = 0; i < allPlayers.length; i += PAGE_SIZE_TOR) {
        pagedPlayers.push(allPlayers.slice(i, i + PAGE_SIZE_TOR));
    }
    if (currentPageTOR > pagedPlayers.length - 1) {
        currentPageTOR = 0;
    }
    renderPageTOR();
}

function assignRanks(players) {
    let lastGoals = null;
    let lastRank = 0;
    players.forEach(function (player, index) {
        if (player.toranzahl === lastGoals) {
            player.rank = lastRank;
        } else {
            player.rank = index + 1;
            lastRank = player.rank;
            lastGoals = player.toranzahl;
        }
    });
}

// Gemeinsame Ueberblendung fuer Torliste und Credits.
function animatePageFade(itemSelector, callback) {
    const items = document.querySelectorAll(itemSelector + "[class*=\"group\"]:not(.group0)");
    items.forEach(function (el) {
        el.classList.add("fade");
    });
    setTimeout(callback, 300);
    setTimeout(function () {
        items.forEach(function (el) {
            el.classList.remove("fade");
        });
    }, 650);
}

function renderPageTOR() {
    const wrapper = document.querySelector(".anim-wrapper-tor");
    const page = pagedPlayers[currentPageTOR] || [];
    if (!wrapper) {
        return;
    }

    let index = 0;
    wrapper.querySelectorAll("tr").forEach(function (row) {
        const rank = row.querySelector(".circle");
        const cells = row.querySelectorAll(".anim-item-tor:not(.group0) .ellipse");
        const goals = row.querySelector(".torpoints-width .ellipse");

        if (!rank || cells.length < 2 || !goals) {
            return;
        }

        const player = page[index];
        index++;

        const visible = Boolean(player);
        setVisible(rank, visible);
        cells.forEach(function (c) {
            setVisible(c, visible);
        });
        setVisible(goals, visible);

        if (!visible) {
            return;
        }

        setCircleClass(rank, orgCircleClass(player.organisation));
        setBallClass(cells[0], player.organisation, "right");
        setBallClass(cells[1], player.organisation, "right");
        setText(rank, player.rank);
        setText(cells[0], player.spielername);
        setText(cells[1], player.teamname);
        setText(goals, player.toranzahl);
    });
}
