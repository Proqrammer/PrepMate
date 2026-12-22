"""WAV sentences → one MP3. Started by mp3.service.js: python encode.py <out.mp3>.

stdin: for each sentence 4 bytes length (little endian) + a WAV file; the MP3 is finished when stdin closes.
"""
import io
import struct
import sys

import soundfile
import soxr

RATE = 24000

source = sys.stdin.buffer
with soundfile.SoundFile(sys.argv[1], "w", samplerate=RATE, channels=1, format="MP3") as out:
    while len(size := source.read(4)) == 4:
        samples, rate = soundfile.read(io.BytesIO(source.read(struct.unpack("<I", size)[0])), dtype="float32")
        out.write(samples if rate == RATE else soxr.resample(samples, rate, RATE))
