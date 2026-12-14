"""
Plattformunabhaengiges Einlesen von config.json und Aufloesen von Datenquellen.

Eine Datenquelle in config.json darf sein:
  - eine Web-Adresse:        https://...  oder  http://...
  - eine file-URL:           file:///C:/Turnier/teams.csv  oder  file:///Users/max/teams.csv
  - ein absoluter Pfad:      C:\\Turnier\\teams.csv,  C:/Turnier/teams.csv,  \\\\server\\freigabe\\teams.csv,
                             /Users/max/Turnier/teams.csv
  - ein Pfad im Benutzerordner: ~/Turnier/teams.csv  (Windows und macOS)
  - ein relativer Pfad:      wird relativ zum Projektordner aufgeloest; / und \\ sind beide erlaubt

Windows-Pfade mit einfachem Backslash (C:\\Users\\...) sind in JSON eigentlich ungueltig.
lenient_json_loads() repariert solche Backslashes vor dem Einlesen, restore_path_escapes()
macht versehentlich als Steuerzeichen gelesene Kombinationen (z. B. \\t in C:\\turnier) rueckgaengig.
"""

import io
import json
import os
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

IS_WINDOWS = (os.name == "nt")

# Gueltige JSON-Escapes; alles andere hinter einem Backslash wird als literaler Backslash gelesen.
_ESCAPE_PATTERN = re.compile(r"\\(u[0-9a-fA-F]{4}|[\"\\/bfnrt]|.)", re.DOTALL)
_VALID_ESCAPE = re.compile(r"^(u[0-9a-fA-F]{4}|[\"\\/bfnrt])$")

# Steuerzeichen, die bei einem Pfad wie C:\turnier\neu entstehen (\t, \n, ...).
_CONTROL_TO_ESCAPE = {
    "\t": "\\t",
    "\n": "\\n",
    "\r": "\\r",
    "\b": "\\b",
    "\f": "\\f"
}

_WINDOWS_DRIVE = re.compile(r"^[A-Za-z]:([\\/]|$)")
_URL_SCHEME = re.compile(r"^(https?)://", re.IGNORECASE)


class SourceError(Exception):
    """Verstaendliche Fehlermeldung zu einer Datenquelle."""


def _fix_escape(match):
    sequence = match.group(1)
    if _VALID_ESCAPE.match(sequence):
        return "\\" + sequence
    return "\\\\" + sequence


def lenient_json_loads(text):
    """Wie json.loads, toleriert aber einfache Backslashes in Windows-Pfaden."""
    if text.startswith("\ufeff"):
        text = text[1:]
    return json.loads(_ESCAPE_PATTERN.sub(_fix_escape, text))


def restore_path_escapes(value):
    """Macht \\t, \\n usw. rueckgaengig, die JSON aus einem Windows-Pfad gelesen hat."""
    result = str(value)
    for control, escape in _CONTROL_TO_ESCAPE.items():
        result = result.replace(control, escape)
    return result


def is_url(value):
    return bool(_URL_SCHEME.match(value))


def _file_url_to_path(value):
    parsed = urllib.parse.urlparse(value)
    path = urllib.parse.unquote(parsed.path)
    # file://server/freigabe/datei.csv -> UNC-Pfad (Windows)
    if parsed.netloc and parsed.netloc.lower() != "localhost":
        return "\\\\" + parsed.netloc + path.replace("/", "\\")
    # file:///C:/Turnier/... -> C:/Turnier/...
    if re.match(r"^/[A-Za-z]:", path):
        return path[1:]
    return path


def resolve_local_path(value, base_dir):
    """Wandelt eine Pfadangabe aus config.json in einen Path des aktuellen Systems um."""
    text = restore_path_escapes(value).strip().strip("\"'")

    if text.lower().startswith("file:"):
        text = _file_url_to_path(text)

    text = os.path.expandvars(os.path.expanduser(text))

    is_windows_absolute = bool(_WINDOWS_DRIVE.match(text)) or text.startswith("\\\\")

    if IS_WINDOWS:
        path = Path(text)
        if not path.is_absolute() and not is_windows_absolute:
            path = Path(base_dir) / path
        return path

    # macOS / Linux
    if is_windows_absolute:
        raise SourceError(
            f"'{text}' ist ein Windows-Pfad und funktioniert auf diesem System ({sys.platform}) nicht. "
            "Bitte einen Pfad wie /Users/<name>/... oder einen relativen Pfad zum Projektordner eintragen."
        )

    posix_text = text.replace("\\", "/")
    path = Path(posix_text)
    if not path.is_absolute():
        path = Path(base_dir) / path
    return path


def describe_source(value, base_dir):
    """Liefert eine lesbare Beschreibung der aufgeloesten Quelle (fuer das Log)."""
    text = str(value).strip()
    if is_url(text):
        return text
    return str(resolve_local_path(text, base_dir))


def _certifi_context():
    # Die macOS-Installation von python.org bringt keine CA-Zertifikate mit; certifi behebt das.
    try:
        import certifi
    except ImportError:
        return None
    return ssl.create_default_context(cafile=certifi.where())


def _is_certificate_error(exc):
    reason = getattr(exc, "reason", exc)
    return isinstance(reason, ssl.SSLCertVerificationError)


def _download(url, timeout):
    """Laedt eine URL. Zuerst mit dem Zertifikatsspeicher des Systems (wichtig in Schul- und
    Firmennetzen mit eigenem Proxy-Zertifikat), bei Zertifikatsfehlern erneut mit certifi."""
    request = urllib.request.Request(url, headers={"User-Agent": "FootballScoring-Sync"})
    contexts = [ssl.create_default_context()]
    fallback = _certifi_context()
    if fallback is not None:
        contexts.append(fallback)

    last_error = None
    for context in contexts:
        try:
            with urllib.request.urlopen(request, timeout=timeout, context=context) as response:
                return response.read()
        except urllib.error.HTTPError as exc:
            raise SourceError(f"HTTP {exc.code} bei {url}")
        except (urllib.error.URLError, ssl.SSLError) as exc:
            if not _is_certificate_error(exc):
                reason = getattr(exc, "reason", exc)
                raise SourceError(f"Keine Verbindung zu {url}: {reason}")
            last_error = exc

    raise SourceError(
        f"Zertifikatsfehler bei {url}: {getattr(last_error, 'reason', last_error)}. "
        "Unter macOS mit Python von python.org einmalig 'Install Certificates.command' "
        "im Programmordner von Python ausfuehren."
    )


def read_source_bytes(value, base_dir, timeout=15):
    """Liest eine Datenquelle (URL oder lokaler Pfad) und liefert ihren Inhalt als Bytes."""
    text = str(value).strip()

    if text == "":
        raise SourceError("Keine Quelle eingetragen.")

    if is_url(text):
        return _download(text, timeout)

    path = resolve_local_path(text, base_dir)
    if not path.exists():
        raise SourceError(f"Datei nicht gefunden: {path}")
    if path.is_dir():
        raise SourceError(f"Pfad ist ein Ordner, keine Datei: {path}")
    return path.read_bytes()


def read_source_csv(value, base_dir):
    """Liest eine CSV-Quelle mit pandas; UTF-8 mit oder ohne BOM."""
    import pandas as pd
    data = read_source_bytes(value, base_dir)
    return pd.read_csv(io.BytesIO(data), encoding="utf-8-sig")
