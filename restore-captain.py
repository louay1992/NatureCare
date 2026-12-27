# Reproduce the signed release using the public v2/v3 signature, ZIP alignment
# and directory entries. All compressed file payloads come from the CI artifact.
from pathlib import Path
import base64, json, hashlib, zlib, zipfile, io
if not __debug__: raise RuntimeError("Run Python without optimization")
p=json.loads(Path('captain-public-signature.json').read_text())
unsigned=Path('candidate/NatureCare-Captain-4.1.8-UNSIGNED.apk').read_bytes()
assert hashlib.sha256(unsigned).hexdigest()==p['unsigned']
assert Path('candidate/SOURCE_COMMIT.txt').read_text().strip()==p['source']
ops=json.loads(zlib.decompress(base64.b64decode(p['delta'],validate=True)))
apk=b''.join(base64.b64decode(header,validate=True)+unsigned[i:i+n] for header,i,n in ops)
assert len(apk)==p['size'] and hashlib.sha256(apk).hexdigest()==p['signed']
with zipfile.ZipFile(io.BytesIO(unsigned)) as before, zipfile.ZipFile(io.BytesIO(apk)) as after:
    import re
    assert len(set(after.namelist()))==len(after.namelist())
    assert set(after.namelist())<=set(before.namelist())
    for name in set(before.namelist())-set(after.namelist()):
        assert re.fullmatch('META-INF/(MANIFEST[.]MF|[A-Za-z0-9_-]+[.](RSA|DSA|EC|SF))',name)
    assert all(before.read(n)==after.read(n) for n in after.namelist())
Path('Delivery-Captain-4.1.8.apk').write_bytes(apk)

