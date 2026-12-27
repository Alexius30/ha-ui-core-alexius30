import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("journal", next(Path("custom_components").glob("*/logbook.py")))
logs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(logs)
TS, EM = "ha_timeseries_storage", "ha_energy_manager"


class JournalTest(unittest.TestCase):
    def setUp(self):
        self.now = 2000000000
        self.j = logs.Journal(clock=lambda: self.now)

    def test_links_and_resolution(self):
        root = self.j.emit(TS, "db.connection", "error")
        self.assertEqual(root, self.j.emit(TS, "db.connection", "error"))
        child = self.j.emit(EM, "history.unavailable", "warning", cause=root)
        self.assertEqual(self.j.query()["stats"], {"root":1, "dependent":1, "events":3})
        self.j.emit(TS, "db.connection", "error", resolved=True)
        self.assertEqual(self.j.query(active=True)["total"], 1)
        self.assertTrue(self.j.query(source=EM)["entries"][0]["chain"])
        self.assertEqual(child, self.j.emit(EM, "history.unavailable", "warning", cause=root, resolved=True))
        self.assertEqual(self.j.query(active=True)["total"], 0)

    def test_limits_and_reload(self):
        self.j.settings.update(capacity=23, days=1, group=False)
        for _ in range(10000):
            self.j.emit(TS, "config.saved")
        self.assertEqual(len(self.j.rows), 23)
        self.assertEqual(len(self.j.query(page=1)["entries"]), 3)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"test.json"
            logs.write_file(path,self.j.settings,list(self.j.rows.values()))
            fresh = logs.Journal(clock=lambda:self.now)
            fresh.restore(*logs.read_file(path))
            self.assertEqual(fresh.query(),self.j.query())
            logs.write_file(path,dict(self.j.settings,persist=False),list(self.j.rows.values()))
            self.assertEqual(logs.read_file(path)[1], [])
        self.now += 86401
        self.assertFalse(self.j.query()["entries"])

    def test_no_free_text(self):
        self.assertIsNone(self.j.emit(TS,"token=private"))
        self.assertIsNone(self.j.emit(TS,"config.saved",cause="private"))
        self.assertIsNone(self.j.emit(TS,"config.saved","debug"))
        self.assertEqual(self.j.query()["total"],0)
        with self.assertRaises(ValueError):
            logs.validate(dict(logs.DEFAULT,days=-1))

class FatalTest(unittest.TestCase):
    def test_fatal(self):
        journal = logs.Journal()
        journal.settings["level"] = "fatal"
        self.assertIsNone(journal.emit(TS, "config.failed", "error"))
        journal.emit(TS, "startup.failed", "fatal")
        self.assertEqual(journal.query()["stats"]["fatal"], 1)
        journal.emit(TS, "startup.failed", "fatal", resolved=True)
        self.assertEqual(journal.query(active=True)["total"], 0)

    def test_system_risk_cannot_be_downgraded(self):
        journal = logs.Journal()
        for code in logs.FATAL:
            journal.emit(EM, code, "info")
        self.assertEqual(journal.query(level="fatal")["total"], 3)

class StateComparisonTest(unittest.TestCase):
    def test_isolation_policy_and_expiry(self):
        j=logs.Journal(clock=lambda:10)
        for name in ("R4","Garage"):
            j.emit(EM,"charging.blocked","warning",subject=name,expected="Off",actual="Neutral")
        self.assertEqual(j.query(search="neutral")["total"],2)
        j.emit(EM,"charging.blocked","warning",subject="R4",resolved=True)
        self.assertEqual(j.query(active=True)["entries"][0]["subject"],"Garage")
        j.diagnostic=dict(source=EM,until=11)
        self.assertTrue(j.emit(EM,"charging.trace","debug"))
        self.assertIsNone(j.emit(TS,"config.saved","debug"))
        j.clock=lambda:11
        self.assertIsNone(j.emit(EM,"charging.trace","debug"))
        j.settings.update(profile="custom",categories=[])
        self.assertTrue(j.emit(EM,"charging.stopped","fatal",expected="Off",actual="token=private"))
        self.assertNotIn("private",str(j.query()))
        j.clock=lambda:10**8
        self.assertEqual(j.query()["total"],1)

    def test_extensible_registry(self):
        j=logs.Journal()
        j.register("demo_source",{"test.check":"Testprüfung"})
        self.assertTrue(j.emit("demo_source","test.check","error",expected="On",actual="Off"))
        self.assertEqual(j.query()["entries"][0]["message"],"Testprüfung")
        with self.assertRaises(ValueError):
            j.register("demo_source",{"test.check":"Umbenannt"})
