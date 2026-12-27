"""Finish the selected A voice, preserving the three approved audition clips."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path

os.environ.update(USE_TF='0', USE_FLAX='0', HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1')
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'voice-packs/motion-serena-20261108'
spec = importlib.util.spec_from_file_location('audition', ROOT/'scripts/make-motion-voice-auditions.py')
audition = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audition)
LINES = [
    ('wave', '你好呀，见到你真开心。'),
    ('stretch', '唔，陪我伸个懒腰，好不好？'),
    ('yawn', '有一点点困啦，你也记得休息哦。'),
    ('look', '让我看看，你在忙什么呀？'),
    ('hop', '嘿，轻轻跳一下，开心满满。'),
    ('whale-hug', '抱抱小鲸鱼，心情也变好啦。'),
    ('sakura-personal', '整理一下蝴蝶结，好看吗？'),
    ('stella-personal', '谢谢你的陪伴，愿你今天顺顺利利。'),
    ('yuzu-personal', '扶好小帽子，元气满满。'),
]


def main():
    import numpy as np
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel
    OUT.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(4)
    if not torch.cuda.is_available():
        raise RuntimeError('CUDA unavailable')
    model = None
    instruction = audition.VOICES[0][3]
    records = []
    for index, (clip, text) in enumerate(LINES):
        target = OUT/f'{clip}.wav'
        source = ROOT/f'voice-packs/motion-auditions-20261108/a-serena-soft-{clip}.wav'
        if not target.exists():
            if source.exists():
                target.write_bytes(source.read_bytes())
            else:
                if model is None:
                    model = Qwen3TTSModel.from_pretrained(str(audition.MODEL), device_map='cuda:0', dtype=torch.bfloat16, attn_implementation='sdpa')
                torch.manual_seed(20261108+index)
                print(f'Generating {clip}', flush=True)
                with torch.inference_mode():
                    wavs, rate = model.generate_custom_voice(text=text, language='Chinese', speaker='Serena', instruct=instruction,
                        max_new_tokens=220, do_sample=True, temperature=0.65, top_p=0.9, repetition_penalty=1.1)
                samples = np.asarray(wavs[0], dtype='float32')
                assert rate == 24000 and samples.ndim == 1 and np.isfinite(samples).all() and 0.7 < len(samples)/rate < 14
                peak = float(abs(samples).max())
                if peak > 0.95:
                    samples *= 0.95/peak
                sf.write(target, np.concatenate([samples, np.zeros(9600,dtype='float32')]), rate, subtype='PCM_16')
        samples, rate = sf.read(target, dtype='float32')
        assert rate == 24000 and samples.ndim == 1 and np.isfinite(samples).all() and np.sqrt(np.mean(samples**2)) > 0.001
        records.append({'id':clip,'text':text,'file':target.name,'seconds':round(len(samples)/rate,3),
            'approvedAudition':source.exists(),'seed':20261108+index,'sha256':hashlib.sha256(target.read_bytes()).hexdigest()})
        print(f'Ready {clip}: {len(samples)/rate:.2f}s',flush=True)
    manifest = {'model':'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice','revision':audition.REVISION if hasattr(audition,'REVISION') else '0c0e3051f131929182e2c023b9537f8b1c68adfe',
        'speaker':'Serena','instruction':instruction,'sampleRate':24000,'voiceCloning':False,
        'temperature':0.65,'topP':0.9,'repetitionPenalty':1.1,'clips':records}
    (OUT/'generation.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('COMPLETE: nine selected-A motion clips',flush=True)


if __name__ == '__main__':
    main()
