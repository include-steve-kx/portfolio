"""Hash the final distributable media; keep source and artifact hashes distinct."""
from pathlib import Path
import json, hashlib

root=Path(__file__).resolve().parents[1]
public=root/'public'
media=public/'work-media'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()

# Origin comments change file bytes, not source pixels. Retain the original source fingerprint.
for project in ['fieldframe','retarget-lab']:
    path=media/project/'assets.json'
    data=json.loads(path.read_text())
    for asset in data['assets']:
        asset.setdefault('sourceBytesSha256',asset.get('original',{}).get('sha256'))
        for key in ['original','preview','thumbnail']:
            if not asset.get(key): continue
            file=root/asset[key]['path']
            asset[key]['sha256']=sha(file)
            asset[key]['bytes']=file.stat().st_size
        asset['metadataOperation']='Source/origin annotation added to distributable copies. Source repository files stay unchanged; sourceBytesSha256 identifies the source before annotation.'
    path.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')

stories=json.loads((root/'src/data/stories.json').read_text())
frames=[]
for project in stories:
    for track in project['tracks']:
        for frame in track['frames']:
            frames.append(dict(project=project['id'],track=track['id'],id=frame['id'],label=frame['label'],image=frame['image'],thumbnail=frame['thumbnail'],width=frame['width'],height=frame['height'],source={k:frame[k] for k in ['sourceKind','sourceLabel','sourceDigest','commit','date','status'] if frame.get(k)},conditions={**track.get('conditions',{}),**frame.get('conditions',{})},synthetic=frame.get('synthetic',False),capture=frame.get('capture')))

files=[]
for path in sorted(media.rglob('*')):
    if not path.is_file() or path.name=='manifest.json': continue
    files.append(dict(path=str(path.relative_to(public)),sha256=sha(path),bytes=path.stat().st_size))
data=dict(schema=1,preparedOn='2026-12-08',projectCount=len(stories),frameCount=len(frames),hashStage='Final distributable bytes, after source/origin metadata. Owning source fingerprints identify the pre-capture input separately.',frames=frames,files=files)
(media/'manifest.json').write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
print(f"Final media manifest: {len(stories)} projects, {len(frames)} frames, {len(files)} files, {sum(f['bytes'] for f in files):,} bytes.")
