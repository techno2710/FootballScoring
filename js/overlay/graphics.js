// GRAPHICS (Overlay)
// Setzt die Einblendungen aus dem Serverzustand (Control.state.graphics) um. Welche Grafik
// sichtbar ist, entscheidet ausschliesslich die Steuerung; das Overlay zeigt nur an.

// Hooks beim Ein-/Ausblenden (automatisches Blaettern von Torliste und Credits).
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

function isGraphicShown(key) {
    const element = graphicElement(key);
    if (!element) {
        return false;
    }
    return element.classList.contains(GRAPHICS[key].activeClass);
}

function showGraphic(key, visible) {
    const config = GRAPHICS[key];
    const element = graphicElement(key);
    if (!config || !element || isGraphicShown(key) === visible) {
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
        if (visible) {
            hooks.show();
        } else {
            hooks.hide();
        }
    }
}

function applyGraphics(graphicsState) {
    Object.keys(GRAPHICS).forEach(function (key) {
        showGraphic(key, Boolean(graphicsState[key]));
    });
}

function renderInfoText() {
    setText(byId("infoEllipse"), currentInfoText());
}

function renderTop3() {
    if (!Control.state) {
        return;
    }
    [1, 2, 3].forEach(function (place) {
        setText(byId("top" + place + "-out"), Control.state.top3[place - 1]);
    });
}

function renderTimer() {
    setText(byId("time"), timerDisplayText());
}
