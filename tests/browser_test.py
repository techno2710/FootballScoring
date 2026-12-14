"""
Browser-Funktionstest fuer Overlay (overlay.html) und Steuerung (control.html).

Laeuft gegen eine Kopie des Projekts mit eigenem Server, aendert also weder data/ noch
config.json noch den gespeicherten Steuerzustand. Overlay und Steuerung laufen in getrennten
Browserkontexten (wie OBS und Chrome), kommunizieren also nur ueber den Server.

Einmalige Einrichtung:
    python3 -m pip install playwright pandas
    python3 -m playwright install chromium

Ausfuehren im Projektordner:
    python3 tests/browser_test.py            (Windows: py -3 tests\\browser_test.py)
    python3 tests/browser_test.py --shots ordner   (zusaetzlich Screenshots speichern)

Optional: Umgebungsvariable CHROME_PATH auf ein installiertes Chrome/Chromium setzen.
"""

import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

PROJECT_DIR = Path(__file__).resolve().parent.parent
GRAPHIC_KEYS = ["scorebug", "endstand", "info", "elfmeter", "coming", "groups",
                "groupsPoints", "tree", "tor", "credits", "top3"]


class Results:

    def __init__(self):
        self.items = []

    def check(self, name, condition, detail=""):
        self.items.append((name, bool(condition), str(detail)))
        marker = "PASS" if condition else "FAIL"
        suffix = "" if condition else "  -> " + str(detail)
        print(f"{marker} {name}{suffix}", flush=True)


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def copy_project(target):
    def ignore(directory, names):
        skipped = {".git", ".venv", "__pycache__", "tests"}
        return [n for n in names if n in skipped or n == "control-state.json"]
    shutil.copytree(PROJECT_DIR, target, ignore=ignore)


class ServerProcess:

    def __init__(self, root, port, state_file):
        self.root = root
        self.port = port
        self.state_file = state_file
        self.process = None

    def start(self):
        self.process = subprocess.Popen(
            [sys.executable, str(self.root / "server" / "server.py"),
             "--port", str(self.port), "--state-file", str(self.state_file)],
            stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT
        )
        deadline = time.time() + 10
        while time.time() < deadline:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/state", timeout=1)
                return
            except OSError:
                time.sleep(0.2)
        raise RuntimeError("Server startet nicht")

    def stop(self):
        if self.process:
            self.process.terminate()
            self.process.wait(timeout=10)
            self.process = None

    def state(self):
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/state", timeout=2) as response:
            return json.load(response)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--shots", default="")
    args = parser.parse_args()
    shots = Path(args.shots) if args.shots else None
    if shots:
        shots.mkdir(parents=True, exist_ok=True)

    results = Results()
    check = results.check

    tmp = Path(tempfile.mkdtemp(prefix="footballscoring-test-"))
    root = tmp / "projekt"
    copy_project(root)
    data = root / "data"
    games_file = data / "table-games.csv"
    teams_file = data / "table-teams.csv"
    config_file = root / "config.json"
    base_games = games_file.read_text(encoding="utf-8").strip().splitlines()
    base_teams = teams_file.read_text(encoding="utf-8")

    config = json.loads(config_file.read_text(encoding="utf-8"))
    config["anzeige"]["torlisteBlaetternSekunden"] = 1
    config_file.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
    base_config = config_file.read_text(encoding="utf-8")

    def write_games(extra):
        games_file.write_text("\n".join(base_games + extra) + "\n", encoding="utf-8")

    write_games(["Fc Haramball,FC Antibvb,2,1,V", "Falken United,Antikicker,0,3,V"])

    port = free_port()
    server = ServerProcess(root, port, tmp / "state.json")
    server.start()
    base = f"http://127.0.0.1:{port}"
    errors = []
    # Waehrend der Test absichtlich Server oder Dateien entfernt, sind Netzwerkfehler erwartet.
    fault_phase = {"active": False}
    expected_fault_markers = ("ERR_CONNECTION_REFUSED", "Failed to fetch", "404", "Patch fehlgeschlagen", "Syntaxfehler")

    try:
        with sync_playwright() as pw:
            launch = {"args": ["--no-sandbox"]}
            if os.environ.get("CHROME_PATH"):
                launch["executable_path"] = os.environ["CHROME_PATH"]
            browser = pw.chromium.launch(**launch)

            # Getrennte Kontexte = getrennte Browser (kein gemeinsamer Speicher, wie OBS/Chrome).
            obs = browser.new_context(viewport={"width": 1920, "height": 1080}).new_page()
            ctl = browser.new_context(viewport={"width": 1920, "height": 1080}).new_page()
            ctl2 = browser.new_context(viewport={"width": 1024, "height": 768}).new_page()

            def watch_errors(page, label):
                def is_expected(text):
                    if not fault_phase["active"]:
                        return False
                    return any(marker in text for marker in expected_fault_markers)

                def on_page_error(error):
                    if not is_expected(str(error)):
                        errors.append(f"{label}: {error}")

                def on_console(message):
                    if message.type == "error" and not is_expected(message.text):
                        errors.append(f"{label}: {message.text}")

                page.on("pageerror", on_page_error)
                page.on("console", on_console)

            for label, page in (("overlay", obs), ("steuerung", ctl), ("steuerung2", ctl2)):
                watch_errors(page, label)

            obs.goto(base + "/overlay.html")
            ctl.goto(base + "/control.html")
            ctl2.goto(base + "/control.html")
            ctl.wait_for_timeout(2500)

            def cls(page, selector):
                return page.evaluate("function (s) { return document.querySelector(s).className; }", selector)

            def txt(page, selector):
                return page.evaluate("function (s) { return document.querySelector(s).textContent.trim(); }", selector)

            def painted(page, selector):
                # Prueft die tatsaechlich angezeigte Farbe, nicht nur die Klasse: eine falsche
                # Reihenfolge der Stylesheets laesst sonst graue Kreise unbemerkt durch.
                return "linear-gradient" in page.evaluate(
                    "function (s) { return getComputedStyle(document.querySelector(s)).backgroundImage; }", selector)

            def chip(page, name):
                return cls(page, "#chip-" + name)

            def wait(ms=700):
                ctl.wait_for_timeout(ms)

            # Grundzustand: alles aus
            ctl.click("#hide-all")
            wait()

            # --- Verbindung -------------------------------------------------
            check("Steuerung: Server verbunden", "is-ok" in chip(ctl, "server"), chip(ctl, "server"))
            check("Steuerung: genau ein Overlay verbunden (Vorschau zaehlt nicht)", txt(ctl, "#chip-overlay") == "Overlay", txt(ctl, "#chip-overlay"))
            clients = server.state()["clients"]
            # Beide Steuerungen sind breiter als 900 px und laden daher je eine Vorschau.
            check("Server: Rollen gezaehlt", clients["overlay"] == 1 and clients["control"] == 2 and clients["preview"] == 2, clients)
            check("Steuerung: Daten geladen", "is-ok" in chip(ctl, "data"), ctl.evaluate("document.getElementById('chip-data').title"))
            if shots:
                ctl.screenshot(path=str(shots / "steuerung_1920.png"))

            # --- Einblendungen ----------------------------------------------
            ctl.click("[data-graphic=endstand]")
            wait(1500)
            check("Overlay: Endstand eingeblendet", "active" in cls(obs, "#animEndstand"))
            check("Overlay: Endstand-Kreise farbig angezeigt", painted(obs, "#scoreAEndstand") and painted(obs, "#scoreBEndstand"))
            check("Steuerung: Spielstand-Kreise farbig angezeigt", painted(ctl, "#out-points-A") and painted(ctl, "#out-points-B"))
            centers = obs.evaluate("""function () { return ['scoreAEndstand','teamAEndstand','teamBEndstand','scoreBEndstand'].map(
                function (i) { var r = document.getElementById(i).getBoundingClientRect(); return r.top + r.height / 2; }); }""")
            check("Overlay: Endstand-Elemente auf einer Hoehe", max(centers) - min(centers) < 0.5, centers)
            check("Steuerung 1: Endstand-Button LIVE", "is-live" in cls(ctl, "[data-graphic=endstand]"))
            check("Steuerung 2 (anderer Browser) sieht ebenfalls LIVE", "is-live" in cls(ctl2, "[data-graphic=endstand]"))
            if shots:
                obs.screenshot(path=str(shots / "overlay_endstand.png"), clip={"x": 560, "y": 880, "width": 800, "height": 200})

            ctl2.click("[data-graphic=info]")
            wait()
            check("Ausschluss: Info aus Steuerung 2 blendet Endstand aus", "active" not in cls(obs, "#animEndstand") and "active" in cls(obs, "#animInfographic"))
            check("Steuerung 1 zeigt Endstand wieder AUS", "is-live" not in cls(ctl, "[data-graphic=endstand]"))
            ctl.click("[data-graphic=scorebug]")
            wait()
            check("Scorebug unabhaengig von unteren Grafiken", "active" in cls(obs, "#animScorebug") and "active" in cls(obs, "#animInfographic"))
            ctl.click("#hide-all")
            wait()
            check("Alles aus", obs.evaluate("function () { return document.querySelectorAll('.viewer_view [class*=active]').length; }") == 0)

            # --- Turnierbaum ------------------------------------------------
            ctl.click("[data-graphic=tree]")
            wait(1500)
            check("Baum: v1A Name", txt(obs, "#v1AT .ellipse") == "Fc Haramball")
            check("Baum: v1A Farbe bei teilweise gefuelltem Baum", "gradient-orange" in cls(obs, "#v1AO"), cls(obs, "#v1AO"))
            check("Baum: v1A Farbverlauf wird tatsaechlich angezeigt", painted(obs, "#v1AO"))
            check("Baum: v3A Platzhalter", txt(obs, "#v3AT .ellipse") == "???")
            write_games(["Fc Haramball,FC Antibvb,2,1,V", "Falken United,Antikicker,0,3,V",
                         "Pink Panther's,SK Lation,1,1,V", "Bracelona U23,Fc Haramball,0,0,H"])
            wait(2500)
            check("Baum: Live-Update v3A", txt(obs, "#v3AT .ellipse") == "Pink Panther's")
            check("Baum: Live-Update h1B mit Farbe", txt(obs, "#h1BT .ellipse") == "Fc Haramball" and "gradient-orange" in cls(obs, "#h1BO"))
            if shots:
                obs.screenshot(path=str(shots / "overlay_turnierbaum.png"))
            ctl.click("#hide-all")

            # --- Gruppen -----------------------------------------------------
            teams_file.write_text(base_teams.replace("Fc Haramball,E,0,HAK,Q", "Fc Haramball,E,0,HAK,NQ"), encoding="utf-8")
            wait(6000)
            red_on = obs.evaluate("function () { return document.querySelectorAll('.anim-wrapper-groups-points .gradient-red').length; }")
            teams_file.write_text(base_teams.replace("Fc Haramball,E,0,HAK,Q", "Fc Haramball,E,0,HAK,"), encoding="utf-8")
            wait(6000)
            red_off = obs.evaluate("function () { return document.querySelectorAll('.anim-wrapper-groups-points .gradient-red').length; }")
            expected = base_teams.count(",NQ")
            check("Gruppen: NQ wird rot", red_on == expected + 1, red_on)
            check("Gruppen: Rot verschwindet wieder", red_off == expected, red_off)
            teams_file.write_text(base_teams, encoding="utf-8")

            # --- Elfmeter ----------------------------------------------------
            ctl.click("[data-pen=A1]")
            wait(300)
            first = cls(obs, "#circleA1")
            ctl.click("[data-pen=A1]")
            wait(300)
            second = cls(obs, "#circleA1")
            ctl.click("[data-pen=A1]")
            wait(300)
            third = cls(obs, "#circleA1")
            check("Elfmeter: 1. Tipp = Treffer (Teamfarbe)", any(c in first for c in ("gradient-blue", "gradient-orange", "gradient-borange")), first)
            check("Elfmeter: 2. Tipp = Fehlschuss (rot)", "gradient-red" in second, second)
            check("Elfmeter: 3. Tipp = offen", "gradient" not in third, third)
            for _ in range(3):
                ctl.click("[data-pen=B2]")
            wait(400)
            check("Elfmeter: schnelle Tipps gehen nicht verloren", server.state()["state"]["penalties"]["B"][1] == 0)
            ctl.click("[data-pen=B2]")
            ctl.click("#EBonusStart")
            ctl.click("#EBonusA")
            ctl.click("#EBonusA")
            ctl.click("#EBonusAminus")
            wait(500)
            check("Elfmeter: Bonus A = +1 im Overlay", txt(obs, "#circleAB") == "+1")

            # --- Modus -------------------------------------------------------
            ctl.click("[data-mode='2']")
            wait(500)
            check("Modus Gold: Scorebug-Kreis im Overlay", "gradient-gold" in cls(obs, "#scoreA"))
            check("Modus Gold: Elfmeter-Treffer gold", "gradient-gold" in cls(obs, "#circleB2"))
            check("Modus Gold: Gold auch tatsaechlich angezeigt", painted(obs, "#scoreA") and painted(obs, "#circleB2"))
            ctl.click("[data-mode='0']")
            wait(500)
            check("Modus regulaer: Teamfarbe zurueck", "gradient-gold" not in cls(obs, "#scoreA"))
            ctl.click("#EBonusR")

            # --- Elfmeter: Schussanzahl 3 bis 7 ---------------------------------
            LABEL_OVERFLOW = """function () {
                var overflowing = [];
                document.querySelectorAll('#pen-grid .pen-state, #pen-grid .pen-state-short').forEach(function (label) {
                    if (label.offsetParent !== null && label.scrollWidth > label.clientWidth + 1) {
                        overflowing.push(label.parentElement.dataset.pen + ':' + label.textContent);
                    }
                });
                return overflowing;
            }"""
            PEN_GEOMETRY = """function () {
                function info(id) {
                    var el = document.getElementById(id);
                    var cs = getComputedStyle(el);
                    var r = el.getBoundingClientRect();
                    return { shown: cs.display !== 'none', cx: r.left + r.width / 2, top: Math.round(r.top),
                             delay: parseFloat(cs.transitionDelay), opacity: parseFloat(cs.opacity) };
                }
                var result = { A: [], B: [] };
                for (var i = 1; i <= 7; i++) {
                    result.A.push(info('circleA' + i));
                    result.B.push(info('circleB' + i));
                }
                result.bonusA = info('circleAB');
                result.bonusB = info('circleBB');
                result.nameA = info('elfmeterA');
                return result;
            }"""
            def api_patch(body):
                request = urllib.request.Request(base + "/api/patch", data=json.dumps(body).encode(), method="POST")
                urllib.request.urlopen(request)

            # Bonus eindeutig einschalten (nicht umschalten: er kann aus frueheren Schritten an sein).
            # Treffer und Fehlschuss setzen: "Fehlschuss" ist die laengste Beschriftung.
            api_patch({"penalties": {"bonusVisible": True, "A": [1, 2, 0, 0, 0, 0, 0], "B": [2, 1, 0, 0, 0, 0, 0]}})
            ctl.click("[data-graphic=elfmeter]")
            wait(400)
            for _ in range(2):
                ctl.click("#pen-count-minus")
                wait(250)
            check("Schussanzahl: Minus bei 3 gesperrt", ctl.evaluate("function () { return document.getElementById('pen-count-minus').disabled; }"))
            for count in range(3, 8):
                if count > 3:
                    ctl.click("#pen-count-plus")
                ctl.wait_for_timeout(1500)
                buttons = ctl.evaluate("function () { return document.querySelectorAll('#pen-grid [data-pen^=A]').length; }")
                geo = obs.evaluate(PEN_GEOMETRY)
                shown_a = [c for c in geo["A"] if c["shown"]]
                shown_b = [c for c in geo["B"] if c["shown"]]
                label = f"Elfmeter {count} Schuss"
                check(f"{label}: Steuerung zeigt {count} Buttons je Team und die Anzahl",
                      buttons == count and txt(ctl, "#pen-count") == str(count), (buttons, txt(ctl, "#pen-count")))
                check(f"{label}: Overlay zeigt genau {count} Kreise je Team, Rest ohne Platzbedarf",
                      all(c["shown"] == (i < count) for i, c in enumerate(geo["A"]))
                      and all(c["shown"] == (i < count) for i, c in enumerate(geo["B"])), (len(shown_a), len(shown_b)))
                mirrored = all(abs(geo["A"][i]["cx"] + geo["B"][i]["cx"] - 1920) < 1 for i in range(count))
                bonus_mirrored = abs(geo["bonusA"]["cx"] + geo["bonusB"]["cx"] - 1920) < 1
                check(f"{label}: spiegelsymmetrisch zur Bildmitte (inkl. Bonus)", mirrored and bonus_mirrored,
                      [(round(geo["A"][i]["cx"]), round(geo["B"][i]["cx"])) for i in range(count)])
                steps = [round(geo["B"][i + 1]["cx"] - geo["B"][i]["cx"], 1) for i in range(count - 1)]
                steps.append(round(geo["bonusB"]["cx"] - geo["B"][count - 1]["cx"], 1))
                check(f"{label}: lueckenlos, gleicher Abstand bis zum Bonus", len(set(steps)) == 1, steps)
                delays = [round(geo["A"][i]["delay"], 2) for i in range(count)]
                expected_delays = [round(i * 0.1, 2) for i in range(count)]
                check(f"{label}: Animation gestaffelt von innen nach aussen", delays == expected_delays, delays)
                check(f"{label}: Namen mit letztem Schuss, Bonus direkt danach",
                      round(geo["nameA"]["delay"], 2) == round((count - 1) * 0.1, 2)
                      and round(geo["bonusA"]["delay"], 2) == round(count * 0.1, 2),
                      (geo["nameA"]["delay"], geo["bonusA"]["delay"]))
                tops = set(c["top"] for c in shown_a + shown_b) | {geo["bonusA"]["top"], geo["bonusB"]["top"]}
                opaque = all(c["opacity"] == 1 for c in shown_a + shown_b)
                check(f"{label}: nach der Animation alle Kreise auf einer Hoehe und sichtbar", len(tops) == 1 and opaque, tops)
                overflow = ctl.evaluate(LABEL_OVERFLOW)
                check(f"{label}: Beschriftungen passen in die Buttons (1920 x 1080)", not overflow, overflow)
                if shots:
                    obs.screenshot(path=str(shots / f"overlay_elfmeter_{count}.png"), clip={"x": 300, "y": 840, "width": 1320, "height": 240})
            check("Schussanzahl: Plus bei 7 gesperrt", ctl.evaluate("function () { return document.getElementById('pen-count-plus').disabled; }"))
            ctl.click("[data-pen=A7]")
            wait(400)
            check("Elfmeter 7 Schuss: Schuss 7 trifft im Overlay", "gradient" in cls(obs, "#circleA7"))
            ctl.click("#pen-count-minus")
            wait(400)
            ctl.click("#pen-count-plus")
            wait(400)
            check("Reduzieren loescht Schuss 7, Erhoehen zeigt ihn wieder offen",
                  server.state()["state"]["penalties"]["A"][6] == 0 and "gradient" not in cls(obs, "#circleA7"))
            ctl.set_viewport_size({"width": 390, "height": 844})
            ctl.wait_for_timeout(500)
            narrow = ctl.evaluate("function () { return Math.min.apply(null, Array.from(document.querySelectorAll('#pen-grid [data-pen]')).map(function (b) { return b.getBoundingClientRect().width; })); }")
            check("Handy, 7 Schuss: Buttons mindestens 40 px breit", narrow >= 40, narrow)
            ctl.click("[data-pen=B1]")
            ctl.click("[data-pen=B1]")
            ctl.wait_for_timeout(400)
            overflow = ctl.evaluate(LABEL_OVERFLOW)
            check("Handy, 7 Schuss: Beschriftungen passen in die Buttons (inkl. Fehlschuss)", not overflow, overflow)
            ctl.set_viewport_size({"width": 1920, "height": 1080})
            ctl.click("#EBonusR")
            wait(500)
            check("Zuruecksetzen: Standardanzahl aus config.json (5), alle offen",
                  txt(ctl, "#pen-count") == "5" and server.state()["state"]["penalties"]["A"] == [0] * 7)
            api_patch({"penalties": {"bonusVisible": False}})
            ctl.click("[data-graphic=elfmeter]")
            wait(400)

            # --- Spielwechsel / Coming up ------------------------------------
            count = ctl.evaluate("function () { return AppState.games.length; }")
            server_patch = {"gameIndex": count - 2}
            req = urllib.request.Request(base + "/api/patch", data=json.dumps(server_patch).encode(), method="POST")
            urllib.request.urlopen(req)
            wait(500)
            ctl.click("#next-game")
            wait(500)
            check("Spielwechsel: letztes Spiel, Weiter gesperrt", ctl.evaluate("function () { return document.getElementById('next-game').disabled; }"))
            check("Coming up: am Ende ausgeblendet", "invisible" in cls(obs, "#comingUp1Ateam"))
            for _ in range(3):
                ctl.click("#prev-game")
                wait(250)
            check("Coming up: nach Zurueck wieder sichtbar", "invisible" not in cls(obs, "#comingUp1Ateam"))
            check("Steuerung und Overlay zeigen dasselbe Spiel", txt(obs, "#teamA") == txt(ctl, "#out-name-A"), (txt(obs, "#teamA"), txt(ctl, "#out-name-A")))

            # --- TOP 3 und Infotext ------------------------------------------
            ctl.fill("#top1-in", "Sieger")
            ctl.fill("#top2-in", "Zweiter")
            wait(900)
            check("TOP 3: Eingabe erscheint im Overlay", txt(obs, "#top1-out") == "Sieger" and txt(obs, "#top2-out") == "Zweiter")
            check("TOP 3: zweite Steuerung uebernimmt Text", ctl2.evaluate("function () { return document.getElementById('top1-in').value; }") == "Sieger")
            ctl.fill("#info-override", "Halbzeitpause")
            wait(900)
            check("Infotext: manueller Text im Overlay", txt(obs, "#infoEllipse") == "Halbzeitpause")
            ctl.click("#info-override-clear")
            wait(600)
            check("Infotext: zurueck auf config.json", txt(obs, "#infoEllipse") == "INFOTEXT HIER EINTRAGEN!", txt(obs, "#infoEllipse"))

            # --- Timer -------------------------------------------------------
            ctl.click("#resetBtn")
            wait(400)
            check("Timer: Reset = Spielzeit aus config.json", txt(obs, "#time") == "08:00", txt(obs, "#time"))
            ctl.click("#startBtn")
            wait(2300)
            t_obs = txt(obs, "#time")
            t_ctl = txt(ctl, "#out-timer")
            check("Timer: laeuft im Overlay", t_obs in ("07:58", "07:57"), t_obs)
            check("Timer: Overlay und Steuerung gleich", t_obs == t_ctl, (t_obs, t_ctl))
            obs.reload()
            obs.wait_for_timeout(2000)
            check("Overlay neu geladen: Timer laeuft weiter", txt(obs, "#time") in ("07:56", "07:55", "07:54"), txt(obs, "#time"))
            ctl.click("#stopBtn")
            ctl.click("#timerPlus")
            wait(500)
            check("Timer: +1 min nach Stopp", txt(obs, "#time") in ("08:56", "08:55", "08:54"), txt(obs, "#time"))
            ctl.click("#resetBtn")

            # --- Persistenz: Overlay-Reload und Serverneustart -----------------
            ctl.click("[data-graphic=scorebug]")
            wait(500)
            obs.reload()
            obs.wait_for_timeout(2000)
            check("Overlay neu geladen: Scorebug bleibt eingeblendet", "active" in cls(obs, "#animScorebug"))
            fault_phase["active"] = True
            server.stop()
            ctl.wait_for_timeout(1500)
            check("Server weg: Steuerung zeigt getrennt und sperrt Bedienung",
                  "is-error" in chip(ctl, "server") and ctl.evaluate("function () { return document.body.classList.contains('offline'); }"))
            server.start()
            ctl.wait_for_timeout(6000)
            fault_phase["active"] = False
            check("Server neu gestartet: Steuerung wieder verbunden", "is-ok" in chip(ctl, "server"), txt(ctl, "#chip-server"))
            check("Server neu gestartet: Zustand wiederhergestellt", "is-live" in cls(ctl, "[data-graphic=scorebug]"))
            ctl.click("[data-graphic=endstand]")
            wait(800)
            check("Nach Neustart: neue Aenderungen kommen im Overlay an", "active" in cls(obs, "#animEndstand"))
            ctl.click("#hide-all")

            # --- Torliste blendet sich am Ende selbst aus ----------------------
            ctl.click("[data-graphic=tor]")
            wait(500)
            pages = obs.evaluate("function () { return pagedPlayers.length; }")
            ctl.wait_for_timeout(int(pages * 1000 + 3000))
            check("Torliste: nach letzter Seite automatisch aus", "active-tor" not in cls(obs, ".anim-wrapper-tor"))
            check("Torliste: Steuerung zeigt danach AUS", "is-live" not in cls(ctl, "[data-graphic=tor]"))

            # --- Credits --------------------------------------------------------
            ctl.click("[data-graphic=credits]")
            wait(1500)
            visible = obs.evaluate("""function () { return Array.from(document.querySelectorAll('.anim-wrapper-credits .anim-item-credits:not(.group0) .ellipse'))
                .filter(function (e) { return !e.classList.contains('invisible'); }).length; }""")
            check("Credits: 14 Eintraege auf Seite 1", visible == 14, visible)
            ctl.click("#hide-all")

            # --- config.json ----------------------------------------------------
            fault_phase["active"] = True
            config_file.write_text(base_config.replace('"infotext"', 'infotext"', 1), encoding="utf-8")
            wait(2500)
            check("config.json Syntaxfehler: Daten-Status rot mit Zeile", "is-error" in chip(ctl, "data") and "Zeile" in txt(ctl, "#status-line"), txt(ctl, "#status-line"))
            config_file.write_text(base_config.replace('"teams": "', '"teams": "C:\\Users\\Max\\turnier\\teams.csv", "teams_alt": "', 1), encoding="utf-8")
            wait(2500)
            fault_phase["active"] = False
            check("config.json mit Windows-Pfad in einfachen Backslashes gueltig", "is-ok" in chip(ctl, "data"), txt(ctl, "#status-line"))
            config_file.write_text(base_config, encoding="utf-8")

            # --- Datenfehler ----------------------------------------------------
            games_file.write_text('teamnameA,teamnameB,punkteA,punkteB,modus\r\n"Team, mit Komma",Fc Haramball,1,0,G\r\n', encoding="utf-8")
            wait(2500)
            check("CSV: Feld mit Komma", txt(obs, "#teamA") == "Team, mit Komma", txt(obs, "#teamA"))
            fault_phase["active"] = True
            games_file.unlink()
            wait(2000)
            # Ueber mehr als einen Stammdaten-Durchlauf (alle 5 s) beobachten: die Anzeige darf
            # zwischendurch nicht gruen werden.
            samples = []
            for _ in range(14):
                samples.append("is-error" in chip(ctl, "data"))
                ctl.wait_for_timeout(500)
            check("Fehlende Spieldatei: Daten-Status bleibt 7 s durchgehend rot", all(samples), samples)
            write_games([])
            wait(2000)
            fault_phase["active"] = False

            # --- Responsive -------------------------------------------------------
            for width, height in ((1920, 1080), (1024, 768), (390, 844)):
                ctl.set_viewport_size({"width": width, "height": height})
                ctl.wait_for_timeout(500)
                overflow = ctl.evaluate("function () { return document.documentElement.scrollWidth; }")
                check(f"Steuerung {width}x{height}: kein horizontales Scrollen", overflow <= width, overflow)
                if width == 1920:
                    page_height = ctl.evaluate("function () { return document.documentElement.scrollHeight; }")
                    check("Steuerung 1920x1080: alles ohne Scrollen sichtbar", page_height <= 1080, page_height)
                if shots:
                    ctl.screenshot(path=str(shots / f"steuerung_{width}.png"), full_page=True)

            check("Keine JavaScript-Fehler", len(errors) == 0, "; ".join(errors[:5]))
            browser.close()
    finally:
        server.stop()
        shutil.rmtree(tmp, ignore_errors=True)

    passed = sum(1 for item in results.items if item[1])
    print(f"\n{passed}/{len(results.items)} bestanden")
    sys.exit(0 if passed == len(results.items) else 1)


if __name__ == "__main__":
    main()
