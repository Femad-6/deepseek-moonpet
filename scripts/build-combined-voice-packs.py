"""Bundle the existing encouragement recordings and their matching action clips."""
import csv
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKS = ROOT / 'assets/packs'
SOURCES = ROOT / 'voice-packs/qwen-soft-20261024'
MAPLE = ROOT / 'work/maple-actions-20261118/kokoro-en-maple'


def load(file):
    return json.loads(file.read_text(encoding='utf-8-sig'))


def write(file, data):
    file.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


serena = {}
for character in ('whale', 'sakura', 'stella', 'yuzu'):
    pack = PACKS / character
    for action in load(pack / 'motions.json'):
        key = action['id']
        if key in ('hug', 'personal'):
            key = f'{character}-{key}'
        voice = action['voice']
        serena.setdefault(key, (pack / 'motions/audio' / voice['file'], voice['text'], voice['seconds']))

with (MAPLE / 'script.csv').open(encoding='utf-8-sig', newline='') as file:
    maple = {
        row['clip']: (MAPLE / 'voices' / f"{row['clip']}.wav", row['english'], float(row['sec']))
        for row in csv.DictReader(file)
    }

assert len(serena) == 9 and set(serena) == set(maple)
for pack_id, source_id, name, entries in [
    ('moonpet-serena', 'kokoro-zh-female-001', 'Serena · 中文动作与鼓励', serena),
    ('moonpet-maple', 'kokoro-en-maple', 'Maple · 英文动作与鼓励', maple),
]:
    source = SOURCES / source_id
    target = PACKS / pack_id
    audio = target / 'motions/audio'
    audio.mkdir(parents=True, exist_ok=True)
    clips = list((source / 'voices').glob('*.wav'))
    assert len(clips) == 25
    for clip in clips:
        (target / 'voices').mkdir(exist_ok=True)
        shutil.copyfile(clip, target / 'voices' / clip.name)
    for name_in_pack in ('script.csv', 'SOURCE.md', 'generation.json'):
        shutil.copyfile(source / name_in_pack, target / name_in_pack)
    write(target / 'pack.json', {**load(source / 'pack.json'), 'id': pack_id, 'displayName': name,
                                 'description': '25 句点击鼓励与 9 句专属动作台词。'})
    catalog = {}
    for key, (file, text, seconds) in entries.items():
        new_name = f'{key}.wav'
        shutil.copyfile(file, audio / new_name)
        catalog[key] = {'file': new_name, 'text': text, 'seconds': seconds}
    write(target / 'motion-voices.json', catalog)
    if pack_id == 'moonpet-maple':
        shutil.copyfile(MAPLE / 'generation.json', audio / 'SOURCE.json')
    else:
        write(audio / 'SOURCE.json', {'voice': 'Serena', 'sources': [f'{c}/motions/audio/SOURCE.json' for c in ('whale','sakura','stella','yuzu')]})
    print(f'{pack_id}: {len(clips)} encouragement lines, {len(catalog)} action lines')
