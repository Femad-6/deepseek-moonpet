"""Create preview-only sweet Chinese motion voices using the local Qwen3 model."""
import hashlib
import json
import os
import time
from pathlib import Path

os.environ['USE_TF'] = '0'
os.environ['USE_FLAX'] = '0'
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TRANSFORMERS_OFFLINE'] = '1'

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / 'work/qwen-tts-model'
OUT = ROOT / 'voice-packs/motion-auditions-20261108'
LINES = [
    ('wave', '招手', '你好呀，见到你真开心。'),
    ('stretch', '伸懒腰', '唔，陪我伸个懒腰，好不好？'),
    ('yawn', '哈欠', '有一点点困啦，你也记得休息哦。'),
]
VOICES = [
    ('a-serena-soft', 'A · 甜软轻柔', 'Serena', '甜美柔软的中文女声，语气温柔亲近，像可爱的桌面伙伴轻声陪伴。带着轻轻的微笑，自然说话，音高稍高而舒适，声音清澈柔和，语速舒缓，咬字清楚，句尾轻柔，短句自然换气。'),
    ('b-vivian-bright', 'B · 明亮活泼', 'Vivian', '甜美明亮的中文女声，轻快亲切，像活泼可爱的桌面伙伴开心地打招呼。声音清澈，带笑意和轻微俏皮感，语速自然，吐字清晰，语气有自然起伏，句尾轻盈柔和。'),
]


def main():
    import numpy as np
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    OUT.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(4)
    if not torch.cuda.is_available():
        raise RuntimeError('Local CUDA is unavailable')
    started = time.monotonic()
    model = Qwen3TTSModel.from_pretrained(str(MODEL), device_map='cuda:0',
        dtype=torch.bfloat16, attn_implementation='sdpa')
    print(f'Model ready in {time.monotonic()-started:.1f}s', flush=True)
    manifest = {'purpose': 'audition only; not installed in MoonPet',
        'model': 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice',
        'revision': '0c0e3051f131929182e2c023b9537f8b1c68adfe',
        'voiceCloning': False, 'sampleRate': 24000, 'variants': []}
    for variant, label, speaker, instruction in VOICES:
        clips, sequence = [], []
        for index, (action, action_name, text) in enumerate(LINES):
            target = OUT / f'{variant}-{action}.wav'
            seed = 20261108 + index
            if not target.exists():
                torch.manual_seed(seed)
                clip_started = time.monotonic()
                print(f'Generating {variant}/{action}: {text}', flush=True)
                with torch.inference_mode():
                    wavs, rate = model.generate_custom_voice(text=text, language='Chinese',
                        speaker=speaker, instruct=instruction, max_new_tokens=220,
                        do_sample=True, temperature=0.65, top_p=0.9, repetition_penalty=1.1)
                if rate != 24000:
                    raise RuntimeError(f'Unexpected sample rate {rate}')
                samples = np.asarray(wavs[0], dtype='float32')
                if samples.ndim != 1 or not np.isfinite(samples).all() or not 0.7 < len(samples)/rate < 16:
                    raise RuntimeError(f'Invalid generation {target.name}')
                peak = float(np.abs(samples).max())
                if peak > 0.95:
                    samples *= 0.95 / peak
                samples = np.concatenate([samples, np.zeros(9600, dtype='float32')])
                sf.write(target, samples, rate, subtype='PCM_16')
                print(f'Saved {target.name}, {len(samples)/rate:.2f}s in {time.monotonic()-clip_started:.1f}s', flush=True)
            samples, rate = sf.read(target, dtype='float32')
            if rate != 24000 or samples.ndim != 1 or not np.isfinite(samples).all() or np.sqrt(np.mean(samples**2)) < 0.001:
                raise RuntimeError(f'Invalid audio {target.name}')
            sequence.extend([samples, np.zeros(12000, dtype='float32')])
            clips.append({'action': action, 'actionName': action_name, 'text': text,
                'file': target.name, 'seconds': round(len(samples)/rate, 3), 'seed': seed,
                'sha256': hashlib.sha256(target.read_bytes()).hexdigest()})
        preview = OUT / f'{variant}.wav'
        # The audition is a three-line sequence, not an installed voice pack.
        sf.write(preview, np.concatenate(sequence), 24000, subtype='PCM_16')
        manifest['variants'].append({'id': variant, 'label': label, 'speaker': speaker,
            'instruction': instruction, 'preview': preview.name, 'clips': clips})
        (OUT/'audition.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(f'COMPLETE: two auditions, six action clips, elapsed {time.monotonic()-started:.1f}s', flush=True)


if __name__ == '__main__':
    main()
