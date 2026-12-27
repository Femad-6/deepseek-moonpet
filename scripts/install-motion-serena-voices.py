"""Normalize selected-A clips and map them to the four built-in motion packs."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import wave

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT/'voice-packs/motion-serena-20261108'
manifest = json.loads((SOURCE/'generation.json').read_text(encoding='utf-8'))
normalized = SOURCE/'normalized'
normalized.mkdir(exist_ok=True)
clips = {}
for clip in manifest['clips']:
    target = normalized/clip['file']
    if not target.exists():
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-n', '-i', str(SOURCE/clip['file']),
            '-af', 'loudnorm=I=-18:TP=-1.5:LRA=7', '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', str(target)], check=True)
    with wave.open(str(target)) as audio:
        assert audio.getnchannels()==1 and audio.getframerate()==24000 and audio.getsampwidth()==2
        seconds = audio.getnframes()/audio.getframerate()
        assert 0.7 < seconds < 15
    clips[clip['id']] = {**clip, 'seconds':round(seconds,3), 'sha256':hashlib.sha256(target.read_bytes()).hexdigest()}
for character in ['whale', 'sakura', 'stella', 'yuzu']:
    pack = ROOT/'assets/packs'/character
    definitions = json.loads((pack/'motions.json').read_text(encoding='utf-8'))
    destination = pack/'motions/audio'
    destination.mkdir(exist_ok=True)
    used = []
    for action in definitions:
        key = f'{character}-{action["id"]}' if action['id'] in ['personal','hug'] else action['id']
        clip = clips[key]
        name = action['id']+'.wav'
        shutil.copyfile(normalized/clip['file'], destination/name)
        action['voice'] = {'file':name, 'text':clip['text'], 'seconds':clip['seconds']}
        used.append({**clip, 'file':name})
    (pack/'motions.json').write_text(json.dumps(definitions,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    provenance = {**{k:v for k,v in manifest.items() if k!='clips'}, 'normalizedTargetLufs':-18, 'clips':used}
    (destination/'SOURCE.json').write_text(json.dumps(provenance,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('Installed selected-A audio for all 24 motions; normal click voice packs unchanged.')
