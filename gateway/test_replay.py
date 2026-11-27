import unittest
from replay import read, replay


class ClientTests(unittest.TestCase):
    def test_scenarios(self):
        for name, phrase in [("access","reachable venue"), ("schedule","both volunteers")]:
            frames, answer = replay(name)
            self.assertEqual(len(frames),6)
            self.assertIn(phrase,answer)

    def test_all_packet_splits(self):
        raw = '{"kind":"progress","answer":"…"}\n{"kind":"final","answer":"café"}\n'.encode()
        for i in range(len(raw)+1):
            self.assertEqual(read([raw[:i],raw[i:]]),"café")

    def test_missing_or_extra_terminal(self):
        frames, _ = replay("access")
        for chunks in ([], frames[:-1], frames*2, frames+[b"x"], [frames[-1][:-1]],
                       [b'{"kind":"error","answer":"failed"}\n']):
            with self.assertRaises(ValueError):
                read(chunks)

    def test_reject_extra_fields(self):
        with self.assertRaises(ValueError):
            read([b'{"kind":"final","answer":"ok","extra":true}\n'])
