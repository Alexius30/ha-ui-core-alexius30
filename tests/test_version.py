from pathlib import Path
import runpy
import unittest

plan = runpy.run_path(str(Path(__file__).parents[1] / ".github/version.py"))["plan"]


class VersionTest(unittest.TestCase):
    def test_release_sequence(self):
        for old, expected in [("0.1.0b9","0.1.0b10"), ("0.1.0rc1","0.1.0rc2"),
                              ("0.1.0a1","0.1.0a2"), ("1.2.9","1.2.10")]:
            self.assertEqual(plan(old, [old], []), expected)
            self.assertEqual(plan(old, [old], [old]), old)
        self.assertEqual(plan("0.1.0", ["0.1.0b9"], []), "0.1.0")
        self.assertEqual(plan("0.1.0b1", [], []), "0.1.0b1")

    def test_reject_invalid_or_older_version(self):
        for value in ["0.1.0b1", "1.0", "0.1.2-beta", "abcd123", "v1.0.0"]:
            with self.assertRaises(ValueError):
                plan(value, ["0.1.0b2"], [])
