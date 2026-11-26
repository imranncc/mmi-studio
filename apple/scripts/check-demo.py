"""Run from an extracted demo tree before building. Never follow linked files."""
from pathlib import Path
import json, re, struct, sys
root=Path(__file__).resolve().parents[1]
denied=re.compile(r'(^|/)(\.env|\.dev\.vars|\.git/|\.swiftpm/|\.build/|\.npmrc|build/|runtime/|models/|exports/|xcuserdata/|host\.json|active\.json|pending\.json|status\.json|.*\.(log|wav|m4a|webm|mp4|har|pem|p12|key|mobileprovision|zip|gz|tar|7z|bz2|xz|tgz|rar|dmg|db|sqlite|xcuserstate)$)',re.I)
marker=re.compile(r'/(?:Users|home)/[^/]+/|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}|github_pat_[\w-]{15,}|gh[pousr]_[\w-]{18,}|sk-[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY|DEVELOPMENT_TEAM\s*=\s*[A-Z0-9]{8,}',re.I)
count=0
for p in root.rglob('*'):
    rel=p.relative_to(root).as_posix()
    if p.is_symlink() or denied.search(rel):sys.exit('Exclude '+rel)
    if p.is_dir():continue
    if not p.is_file():sys.exit('Unexpected entry '+rel)
    count+=1
    raw=p.read_bytes()
    if p.suffix=='.png':
        if not raw.startswith(b'\x89PNG\r\n\x1a\n'):sys.exit('Invalid image '+rel)
        i=8
        while i<len(raw):
            size=int.from_bytes(raw[i:i+4],'big')
            if raw[i+4:i+8] not in {b'IHDR',b'IDAT',b'IEND',b'sRGB',b'gAMA',b'pHYs',b'cHRM',b'iCCP',b'PLTE',b'tRNS'}:sys.exit('Inspect image metadata '+rel)
            i+=12+size
        if i!=len(raw):sys.exit('Invalid length '+rel)
    elif marker.search(raw.decode()):sys.exit('Review sensitive value in '+rel)
catalog=root/'Resources/Assets.xcassets/AppIcon.appiconset'
images=json.loads((catalog/'Contents.json').read_text())['images']
for image in images:
    dim=int(image['size'].split('x')[0])*int(image.get('scale','1x')[0])
    if struct.unpack('>II',(catalog/image['filename']).read_bytes()[16:24])!=(dim,dim):sys.exit('Wrong icon dimensions')
print('Checked',count,'files and',len(images),'icon entries')
