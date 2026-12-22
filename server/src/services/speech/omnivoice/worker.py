"""OmniVoice (k2-fsa, code Apache-2.0, weights CC-BY-NC) as a small helper process of speech.service.js.

Started by process.js: python worker.py <model dir>. One JSON object per line.
In:  {"id", "text", "voice": "az-female", "lang": "az"}
Out: {"ready": true} once, then {"id", "rate", "pcm": base64 int16} or {"id", "error"}.
Ends when stdin closes. The speakers (refs/*.wav) are synthetic: made by the model itself, no real person.
"""
import base64
import json
import os
import re
import sys

# Offline, and no extra code from the model hub at run time.
os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", USE_HUB_KERNELS="0", TOKENIZERS_PARALLELISM="false")
out = sys.stdout
sys.stdout = sys.stderr  # libraries may print; only JSON goes to the parent

import numpy as np  # noqa: E402
import torch  # noqa: E402
from num2words import num2words  # noqa: E402
from omnivoice import OmniVoice  # noqa: E402
from transformers.utils import logging  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
STEPS = 16
POINT = {"tr": "virgül", "az": "vergül", "lt": "kablelis"}
PERCENT = {"tr": "yüzde {}", "az": "{} faiz", "lt": "{} procentų"}


def send(message):
    out.write(json.dumps(message) + "\n")
    out.flush()


def words(number, lang):
    whole, _, part = number.replace(",", ".").partition(".")
    if len(whole) > 12 or len(part) > 6:
        return number
    said = num2words(int(whole), lang=lang)
    return f"{said} {POINT[lang]} {num2words(int(part), lang=lang)}" if part else said


def spoken(text, lang):
    """Numbers as words: the model reads digits unreliably."""
    number = r"\d+(?:[.,]\d+(?![.,]?\d))?"
    text = re.sub(rf"%\s?({number})|({number})\s?%", lambda m: PERCENT[lang].format(m[1] or m[2]), text)
    text = re.sub(number, lambda m: words(m[0], lang), text)
    if lang == "tr":  # measured: "Çalışanlar" is read as "Kalaşanlar", "çalışanlar" is right
        text = re.sub(r"Ç(?=[a-zçğıöşü])", "ç", text)
        if text[1:2].islower():
            text = text[0].replace("İ", "i").replace("I", "ı").lower() + text[1:]
    return text


def main():
    if not torch.cuda.is_available():
        raise SystemExit("no NVIDIA graphics card")
    logging.disable_progress_bar()
    model = OmniVoice.from_pretrained(sys.argv[1], device_map="cuda:0", dtype=torch.float16)
    with open(os.path.join(HERE, "refs", "refs.json"), encoding="utf-8") as file:
        texts = json.load(file)
    prompts = {}

    def speak(text, voice, lang):
        if voice not in prompts:
            prompts[voice] = model.create_voice_clone_prompt(ref_audio=os.path.join(HERE, "refs", f"{voice}.wav"), ref_text=texts[lang])
            torch.cuda.empty_cache()  # reading the speaker needs 2 GB more for a moment
        torch.manual_seed(3)  # the same sentence always sounds the same
        return model.generate(text=spoken(text, lang), language=lang, voice_clone_prompt=prompts[voice], num_step=STEPS)[0]

    speak("Bir.", "tr-female", "tr")  # the first run is slow: do it now
    send({"ready": True})
    for line in sys.stdin:
        job = json.loads(line)
        try:
            audio = speak(job["text"], job["voice"], job["lang"])
            if len(audio) < 0.15 * model.sampling_rate or np.abs(audio).max() < 0.01:
                raise ValueError("no sound was made")
            pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
            send({"id": job["id"], "rate": model.sampling_rate, "pcm": base64.b64encode(pcm).decode()})
        except Exception as error:  # noqa: BLE001 - reported to the parent, which uses another voice
            torch.cuda.empty_cache()
            send({"id": job["id"], "error": f"{type(error).__name__}: {error}"[:500]})


main()
