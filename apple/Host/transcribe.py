"""Verify the local speech installation before accepting any audio."""
import json
import os
from pathlib import Path
import sys
from importlib.metadata import version, PackageNotFoundError

os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'


def preflight(directory, installed=version):
    root = Path(directory)
    for filename in ('model.bin', 'config.json', 'tokenizer.json'):
        if not (root / filename).is_file():
            raise ValueError(f'Missing local model file {filename}')
    for row in Path(__file__).with_name('requirements.txt').read_text().splitlines():
        if not row or row.startswith('#'):
            continue
        name, required = row.split('==')
        try:
            actual = installed(name)
        except PackageNotFoundError:
            actual = None
        if required != actual:
            raise ValueError(f'Requires {name} {required}')


def transcribe(factory, directory, clip):
    model = factory(directory, device='cpu', compute_type='int8', cpu_threads=4,
                    local_files_only=True)
    segments, _ = model.transcribe(clip, language='en', beam_size=5,
                                   vad_filter=True, condition_on_previous_text=False)
    text = ' '.join(segment.text.strip() for segment in segments).strip()
    if not text:
        raise ValueError('No speech detected')
    return text


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('Supply a local model directory and a clip or --check')
    try:
        preflight(sys.argv[1])
    except ValueError as exc:
        sys.exit(str(exc))
    try:
        from faster_whisper import WhisperModel
        if sys.argv[2] == '--check':
            print('Local speech prerequisites found')
        else:
            print(json.dumps({'text': transcribe(WhisperModel, *sys.argv[1:])}))
    except Exception:
        sys.exit('Offline speech adapter unavailable or no speech detected')
