import tempfile
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from transcribe import preflight, transcribe


class SpeechTests(unittest.TestCase):
    def test_prerequisites(self):
        with tempfile.TemporaryDirectory() as root:
            with self.assertRaisesRegex(ValueError, 'model.bin'):
                preflight(root)
            for name in ('model.bin', 'tokenizer.json', 'config.json'):
                (Path(root) / name).touch()
            versions = {'av': '19', 'faster-whisper': '1.2.1'}
            with self.assertRaisesRegex(ValueError, 'av 16.0.1'):
                preflight(root, versions.get)
            versions['av'] = '16.0.1'
            preflight(root, versions.get)

    @patch('socket.socket.connect', side_effect=AssertionError('network'))
    def test_offline_recognition(self, connect):
        def factory(path, **opts):
            self.assertTrue(opts['local_files_only'])
            return SimpleNamespace(transcribe=lambda clip, **kw: ([SimpleNamespace(text=clip)], {}))
        self.assertEqual(transcribe(factory, 'model', ' sample '), 'sample')
        with self.assertRaisesRegex(ValueError, 'No speech'):
            transcribe(factory, 'model', ' ')
        connect.assert_not_called()


if __name__ == '__main__':
    unittest.main()
