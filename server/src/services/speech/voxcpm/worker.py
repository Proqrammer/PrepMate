"""VoxCPM2 (openbmb/VoxCPM2, Apache-2.0) + Anadil Azerbaijani LoRA (Anadilorg/Anadil_Azerbaijani_TTS, MIT).

Started by process.js: python worker.py <model dir> <az-lora dir> <speakers dir>. One JSON object per line.
In:  {"id", "text", "voice": "female" | "male", "lang": "az" | "tr"}
Out: {"ready": true} once, then {"id", "rate", "pcm": base64 int16} or {"id", "error"}.
Ends when stdin closes. Synthetic speakers are created locally via VoxCPM2 Voice Design (no human recording).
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
import soundfile as sf  # noqa: E402
import torch  # noqa: E402
from num2words import num2words  # noqa: E402
from voxcpm.core import VoxCPM  # noqa: E402
from voxcpm.model.voxcpm2 import LoRAConfig  # noqa: E402

STEPS = 8
CFG = 2.0
MAX_STEPS = 1024  # text and sound of one sentence together (a step is 0.16 s of sound); the library reserves 8192
POINT = {"tr": "virgül", "az": "vergül"}
PERCENT = {"tr": "yüzde {}", "az": "{} faiz"}
DESIGNS = {
    "female": ("(A young woman, calm, clear and warm voice)Merhaba, ders notlarını birlikte okuyoruz.", 3),
    "male": ("(A young man, calm, clear and steady voice)Merhaba, ders notlarını birlikte okuyoruz.", 7),
}


def send(message):
    out.write(json.dumps(message) + "\n")
    out.flush()


def words(number, lang):
    whole, _, part = number.replace(",", ".").partition(".")
    if len(whole) > 12 or len(part) > 6:
        return number
    try:
        said = num2words(int(whole), lang=lang)
        return f"{said} {POINT[lang]} {num2words(int(part), lang=lang)}" if part else said
    except (NotImplementedError, ValueError, KeyError):
        return number


def spoken(text, lang):
    """Numbers as words so digits are pronounced consistently."""
    if lang not in POINT:
        return text
    number = r"\d+(?:[.,]\d+(?![.,]?\d))?"
    text = re.sub(rf"%\s?({number})|({number})\s?%", lambda m: PERCENT[lang].format(m[1] or m[2]), text)
    return re.sub(number, lambda m: words(m[0], lang), text)


class Recorded:
    """Records a function's work on the graphics card once (CUDA graph) and replays it without Python in between.

    Only for functions whose inputs always have the same shapes. The Python around every small step took
    most of the time: a 3 s sentence needed 9 s before and about 1 s with this.
    """

    pool = None

    def __init__(self, work):
        self.work, self.graph = work, None

    def record(self, args):
        self.inputs = [value.clone() for value in args]
        for _ in range(2):
            self.work(*self.inputs)
        torch.cuda.synchronize()
        Recorded.pool = Recorded.pool or torch.cuda.graph_pool_handle()
        self.graph = torch.cuda.CUDAGraph()
        with torch.cuda.graph(self.graph, pool=Recorded.pool):
            self.output = self.work(*self.inputs)

    def __call__(self, *args):
        if self.graph is None:
            self.record(args)
        for kept, value in zip(self.inputs, args):
            kept.copy_(value)
        self.graph.replay()
        return self.output.clone()


def speed_up(tts):
    """Smaller memory for the sentence, and recorded steps. Written for voxcpm 2.0.3 (install.ps1)."""
    for lm in (tts.base_lm, tts.residual_lm):
        lm.kv_cache = None
        torch.cuda.empty_cache()
        lm.setup_cache(1, MAX_STEPS, tts.device, tts._dtype())
        lm.forward_step = Recorded(lm.forward_step)

    decoder, solvers = tts.feat_decoder, {}

    def decode(mu, n_timesteps, patch_size, cond, cfg_value):
        noise = torch.randn((mu.shape[0], decoder.in_channels, patch_size), device=mu.device, dtype=mu.dtype)
        if n_timesteps not in solvers:
            times = torch.linspace(1, 0, n_timesteps + 1, device=mu.device, dtype=mu.dtype)
            times = times + (torch.cos(torch.pi / 2 * times) - 1 + times)
            solvers[n_timesteps] = Recorded(lambda x, mu, cond: decoder.solve_euler(x=x, t_span=times, mu=mu, cond=cond, cfg_value=cfg_value))
        return solvers[n_timesteps](noise, mu, cond)

    decoder.forward = decode
    encode = tts.feat_encoder.forward
    encode_step = Recorded(encode)
    tts.feat_encoder.forward = lambda x: encode_step(x) if x.shape[1] == 1 else encode(x)


def ensure_speakers(model, speakers_dir):
    """Build synthetic Voice Design reference clips once so every sentence keeps a stable voice."""
    os.makedirs(speakers_dir, exist_ok=True)
    model.set_lora_enabled(False)
    caches = {}
    for name, (prompt, seed) in DESIGNS.items():
        wav_path = os.path.join(speakers_dir, f"{name}.wav")
        if not os.path.isfile(wav_path):
            torch.manual_seed(seed)
            sample = model.generate(text=prompt, cfg_value=CFG, inference_timesteps=10)
            sf.write(wav_path, sample, model.tts_model.sample_rate)
            torch.cuda.empty_cache()
        caches[name] = model.tts_model.build_prompt_cache(reference_wav_path=wav_path)
    return caches


def main():
    if not torch.cuda.is_available():
        raise SystemExit("no NVIDIA graphics card")
    model_dir, lora_dir, speakers_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(os.path.join(lora_dir, "lora_config.json"), encoding="utf-8") as file:
        lora_config = LoRAConfig(**json.load(file)["lora_config"])  # the library's default size does not fit these weights
    model = VoxCPM(
        voxcpm_model_path=model_dir,
        zipenhancer_model_path=None,
        enable_denoiser=False,
        optimize=False,
        device="cuda:0",
        lora_config=lora_config,
        lora_weights_path=lora_dir,
    )
    rate = int(model.tts_model.sample_rate)
    caches = ensure_speakers(model, speakers_dir)
    speed_up(model.tts_model)

    def speak(text, voice, lang):
        model.set_lora_enabled(lang == "az")
        cache = caches.get(voice) or caches["female"]
        torch.manual_seed(3)  # the same sentence always sounds the same
        wav_tensor, _, _ = model.tts_model.generate_with_prompt_cache(
            target_text=spoken(text, lang),
            prompt_cache=cache,
            inference_timesteps=STEPS,
            cfg_value=CFG,
        )
        return wav_tensor.squeeze(0).detach().cpu().float().numpy()

    speak("Bir.", "female", "tr")  # records the steps before announcing ready
    torch.cuda.empty_cache()
    send({"ready": True})
    for line in sys.stdin:
        job = json.loads(line)
        try:
            audio = speak(job["text"], job["voice"], job["lang"])
            if len(audio) < 0.15 * rate or np.abs(audio).max() < 0.01:
                raise ValueError("no sound was made")
            pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
            send({"id": job["id"], "rate": rate, "pcm": base64.b64encode(pcm).decode()})
        except Exception as error:  # noqa: BLE001 - reported to the parent, which uses another voice
            torch.cuda.empty_cache()
            send({"id": job["id"], "error": f"{type(error).__name__}: {error}"[:500]})


main()
