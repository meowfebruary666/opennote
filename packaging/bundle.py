"""Bundle the same client as a local page for Android and WKWebView."""
from pathlib import Path
import shutil
from model import prepare
import subprocess
import json
import os
import re
native = Path("build/native")
native.mkdir(parents=True, exist_ok=True)
for path in ['packaging/ios/main.m','packaging/android/MainActivity.java']:
    src = Path(path)
    (native/src.name).write_text(src.read_text())
shutil.copyfile('packaging/ios/interfaces.h',native/'interfaces.h')
root = Path("build/web")
shutil.rmtree(root, ignore_errors=True)
root.mkdir(parents=True)
prepare(root)
for name in ['fonts','covers']:
    shutil.copytree(Path('public')/name,root/name)
for name in ['nothing.mp4','style.css','opennote-192.png','logo.svg']:
    shutil.copyfile(Path('public')/name,root/name)
shutil.copyfile('public/vendor/licenses.txt',root/'licenses.txt')
policy = ("default-src 'none'; script-src 'self' file: 'wasm-unsafe-eval'; worker-src blob:; style-src 'self' file: 'unsafe-inline'; "
          "font-src 'self' file:; img-src 'self' file: data: blob: https://*.mzstatic.com; "
          "media-src 'self' file: blob: https://audio-ssl.itunes.apple.com https://anchor.fm https://d3ctxlq1ktw2nl.cloudfront.net "
          "https://*.libsyn.com https://*.megaphone.fm https://*.soundcloud.com https://*.sndcdn.com https://*.captivate.fm "
          "https://*.simplecast.com https://*.transistor.fm https://audioboom.com https://*.audioboom.com https://*.podbean.com "
          "https://*.acast.com https://chtbl.com https://art19.com https://*.art19.com https://dts.podtrac.com; connect-src 'self' https://lrclib.net https://audio-ssl.itunes.apple.com; "
          "base-uri 'none'; form-action 'none'; frame-src 'none'")
# Set an empty origin for invite-only builds, or supply a self-hosted server.
friends = os.environ.get('OPENNOTE_FRIENDS_ORIGIN','').rstrip('/')
meta = ''
if friends:
    if not re.fullmatch(r'https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?', friends):
        raise ValueError('OPENNOTE_FRIENDS_ORIGIN must be an HTTPS origin without a path')
    policy = policy.replace("connect-src 'self'", "connect-src 'self' " + friends)
    meta = f'<meta name="friends-origin" content="{friends}">'
html=Path('public/index.html').read_text().replace('<head>',f'<head>{meta}\n<meta http-equiv="Content-Security-Policy" content="{policy}">')
html=html.replace('<link rel="manifest" href="app.webmanifest">','').replace('type="module" src="app.js"','defer src="app.js"')
(root/'index.html').write_text(html)
# Classic local scripts work on iOS file origins. Construct the metadata worker
# from bundled source so that it does not need a file-origin module request.
def bundle(entry):
    return subprocess.check_output(['esbuild',entry,'--bundle','--format=iife','--target=ios16,chrome106','--minify'],text=True)

temp=Path('build/client')
temp.mkdir(exist_ok=True)
for path in Path('public').glob('*.js'):
    source=path.read_text()
    if path.name=='sync.js':
        worker=bundle('public/pulse-worker.js')
        source='const pulseWorker=URL.createObjectURL(new Blob(['+json.dumps(worker)+'],{type:"text/javascript"}));\n'+source
        source=source.replace("new URL('./pulse-worker.js',import.meta.url),{type:'module'}","pulseWorker")
    if path.name=='listen.js':
        worker=Path('public/vendor/recognizer.js').read_text()+'\n'+Path('public/listen-worker.js').read_text()
        source='const listenWorker=URL.createObjectURL(new Blob(['+json.dumps(worker)+'],{type:"text/javascript"}));\n'+source
        source=source.replace("new URL('./listen-worker.js',import.meta.url)","listenWorker")
    if path.name=='artwork.js':
        worker=bundle('public/vendor/tags.js')
        source='const tagWorker=URL.createObjectURL(new Blob(['+json.dumps(worker)+'],{type:"text/javascript"}));\n'+source
        source=source.replace("new URL('./vendor/tags.js',import.meta.url),{type:'module'}","tagWorker")
    (temp/path.name).write_text(source)
(temp/'vendor').mkdir(exist_ok=True)
shutil.copyfile('public/vendor/crop.js',temp/'vendor/crop.js')
(root/'app.js').write_text(bundle('packaging/mobile.js')+'\n'+bundle(str(temp/'app.js')))
