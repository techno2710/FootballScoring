"""
Tests fuer sync/sources.py (Einlesen von config.json und Aufloesen von Datenquellen).

Ausfuehren im Projektordner:
    Windows:  py -3 -m unittest discover tests
    macOS:    python3 -m unittest discover tests

Das Windows-Verhalten wird auf jedem System simuliert (IS_WINDOWS + PureWindowsPath),
damit sich beide Plattformen auf einem Rechner pruefen lassen.
"""

import sys
import tempfile
import unittest
from pathlib import Path, PurePosixPath, PureWindowsPath

PROJECT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_DIR / "sync"))

import sources  # noqa: E402


class SimulatedPlatform:
    """Context-Manager, der sources.py ein anderes Betriebssystem vorspielt."""

    def __init__(self, windows):
        self.windows = windows

    def __enter__(self):
        self.saved = (sources.IS_WINDOWS, sources.Path)
        sources.IS_WINDOWS = self.windows
        if self.windows:
            sources.Path = PureWindowsPath
        else:
            sources.Path = PurePosixPath
        return self

    def __exit__(self, *args):
        sources.IS_WINDOWS, sources.Path = self.saved
        return False


class LenientJsonTests(unittest.TestCase):

    def test_windows_path_with_single_backslashes(self):
        data = sources.lenient_json_loads('{"p": "C:\\Users\\Max\\Daten\\teams.csv"}')
        path = sources.restore_path_escapes(data["p"])
        self.assertEqual(path, "C:\\Users\\Max\\Daten\\teams.csv")

    def test_backslash_combinations_that_are_json_escapes(self):
        # \t (turnier), \n (neu), \b (backup), \f (fotos), \r (regie)
        raw = '{"p": "C:\\turnier\\neu\\backup\\fotos\\regie.csv"}'
        data = sources.lenient_json_loads(raw)
        path = sources.restore_path_escapes(data["p"])
        self.assertEqual(path, "C:\\turnier\\neu\\backup\\fotos\\regie.csv")

    def test_correctly_escaped_path_is_unchanged(self):
        data = sources.lenient_json_loads('{"p": "C:\\\\Users\\\\Max\\\\teams.csv"}')
        self.assertEqual(data["p"], "C:\\Users\\Max\\teams.csv")

    def test_forward_slashes_and_mac_paths(self):
        data = sources.lenient_json_loads('{"a": "C:/Turnier/teams.csv", "b": "/Users/max/teams.csv"}')
        self.assertEqual(data["a"], "C:/Turnier/teams.csv")
        self.assertEqual(data["b"], "/Users/max/teams.csv")

    def test_unicode_escape_and_umlauts_survive(self):
        data = sources.lenient_json_loads('{"t": "Fu\\u00dfball", "u": "Zöchbauer"}')
        self.assertEqual(data["t"], "Fußball")
        self.assertEqual(data["u"], "Zöchbauer")

    def test_users_folder_is_not_read_as_unicode_escape(self):
        # "\Users" beginnt mit \U, "\users" mit \u ohne 4 Hex-Ziffern
        data = sources.lenient_json_loads('{"p": "C:\\users\\max.csv"}')
        self.assertEqual(sources.restore_path_escapes(data["p"]), "C:\\users\\max.csv")

    def test_bom_is_ignored(self):
        data = sources.lenient_json_loads('\ufeff{"a": 1}')
        self.assertEqual(data["a"], 1)

    def test_real_syntax_errors_still_fail(self):
        with self.assertRaises(ValueError):
            sources.lenient_json_loads('{"a": 1,}')


class WindowsPathTests(unittest.TestCase):

    def resolve(self, value):
        with SimulatedPlatform(windows=True):
            return sources.resolve_local_path(value, PureWindowsPath("C:/Stream/FootballScoring"))

    def test_absolute_backslash(self):
        self.assertEqual(self.resolve("C:\\Turnier\\teams.csv"), PureWindowsPath("C:/Turnier/teams.csv"))

    def test_absolute_forward_slash(self):
        self.assertEqual(self.resolve("D:/Daten/teams.csv"), PureWindowsPath("D:/Daten/teams.csv"))

    def test_relative_is_relative_to_project(self):
        self.assertEqual(self.resolve("eigene\\teams.csv"), PureWindowsPath("C:/Stream/FootballScoring/eigene/teams.csv"))
        self.assertEqual(self.resolve("eigene/teams.csv"), PureWindowsPath("C:/Stream/FootballScoring/eigene/teams.csv"))

    def test_unc_share(self):
        self.assertEqual(self.resolve("\\\\server\\freigabe\\teams.csv"), PureWindowsPath("//server/freigabe/teams.csv"))

    def test_file_url(self):
        self.assertEqual(self.resolve("file:///C:/Turnier/teams%20neu.csv"), PureWindowsPath("C:/Turnier/teams neu.csv"))

    def test_surrounding_quotes_are_removed(self):
        # "Als Pfad kopieren" im Explorer liefert den Pfad in Anfuehrungszeichen
        self.assertEqual(self.resolve("\"C:\\Turnier\\teams.csv\""), PureWindowsPath("C:/Turnier/teams.csv"))


class MacPathTests(unittest.TestCase):

    def resolve(self, value):
        with SimulatedPlatform(windows=False):
            return sources.resolve_local_path(value, PurePosixPath("/Users/max/FootballScoring"))

    def test_absolute(self):
        self.assertEqual(self.resolve("/Users/max/Turnier/teams.csv"), PurePosixPath("/Users/max/Turnier/teams.csv"))

    def test_relative_with_either_separator(self):
        self.assertEqual(self.resolve("eigene/teams.csv"), PurePosixPath("/Users/max/FootballScoring/eigene/teams.csv"))
        self.assertEqual(self.resolve("eigene\\teams.csv"), PurePosixPath("/Users/max/FootballScoring/eigene/teams.csv"))

    def test_home_folder(self):
        result = self.resolve("~/Turnier/teams.csv")
        self.assertEqual(result, PurePosixPath(str(Path.home())) / "Turnier/teams.csv")

    def test_file_url(self):
        self.assertEqual(self.resolve("file:///Users/max/Turnier/teams.csv"), PurePosixPath("/Users/max/Turnier/teams.csv"))

    def test_external_volume(self):
        self.assertEqual(self.resolve("/Volumes/USB-Stick/teams.csv"), PurePosixPath("/Volumes/USB-Stick/teams.csv"))

    def test_windows_path_gives_clear_error(self):
        with self.assertRaises(sources.SourceError) as ctx:
            self.resolve("C:\\Turnier\\teams.csv")
        self.assertIn("Windows-Pfad", str(ctx.exception))


class ReadSourceTests(unittest.TestCase):

    def test_reads_relative_local_csv_with_bom(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "eigene"
            folder.mkdir()
            (folder / "teams.csv").write_text("\ufeffteamname,gruppe\n\"Team, mit Komma\",A\n", encoding="utf-8")
            df = sources.read_source_csv("eigene\\teams.csv", tmp)
            self.assertEqual(list(df.columns), ["teamname", "gruppe"])
            self.assertEqual(df.iloc[0]["teamname"], "Team, mit Komma")

    def test_missing_file_names_resolved_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(sources.SourceError) as ctx:
                sources.read_source_bytes("fehlt/teams.csv", tmp)
            self.assertIn("Datei nicht gefunden", str(ctx.exception))

    def test_url_is_recognised(self):
        self.assertTrue(sources.is_url("https://example.org/a.csv"))
        self.assertTrue(sources.is_url("HTTP://example.org/a.csv"))
        self.assertFalse(sources.is_url("C:/a.csv"))


if __name__ == "__main__":
    unittest.main()
