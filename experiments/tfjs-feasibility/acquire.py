"""Fetch only publisher-versioned public artifacts; never photos from user storage."""
import hashlib, io, json, pathlib, tarfile, urllib.request
ROOT = pathlib.Path(__file__).resolve().parent
records = []
for group, model in [('detector','face-detection/tfJs/short/1'), ('mesh','face-landmarks-detection/tfJs/attention-mesh/1')]:
    url = 'https://www.kaggle.com/api/v1/models/mediapipe/' + model + '/download'
    with urllib.request.urlopen(url, timeout=45) as response:
        payload = response.read(12_000_001)
    assert len(payload) <= 12_000_000
    with tarfile.open(fileobj=io.BytesIO(payload), mode='r:gz') as archive:
        for member in archive.getmembers():
            if member.isdir(): continue
            name = pathlib.PurePosixPath(member.name).name
            assert member.isfile() and name in ('model.json','group1-shard1of1.bin') and member.size < 10_000_000, member.name
            data = archive.extractfile(member).read()
            path = ROOT/'assets'/group/name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            records.append({'path': str(path.relative_to(ROOT)), 'source': url, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(), 'publisherLicense':'Apache-2.0 (Kaggle variation card)'})
    model_json = json.loads((ROOT/'assets'/group/'model.json').read_text())
    assert all(p == 'group1-shard1of1.bin' for m in model_json['weightsManifest'] for p in m['paths'])
(ROOT/'evidence').mkdir(exist_ok=True)
(ROOT/'evidence/model-inventory.json').write_text(json.dumps(records,indent=2))
print(json.dumps(records,indent=2))
