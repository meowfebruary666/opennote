"""Prepare the pinned English speech weights for web and offline mobile builds."""
import base64
import hashlib
from pathlib import Path
import urllib.request

URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en-q5_1.bin'
DIGEST = 'c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b'
SIZE = 32166155

def prepare(mobile=None):
    cache = Path('build/tiny.en-q5_1.bin')
    cache.parent.mkdir(exist_ok=True)
    if cache.exists():
        data = cache.read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=90) as response:
            data = response.read(SIZE + 1)
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError('invalid speech model')
    if not cache.exists():
        cache.write_bytes(data)
    # Keep each asset small enough for static hosting. File webviews cannot
    # fetch local binary files, so only the installed apps use classic scripts.
    for i in range(4):
        chunk = data[i*8100000:(i+1)*8100000]
        if mobile:
            encoded = base64.b64encode(chunk).decode('ascii')
            (mobile/f'weights{i}.js').write_text(f'document.currentScript?.opennoteWeights?.("{encoded}");')
        else:
            Path(f'public/vendor/weights{i}.bin').write_bytes(chunk)

if __name__ == '__main__':
    prepare()
