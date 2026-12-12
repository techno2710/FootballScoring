// GRAPHICS
// Zentrale Verwaltung aller Einblendungen. Jede Grafik hat einen Wrapper, eine CSS-Klasse
// fuer den aktiven Zustand und optional einen "Slot". Grafiken im selben Slot ueberlagern
// sich raeumlich; beim Einblenden einer Grafik werden die anderen des Slots ausgeblendet.

const GRAPHICS = {
    scorebug:     { selector: "#animScorebug",               activeClass: "active",               slot: null,    stagger: ".anim-item-scorebug" },
    endstand:     { selector: "#animEndstand",               activeClass: "active",               slot: "lower", stagger: ".anim-item-endstand" },
    info:         { selector: "#animInfographic",            activeClass: "active",               slot: "lower", stagger: ".anim-item-infographic" },
    elfmeter:     { selector: "#animElfmeter",               activeClass: "active",               slot: "lower", stagger: null },
    coming:       { selector: ".anim-wrapper-coming",        activeClass: "active-coming",        slot: "full",  stagger: null },
    groups:       { selector: ".anim-wrapper-groups",        activeClass: "active-groups",        slot: "full",  stagger: null },
    groupsPoints: { selector: ".anim-wrapper-groups-points", activeClass: "active-groups-points", slot: "full",  stagger: null },
    tree:         { selector: ".anim-wrapper-turnierbaum",   activeClass: "active-turnierbaum",   slot: "full",  stagger: null },
    tor:          { selector: ".anim-wrapper-tor",           activeClass: "active-tor",           slot: "full",  stagger: null },
    credits:      { selector: ".anim-wrapper-credits",       activeClass: "active-credits",       slot: "full",  stagger: null },
    top3:         { selector: ".anim-wrapper-top3",          activeClass: "active-top3",          slot: "full",  stagger: null }
};

// Optionale Hooks beim Ein-/Ausblenden (z. B. Autoplay der Torliste).
const GRAPHIC_HOOKS = {
    tor: {
        show: function () {
            startTorAutoplay();
        },
        hide: function () {
            stopTorAutoplay();
        }
    },
    credits: {
        show: function () {
            startCREAutoplay();
        },
        hide: function () {
            stopCREAutoplay();
        }
    }
};

function graphicElement(key) {
    return document.querySelector(GRAPHICS[key].selector);
}

function isGraphicActive(key) {
    const element = graphicElement(key);
    if (!element) {
        return false;
    }
    return element.classList.contains(GRAPHICS[key].activeClass);
}

function setGraphic(key, visible) {
    const config = GRAPHICS[key];
    const element = graphicElement(key);
    if (!config || !element) {
        return;
    }

    if (visible && config.slot) {
        Object.keys(GRAPHICS).forEach(function (other) {
            if (other !== key && GRAPHICS[other].slot === config.slot && isGraphicActive(other)) {
                setGraphic(other, false);
            }
        });
    }

    if (isGraphicActive(key) === visible) {
        return;
    }

    element.classList.toggle(config.activeClass, visible);

    if (config.stagger) {
        element.querySelectorAll(config.stagger).forEach(function (item, index) {
            if (visible) {
                item.style.transitionDelay = (index * 0.15) + "s";
            } else {
                item.style.transitionDelay = "0s";
            }
        });
    }

    const hooks = GRAPHIC_HOOKS[key];
    if (hooks) {
        if (visible && hooks.show) {
            hooks.show();
        }
        if (!visible && hooks.hide) {
            hooks.hide();
        }
    }

    renderPanelGraphics();
}

function toggleGraphic(key) {
    setGraphic(key, !isGraphicActive(key));
}

function hideAllGraphics() {
    Object.keys(GRAPHICS).forEach(function (key) {
        setGraphic(key, false);
    });
}

function renderInfoText() {
    const text = currentInfoText();
    setText(byId("infoEllipse"), text);
    setText(byId("out-infotext"), text);
}

document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-graphic]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            toggleGraphic(btn.dataset.graphic);
        });
    });
    onClick("hide-all", function () {
        hideAllGraphics();
    });
});
