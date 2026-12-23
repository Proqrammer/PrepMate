"""Writes down a lecture recording with Whisper large-v3-turbo (OpenAI, MIT licence) on the graphics card.

Started by transcribe.js: python worker.py <model dir> <audio file> [languages, "en,az"]. One JSON object per line:
{"total": seconds}, {"done": seconds} …, then {"text", "language"} or {"error"}. Ends when stdin closes.
"""
import ctypes
import json
import os
import sys
import threading
import time
import zlib

os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false")
out = sys.stdout
sys.stdout = sys.stderr  # libraries may print; only JSON goes to the parent


def stop_with_parent():
    """Ends when the parent closes stdin. Uses PeekNamedPipe on Windows so library imports cannot deadlock."""
    if sys.platform == "win32":
        import msvcrt

        kernel = ctypes.WinDLL("kernel32")
        pipe = ctypes.c_void_p(msvcrt.get_osfhandle(0))
        while kernel.PeekNamedPipe(pipe, None, 0, None, None, None):
            time.sleep(1)
    else:
        while sys.stdin.read(1):
            pass
    os._exit(1)


threading.Thread(target=stop_with_parent, daemon=True).start()

import av  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from transformers import WhisperForConditionalGeneration, WhisperProcessor  # noqa: E402
from transformers.utils import logging  # noqa: E402

RATE = 16000
LONGEST = 29 * RATE
SHORTEST = 15 * RATE
FRAME = RATE // 50  # 20 ms
BATCH = 8
PARAGRAPH = 600  # characters


def send(message):
    out.write(json.dumps(message) + "\n")
    out.flush()


def read_audio(path):
    parts = []
    with av.open(path) as container:
        if not container.streams.audio:
            raise ValueError("no sound in the file")
        resampler = av.AudioResampler(format="s16", layout="mono", rate=RATE)
        for frame in container.decode(audio=0):
            parts += [f.to_ndarray().reshape(-1) for f in resampler.resample(frame)]
        parts += [f.to_ndarray().reshape(-1) for f in resampler.resample(None)]
    return np.concatenate(parts).astype(np.float32) / 32768 if parts else np.zeros(0, np.float32)


def cut(audio):
    """Pieces of 15 to 29 s that end in the quietest moment, so no word is cut in two."""
    count = len(audio) // FRAME
    loud = np.sqrt((audio[: count * FRAME].reshape(count, FRAME) ** 2).mean(axis=1))
    smooth = np.convolve(loud, np.ones(15) / 15, mode="same")  # 0.3 s: a pause, not a gap between sounds
    pieces, start = [], 0
    while len(audio) - start > LONGEST:
        first = (start + SHORTEST) // FRAME
        end = (first + int(np.argmin(smooth[first : (start + LONGEST) // FRAME]))) * FRAME
        pieces.append((start, end))
        start = end
    pieces.append((start, len(audio)))
    quiet = max(0.002, float(np.percentile(loud, 95)) * 0.06) if count else 0
    return [(a, b, bool((loud[a // FRAME : b // FRAME] > quiet).mean() > 0.04)) for a, b in pieces]


def repeats(text):
    data = text.encode()
    return len(data) > 200 and len(data) / len(zlib.compress(data)) > 2.6


def paragraphs(texts):
    blocks, block = [], ""
    for text in texts:
        block = f"{block} {text}".strip()
        if len(block) >= PARAGRAPH and block[-1] in ".!?…":
            blocks.append(block)
            block = ""
    return "\n\n".join(blocks + ([block] if block else []))


def main():
    if not torch.cuda.is_available():
        raise SystemExit("no NVIDIA graphics card")
    logging.set_verbosity_error()
    logging.disable_progress_bar()
    audio = read_audio(sys.argv[2])
    send({"total": round(len(audio) / RATE)})
    pieces = cut(audio)
    processor = WhisperProcessor.from_pretrained(sys.argv[1])
    model = WhisperForConditionalGeneration.from_pretrained(sys.argv[1], dtype=torch.float16).to("cuda:0").eval()

    def features(batch):
        data = processor([audio[a:b] for a, b, _ in batch], sampling_rate=RATE, return_tensors="pt")
        return data.input_features.to("cuda:0", torch.float16)

    def write(inputs, language, **options):
        try:
            ids = model.generate(inputs, language=language, task="transcribe", max_new_tokens=440, **options)
        except torch.cuda.OutOfMemoryError:
            torch.cuda.empty_cache()
            if len(inputs) == 1:
                raise
            return [text for one in inputs.split(1) for text in write(one, language, **options)]
        return [text.strip() for text in processor.batch_decode(ids, skip_special_tokens=True)]

    def languages_of(inputs):
        """Language of each piece; with a list of languages, the most likely one of these."""
        if len(sys.argv) < 4:
            return [processor.tokenizer.decode([int(i)]).strip("<|>") for i in model.detect_language(inputs).reshape(-1)]
        known = model.generation_config.lang_to_id
        allowed = [name for name in sys.argv[3].split(",") if name and f"<|{name}|>" in known]
        if not allowed:
            return [processor.tokenizer.decode([int(i)]).strip("<|>") for i in model.detect_language(inputs).reshape(-1)]
        start = torch.full((len(inputs), 1), model.generation_config.decoder_start_token_id, device=inputs.device)
        with torch.no_grad():
            scores = model(input_features=inputs, decoder_input_ids=start).logits[:, -1]
        return [allowed[int(i)] for i in scores[:, [known[f"<|{name}|>"] for name in allowed]].argmax(-1)]

    spoken = [piece for piece in pieces if piece[2]]
    if not spoken:
        send({"text": "", "language": None})
        return
    # One language for the whole lecture: the most frequent one in pieces spread over it.
    sample = spoken[:: max(1, len(spoken) // BATCH)][:BATCH]
    found = languages_of(features(sample))
    language = max(set(found), key=found.count)

    texts = []
    for i in range(0, len(spoken), BATCH):
        batch = spoken[i : i + BATCH]
        inputs = features(batch)
        for n, text in enumerate(write(inputs, language, do_sample=False)):
            if repeats(text):  # the model got stuck in a loop: once more, less strictly
                torch.manual_seed(3)
                text = write(inputs[n : n + 1], language, do_sample=True, temperature=0.5)[0]
                if repeats(text):
                    continue
            if text:
                texts.append(text)
        send({"done": round(batch[-1][1] / RATE)})
    send({"text": paragraphs(texts), "language": language})


try:
    main()
except (Exception, SystemExit) as error:  # noqa: BLE001 - reported to the parent
    send({"error": f"{type(error).__name__}: {error}"[:500]})
