import json
import os
from pathlib import Path
import sys
from importlib.metadata import version, PackageNotFoundError

os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'


def transcribe(factory, directory, clip):
    model = factory(directory, device='cpu', compute_type='int8', cpu_threads=4,
                    local_files_only=True)
    segments, _ = model.transcribe(clip, language='en', beam_size=5,
                                   vad_filter=True, condition_on_previous_text=False)
    text = ' '.join(segment.text.strip() for segment in segments).strip()
    if not text:
        raise ValueError('No speech detected')
    return text
