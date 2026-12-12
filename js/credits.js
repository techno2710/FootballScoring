// CREDITS
// Liest controls/table-credits.csv (name, gruppe, organisation), sortiert nach Gruppe und
// blaettert automatisch. Inhalte werden per DOM erzeugt statt per innerHTML, damit
// Sonderzeichen in der CSV kein HTML einschleusen koennen.

let allCredits = [];
let pagedCredits = [];
let currentPageCRE = 0;
let creAutoInterval = null;

const PAGE_SIZE_CRE = 14;
const CRE_AUTO_DELAY = 10000;

function startCREAutoplay() {
    stopCREAutoplay();
    currentPageCRE = 0;
    renderPageCRE();
    creAutoInterval = setInterval(nextCREPage, CRE_AUTO_DELAY);
}

function stopCREAutoplay() {
    clearInterval(creAutoInterval);
    creAutoInterval = null;
}

function nextCREPage() {
    if (currentPageCRE >= pagedCredits.length - 1) {
        setGraphic("credits", false);
        return;
    }
    animatePageFade(".anim-item-credits", function () {
        currentPageCRE++;
        renderPageCRE();
    });
}

function initCREListe() {
    allCredits = sortByKey(AppState.credits, "gruppe", "asc");
    pagedCredits = [];
    for (let i = 0; i < allCredits.length; i += PAGE_SIZE_CRE) {
        pagedCredits.push(allCredits.slice(i, i + PAGE_SIZE_CRE));
    }
    if (currentPageCRE > pagedCredits.length - 1) {
        currentPageCRE = 0;
    }
    renderPageCRE();
}

function renderPageCRE() {
    const wrapper = document.querySelector(".anim-wrapper-credits");
    const page = pagedCredits[currentPageCRE] || [];
    if (!wrapper) {
        return;
    }

    let dataIndex = 0;
    wrapper.querySelectorAll("tr").forEach(function (row) {
        const circle = row.querySelector(".circle");
        const ellipse = row.querySelector(".ellipse");
        // Die Titelzeile hat keinen Kreis und wird hier uebersprungen.
        if (!circle || !ellipse) {
            return;
        }

        const person = page[dataIndex];
        dataIndex++;

        setVisible(circle, Boolean(person));
        setVisible(ellipse, Boolean(person));

        if (!person) {
            ellipse.textContent = "";
            return;
        }

        const nameNode = document.createTextNode(person.name + " | ");
        const groupNode = document.createElement("span");
        groupNode.className = "bold";
        groupNode.textContent = person.gruppe;
        ellipse.replaceChildren(nameNode, groupNode);

        setCircleClass(circle, orgCircleClass(person.organisation));
        setBallClass(ellipse, person.organisation, "right");
    });
}
