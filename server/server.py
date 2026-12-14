"""
Steuerserver fuer FootballScoring.

Liefert die Seiten aus (overlay.html fuer OBS, control.html fuer die Steuerung) und haelt den
gemeinsamen Steuerzustand (Einblendungen, aktuelles Spiel, Modus, Timer, Elfmeter, TOP 3,
manueller Infotext). Beide Seiten koennen in verschiedenen Browsern laufen (OBS-Browserquelle
und z. B. Chrome), deshalb laeuft die Kommunikation ueber diesen Server:

  GET  /api/state             aktueller Zustand als JSON
  GET  /api/events?role=...   Server-Sent Events: Zustand bei jeder Aenderung (role = overlay,
                              preview oder control, fuer die Verbindungsanzeige)
  POST /api/patch             Teil-Zustand (JSON) einmischen, Antwort = neuer Zustand

Der Zustand wird in data/control-state.json gesichert und beim Start wiederhergestellt,
damit ein Neuladen der OBS-Quelle oder ein Neustart des Servers nichts zuruecksetzt.

Nur Python-Standardbibliothek, keine Installation noetig.
Start:  python3 server/server.py   (Windows: py -3 server\\server.py)
Optionen: --port 8080  --host 127.0.0.1  --state-file <pfad>  --open (Steuerung im Browser oeffnen)
Standardwerte fuer Port und Netzwerkfreigabe kommen aus config.json (Abschnitt "server").
"""

import argparse
import copy
import functools
import http.server
import json
import os
import queue
import socket
import sys
import tempfile
import threading
import time
import urllib.parse
import uuid
import webbrowser
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
PROJECT_DIR = SERVER_DIR.parent
sys.path.insert(0, str(PROJECT_DIR / "sync"))

from sources import lenient_json_loads  # noqa: E402

GRAPHIC_KEYS = [
    "scorebug", "endstand", "info", "elfmeter", "coming", "groups",
    "groupsPoints", "tree", "tor", "credits", "top3"
]

# Elfmeter: einstellbare Schussanzahl je Team; die Arrays haben immer MAX_SHOTS Eintraege.
MIN_SHOTS = 3
MAX_SHOTS = 7
DEFAULT_SHOTS = 5

DEFAULT_STATE = {
    "graphics": {key: False for key in GRAPHIC_KEYS},
    "gameIndex": 0,
    "mode": 0,
    # remaining = None bedeutet: Spielzeit aus config.json verwenden.
    # reference = Serverzeit (ms), zu der "remaining" galt; nur relevant, wenn running.
    "timer": {"running": False, "remaining": None, "reference": 0},
    "penalties": {
        "count": DEFAULT_SHOTS,
        "A": [0] * MAX_SHOTS,
        "B": [0] * MAX_SHOTS,
        "bonusA": 0,
        "bonusB": 0,
        "bonusVisible": False
    },
    "top3": ["", "", ""],
    "manualInfoText": ""
}

ROLES = ("overlay", "preview", "control")
MAX_BODY = 64 * 1024


def now_ms():
    return int(time.time() * 1000)


def log(message):
    print(f"[{time.strftime('%H:%M:%S')}] {message}", flush=True)


# ---------------------------------------------------------------------------
# Zustand
# ---------------------------------------------------------------------------

def _as_int(value, minimum, maximum, fallback):
    try:
        number = int(value)
    except (TypeError, ValueError):
        return fallback
    return max(minimum, min(maximum, number))


def sanitize(state):
    """Bringt einen (ggf. von aussen kommenden) Zustand in die erwartete Form."""
    clean = copy.deepcopy(DEFAULT_STATE)
    if not isinstance(state, dict):
        return clean

    graphics = state.get("graphics")
    if isinstance(graphics, dict):
        for key in GRAPHIC_KEYS:
            clean["graphics"][key] = bool(graphics.get(key, False))

    clean["gameIndex"] = _as_int(state.get("gameIndex"), 0, 100000, 0)
    clean["mode"] = _as_int(state.get("mode"), 0, 2, 0)

    timer = state.get("timer")
    if isinstance(timer, dict):
        clean["timer"]["running"] = bool(timer.get("running", False))
        remaining = timer.get("remaining")
        if remaining is None:
            clean["timer"]["remaining"] = None
        else:
            try:
                clean["timer"]["remaining"] = max(0.0, float(remaining))
            except (TypeError, ValueError):
                clean["timer"]["remaining"] = None
        clean["timer"]["reference"] = _as_int(timer.get("reference"), 0, 10 ** 15, 0)
        if clean["timer"]["remaining"] is None:
            clean["timer"]["running"] = False

    clean["penalties"]["count"] = DEFAULT_SHOTS
    penalties = state.get("penalties")
    if isinstance(penalties, dict):
        count = _as_int(penalties.get("count", DEFAULT_SHOTS), MIN_SHOTS, MAX_SHOTS, DEFAULT_SHOTS)
        clean["penalties"]["count"] = count
        for side in ("A", "B"):
            values = penalties.get(side)
            if isinstance(values, list):
                padded = (list(values) + [0] * MAX_SHOTS)[:MAX_SHOTS]
                shots = [_as_int(v, 0, 2, 0) for v in padded]
                # Schuesse jenseits der eingestellten Anzahl sind immer "offen", damit beim
                # spaeteren Erhoehen keine alten Ergebnisse wieder auftauchen.
                clean["penalties"][side] = [shot if index < count else 0 for index, shot in enumerate(shots)]
        clean["penalties"]["bonusA"] = _as_int(penalties.get("bonusA"), 0, 99, 0)
        clean["penalties"]["bonusB"] = _as_int(penalties.get("bonusB"), 0, 99, 0)
        clean["penalties"]["bonusVisible"] = bool(penalties.get("bonusVisible", False))

    top3 = state.get("top3")
    if isinstance(top3, list):
        names = (list(top3) + ["", "", ""])[:3]
        clean["top3"] = [str(n)[:120] if n is not None else "" for n in names]

    text = state.get("manualInfoText")
    if isinstance(text, str):
        clean["manualInfoText"] = text[:500]

    return clean


def deep_merge(target, patch):
    """Mischt patch in target; Objekte werden rekursiv gemischt, alles andere ersetzt."""
    for key, value in patch.items():
        if isinstance(value, dict) and isinstance(target.get(key), dict):
            deep_merge(target[key], value)
        else:
            target[key] = value
    return target


class StateHub:
    """Haelt den Zustand, verteilt Aenderungen an alle verbundenen SSE-Clients."""

    def __init__(self, state_file):
        self.lock = threading.Lock()
        self.state_file = Path(state_file)
        self.state = self._load()
        self.version = 1
        # Kennung dieser Serverinstanz: nach einem Neustart beginnt "version" wieder bei 1,
        # die Seiten erkennen den Neustart an der neuen Kennung.
        self.instance = uuid.uuid4().hex
        self.subscribers = {}

    def _load(self):
        try:
            with open(self.state_file, "r", encoding="utf-8") as handle:
                state = sanitize(json.load(handle))
            log(f"Zustand wiederhergestellt aus {self.state_file}")
            return state
        except FileNotFoundError:
            return copy.deepcopy(DEFAULT_STATE)
        except (OSError, ValueError) as exc:
            log(f"Gespeicherter Zustand unlesbar ({exc}), starte mit Standardwerten.")
            return copy.deepcopy(DEFAULT_STATE)

    def _save(self):
        try:
            self.state_file.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(prefix=".tmp-", suffix=".json", dir=str(self.state_file.parent))
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(self.state, handle, ensure_ascii=False, indent=2)
            os.replace(tmp, self.state_file)
        except OSError as exc:
            log(f"Zustand konnte nicht gespeichert werden: {exc}")

    def _counts(self):
        counts = {role: 0 for role in ROLES}
        for role in self.subscribers.values():
            counts[role] += 1
        return counts

    def _message_locked(self):
        return {
            "instance": self.instance,
            "version": self.version,
            "state": self.state,
            "clients": self._counts()
        }

    def snapshot(self):
        with self.lock:
            message = copy.deepcopy(self._message_locked())
        message["serverTime"] = now_ms()
        return message

    def _broadcast_locked(self):
        payload = copy.deepcopy(self._message_locked())
        for subscriber in self.subscribers:
            subscriber.put(payload)

    def apply_patch(self, patch):
        if not isinstance(patch, dict):
            raise ValueError("Patch muss ein JSON-Objekt sein")
        allowed = {key: value for key, value in patch.items() if key in DEFAULT_STATE}
        with self.lock:
            merged = deep_merge(copy.deepcopy(self.state), copy.deepcopy(allowed))
            if "timer" in allowed:
                # Bezugszeitpunkt setzt immer der Server, damit alle Seiten dieselbe Uhr nutzen.
                merged.setdefault("timer", {})["reference"] = now_ms()
            new_state = sanitize(merged)
            if new_state != self.state:
                self.state = new_state
                self.version += 1
                self._save()
                self._broadcast_locked()
        return self.snapshot()

    def subscribe(self, role):
        subscriber = queue.Queue()
        with self.lock:
            self.subscribers[subscriber] = role
            self._broadcast_locked()
        return subscriber

    def unsubscribe(self, subscriber):
        with self.lock:
            if subscriber in self.subscribers:
                del self.subscribers[subscriber]
                self._broadcast_locked()


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------

class Handler(http.server.SimpleHTTPRequestHandler):
    hub = None

    def end_headers(self):
        # OBS (CEF) cached sonst JS/CSS/CSV-Dateien.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        # Nur Fehler protokollieren, sonst wird das Fenster mit Abrufen geflutet.
        if len(args) >= 2 and str(args[1]).startswith(("4", "5")) and str(args[1]) != "404":
            log("HTTP " + (fmt % args))

    def _path(self):
        return urllib.parse.urlparse(self.path).path

    def _send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self._path()
        if path == "/api/state":
            self._send_json(200, self.hub.snapshot())
            return
        if path == "/api/events":
            self._handle_events()
            return
        # Versteckte Dateien und Ordner (.git, .venv, ...) nie ausliefern.
        if any(part.startswith(".") for part in path.split("/") if part):
            self.send_error(404)
            return
        if path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_HEAD(self):
        if self._path().startswith("/api/"):
            self.send_error(405)
            return
        super().do_HEAD()

    def do_POST(self):
        if self._path() != "/api/patch":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._send_json(400, {"error": "Leerer oder zu grosser Inhalt"})
            return
        try:
            patch = json.loads(self.rfile.read(length).decode("utf-8"))
            snapshot = self.hub.apply_patch(patch)
        except (ValueError, UnicodeDecodeError) as exc:
            self._send_json(400, {"error": str(exc)})
            return
        self._send_json(200, snapshot)

    def _handle_events(self):
        query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        role = query.get("role", ["control"])[0]
        if role not in ROLES:
            role = "control"

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Connection", "keep-alive")
        self.end_headers()

        subscriber = self.hub.subscribe(role)
        try:
            self._write_event(self.hub.snapshot())
            while True:
                try:
                    message = subscriber.get(timeout=15)
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    continue
                message["serverTime"] = now_ms()
                self._write_event(message)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            self.hub.unsubscribe(subscriber)

    def _write_event(self, message):
        data = json.dumps(message, ensure_ascii=False)
        self.wfile.write(("event: state\ndata: " + data + "\n\n").encode("utf-8"))
        self.wfile.flush()


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


# ---------------------------------------------------------------------------
# Start
# ---------------------------------------------------------------------------

def read_config():
    try:
        text = (PROJECT_DIR / "config.json").read_text(encoding="utf-8-sig")
        config = lenient_json_loads(text)
        if isinstance(config, dict):
            return config
    except (OSError, ValueError) as exc:
        log(f"config.json nicht lesbar ({exc}), verwende Standardwerte.")
    return {}


def config_section(config, name):
    section = config.get(name, {})
    if isinstance(section, dict):
        return section
    return {}


def lan_addresses():
    addresses = set()
    try:
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        probe.connect(("192.0.2.1", 80))
        addresses.add(probe.getsockname()[0])
        probe.close()
    except OSError:
        pass
    return sorted(a for a in addresses if not a.startswith("127."))


def main():
    global DEFAULT_SHOTS
    config = read_config()
    section = config_section(config, "server")
    # Standard-Schussanzahl fuer einen neuen Zustand (ohne gespeicherte Datei).
    DEFAULT_SHOTS = _as_int(config_section(config, "spiel").get("elfmeterSchuesse", 5), MIN_SHOTS, MAX_SHOTS, 5)
    DEFAULT_STATE["penalties"]["count"] = DEFAULT_SHOTS
    default_port = _as_int(section.get("port", 8080), 1, 65535, 8080)
    network = bool(section.get("netzwerkfreigabe", False))

    parser = argparse.ArgumentParser(description="FootballScoring Steuerserver")
    parser.add_argument("--port", type=int, default=default_port)
    parser.add_argument("--host", default="0.0.0.0" if network else "127.0.0.1")
    parser.add_argument("--state-file", default=str(PROJECT_DIR / "data" / "control-state.json"))
    parser.add_argument("--open", action="store_true", help="Steuerung nach dem Start im Browser oeffnen")
    args = parser.parse_args()

    Handler.hub = StateHub(args.state_file)
    handler = functools.partial(Handler, directory=str(PROJECT_DIR))

    try:
        httpd = Server((args.host, args.port), handler)
    except OSError as exc:
        log(f"FEHLER: Port {args.port} ist belegt oder nicht erlaubt ({exc}).")
        log("Laeuft der Server schon in einem anderen Fenster? Sonst in config.json server.port aendern.")
        sys.exit(1)

    base = f"http://localhost:{args.port}"
    log("FootballScoring-Server laeuft. Fenster offen lassen, beenden mit STRG + C.")
    log(f"  Overlay (OBS-Browserquelle, 1920 x 1080):  {base}/overlay.html")
    log(f"  Steuerung (Browser-Tab):                   {base}/control.html")
    if args.host == "0.0.0.0":
        for address in lan_addresses():
            log(f"  Steuerung im Netzwerk (Tablet, Handy):     http://{address}:{args.port}/control.html")
    else:
        log("  Netzwerkfreigabe aus: nur von diesem Rechner erreichbar (config.json -> server.netzwerkfreigabe).")

    if args.open:
        threading.Timer(1.0, webbrowser.open, args=(base + "/control.html",)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        log("Beendet.")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
