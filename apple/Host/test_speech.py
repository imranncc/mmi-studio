import tempfile
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from transcribe import transcribe


class SpeechTests(unittest.TestCase):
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
