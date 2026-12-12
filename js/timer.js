// TIMER
// Countdown. Der Startwert kommt aus config.json (spiel.spielzeitSekunden) und wird nur
// uebernommen, solange der Timer nicht laeuft.

let startSeconds = 0;
let seconds = 0;
let countdownTimer = null;

function formatTime(totalSeconds) {
    const min = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
    const sec = String(totalSeconds % 60).padStart(2, "0");
    return min + ":" + sec;
}

function updateTimeDisplay() {
    const text = formatTime(seconds);
    setText(byId("time"), text);
    setText(byId("out-timer"), text);

    const panelTimer = byId("out-timer");
    if (panelTimer) {
        panelTimer.classList.toggle("is-running", countdownTimer !== null);
        panelTimer.classList.toggle("is-expired", seconds === 0 && startSeconds > 0);
    }
}

function applyStartTime(value) {
    if (countdownTimer !== null || value === startSeconds) {
        return;
    }
    const wasAtStart = (seconds === startSeconds);
    startSeconds = value;
    if (wasAtStart) {
        seconds = startSeconds;
    }
    updateTimeDisplay();
}

function startTimer() {
    if (countdownTimer !== null || seconds <= 0) {
        return;
    }
    countdownTimer = setInterval(function () {
        if (seconds <= 0) {
            stopTimer();
            return;
        }
        seconds--;
        updateTimeDisplay();
    }, 1000);
    updateTimeDisplay();
}

function stopTimer() {
    clearInterval(countdownTimer);
    countdownTimer = null;
    updateTimeDisplay();
}

function resetTimer() {
    stopTimer();
    seconds = startSeconds;
    updateTimeDisplay();
}

function adjustTimer(delta) {
    seconds = Math.max(0, seconds + delta);
    updateTimeDisplay();
}

document.addEventListener("DOMContentLoaded", function () {
    onClick("startBtn", function () {
        startTimer();
    });
    onClick("stopBtn", function () {
        stopTimer();
    });
    onClick("resetBtn", function () {
        resetTimer();
    });
    onClick("timerMinus", function () {
        adjustTimer(-60);
    });
    onClick("timerPlus", function () {
        adjustTimer(60);
    });
    updateTimeDisplay();
});
