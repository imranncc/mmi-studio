import json
import unittest
from session import Session, manifest
from transport import Gateway, HEADERS, request


class BoundaryTests(unittest.TestCase):
    def setUp(self):
        s = Session()
        s.initialize(manifest(s.cards))
        self.g = Gateway(s)

    def start(self, body=b'{"scenario":"access"}', headers=HEADERS):
        return request("POST", "/answer", headers, body, self.g)

    def health(self):
        return request("GET", "/health", {}, b"", self.g)[1]

    def test_origin_and_missing_client(self):
        for h in ({}, dict(HEADERS, ORIGIN=""), dict(HEADERS, **{"x-mmi-client":"other"})):
            self.assertEqual(self.start(headers=h)[0], 403)
        self.assertFalse(self.health()["busy"])

    def test_only_known_fixture_ids(self):
        for b in (b"", b"\xff", b"[]" , b'{"scenario":[]}', b'{"scenario":"other"}',
                  b'{"scenario":"access","scenario":"access"}', b" "*513,
                  b'{"scenario":"access","context":"x"}'):
            self.assertEqual(self.start(b)[0], 400)
        self.assertFalse(self.health()["busy"])

    def test_busy_and_disconnect(self):
        _, t = self.start()
        t.disconnect()
        self.assertEqual(self.start(), (409, {"state":"busy"}))
        self.assertTrue(self.health()["busy"])
        self.g.run(t, [(9, "completed", "Late")])
        self.assertEqual(len(t.frames), 1)
        self.assertFalse(self.health()["busy"])
        self.assertEqual(self.start()[0], 200)

    def test_verified_only(self):
        for events in ([], [(1,"partial","draft")], [(1,"failed","draft")],
                       [(1,"cancelled","draft")], [(2,"completed"," ")],
                       [(31,"completed","late")], [(2,"partial","x"),(1,"completed","early")]):
            _, t = self.start()
            self.g.run(t, events)
            self.assertEqual(json.loads(t.frames[-1])["kind"], "error")
            self.assertNotIn(b"draft", b"".join(t.frames))

    def test_stale_session(self):
        _, t = self.start()
        self.g.session.cards["access"] += " Ask first."
        self.g.run(t, [(1,"completed","wrong")])
        self.assertEqual(json.loads(t.frames[-1])["kind"], "error")
        self.assertFalse(self.health()["ready"])
        self.assertEqual(self.start()[0], 409)

    def test_silent_delay(self):
        _, t = self.start()
        self.assertEqual(len(t.frames), 1)
        self.g.run(t, [(1,"partial","draft"),(25,"completed","Line\nTwo")])
        frames = [json.loads(line) for line in b"".join(t.frames).splitlines()]
        self.assertEqual([x["answer"] for x in frames],
                         ["Preparing","Waiting 5s","Waiting 10s","Waiting 15s","Waiting 20s","Line\nTwo"])
        self.assertEqual(frames[-1]["kind"], "final")

    def test_fault_releases_slot(self):
        def broken():
            yield 1,"partial","secret draft"
            raise RuntimeError("fixture fault")
        _, t = self.start()
        self.g.run(t, broken())
        self.assertFalse(self.health()["busy"])
        self.assertNotIn(b"fixture fault", b"".join(t.frames))
        with self.assertRaises(ValueError):
            self.g.run(t, [])
