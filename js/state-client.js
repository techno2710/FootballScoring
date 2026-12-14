// STATE-CLIENT
// Verbindung zum Steuerserver (server/server.py). Empfaengt den Steuerzustand per
// Server-Sent Events und sendet Aenderungen als JSON-Patch.
//
// Rolle der Seite (fuer die Verbindungsanzeige in der Steuerung):
//   overlay.html            -> "overlay"  (OBS)
//   overlay.html?preview=1  -> "preview"  (Vorschau in control.html)
//   control.html            -> "control"

const Control = {
    state: null,
    instance: "",
    version: 0,
    clients: { overlay: 0, preview: 0, control: 0 },
    connected: false,
    serverOffsetMs: 0,
    lastMessageAt: 0
};

let eventSource = null;

function serverNow() {
    return Date.now() + Control.serverOffsetMs;
}

// Verbleibende Spielzeit in Sekunden (Bruchteile moeglich).
function timerRemainingSeconds() {
    const base = AppState.settings.matchSeconds;
    if (!Control.state) {
        return base;
    }
    const timer = Control.state.timer;
    if (timer.remaining === null || timer.remaining === undefined) {
        return base;
    }
    if (!timer.running) {
        return timer.remaining;
    }
    const elapsed = (serverNow() - timer.reference) / 1000;
    return Math.max(0, timer.remaining - elapsed);
}

// Anzeige wie bei einer Stoppuhr: 08:00 bis zur ersten vollen Sekunde, dann 07:59 ...
function timerDisplayText() {
    return formatTime(Math.ceil(timerRemainingSeconds() - 0.001));
}

function isTimerRunning() {
    return Boolean(Control.state && Control.state.timer.running);
}

function applyServerMessage(message) {
    if (!message || !message.state) {
        return;
    }
    if (typeof message.serverTime === "number") {
        Control.serverOffsetMs = message.serverTime - Date.now();
    }
    Control.clients = message.clients || Control.clients;
    Control.lastMessageAt = Date.now();

    // Aeltere Nachrichten derselben Serverinstanz (z. B. ein spaet eintreffendes Event)
    // ignorieren. Nach einem Serverneustart (neue Kennung) immer uebernehmen.
    const sameInstance = (message.instance === Control.instance);
    if (sameInstance && message.version < Control.version) {
        Page.onConnectionChanged();
        return;
    }

    const previous = Control.state;
    Control.state = message.state;
    Control.instance = message.instance;
    Control.version = message.version;

    AppState.gameIndex = message.state.gameIndex;
    AppState.mode = message.state.mode;
    AppState.manualInfoText = message.state.manualInfoText || "";

    Page.onStateChanged(previous, message.state);
    Page.onConnectionChanged();
}

function connectState(role) {
    if (eventSource) {
        eventSource.close();
    }
    eventSource = new EventSource("api/events?role=" + encodeURIComponent(role));

    eventSource.addEventListener("state", function (event) {
        let message = null;
        try {
            message = JSON.parse(event.data);
        } catch (err) {
            console.error("Ungueltige Servernachricht", err);
            return;
        }
        Control.connected = true;
        applyServerMessage(message);
    });

    eventSource.addEventListener("open", function () {
        Control.connected = true;
        Page.onConnectionChanged();
    });

    // EventSource verbindet sich nach einem Fehler selbststaendig neu.
    eventSource.addEventListener("error", function () {
        Control.connected = false;
        Page.onConnectionChanged();
    });
}

// Sendet einen Teil-Zustand an den Server. Die Antwort enthaelt den neuen Gesamtzustand
// und wird sofort uebernommen.
async function sendPatch(patch) {
    try {
        const response = await fetch("api/patch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
            cache: "no-store"
        });
        if (!response.ok) {
            throw new Error("HTTP " + response.status);
        }
        applyServerMessage(await response.json());
        return true;
    } catch (err) {
        console.error("Patch fehlgeschlagen:", err);
        Control.connected = false;
        Page.onConnectionChanged();
        return false;
    }
}
