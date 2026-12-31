# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = ["faster-whisper==1.2.1"]
# ///

import io
import json
import os
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from faster_whisper import WhisperModel
from huggingface_hub import snapshot_download

SAMPLE_RATE = 16000
MAX_SECONDS = 12
MAX_BYTES = 44 + SAMPLE_RATE * MAX_SECONDS * 2
MODEL = "mrdoanit/PhoWhisper-small-ct2-int8"
REVISION = "b22e27c9824bf6b02149606be8c4411ceb5dd59f"


def read_audio(body):
    with wave.open(io.BytesIO(body), "rb") as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, SAMPLE_RATE):
            raise ValueError("Invalid PCM format")
        frames = wav.getnframes()
        if not SAMPLE_RATE // 4 <= frames <= SAMPLE_RATE * MAX_SECONDS:
            raise ValueError("Invalid duration")
        samples = wav.readframes(frames)
        if len(samples) != 2 * frames:
            raise ValueError("Truncated PCM data")
    signal = np.frombuffer(samples, dtype="<i2").astype(np.float32) / 32768
    signal -= signal.mean()
    level = float(np.percentile(np.abs(signal), 95))
    if level < 0.0003:
        return None
    peak = float(np.max(np.abs(signal)))
    gain = min(8.0, 0.12 / level, 0.95 / peak)
    return signal * max(0.1, gain)


def serve(model, port):
    slot = threading.BoundedSemaphore(1)

    class VoiceHandler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def reply(self, status, payload):
            body = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            if self.path != "/transcribe":
                return self.reply(404, {})
            if self.headers.get_content_type() != "audio/wav":
                return self.reply(415, {})
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                return self.reply(400, {})
            if not 44 < length <= MAX_BYTES:
                return self.reply(400, {})
            if not slot.acquire(blocking=False):
                return self.reply(429, {})
            try:
                self.connection.settimeout(5)
                try:
                    signal = read_audio(self.rfile.read(length))
                except (wave.Error, EOFError, ValueError, TimeoutError):
                    return self.reply(400, {})
                if signal is None:
                    return self.reply(200, {"text": ""})
                try:
                    segments, _ = model.transcribe(
                        signal, language="vi", beam_size=3, task="transcribe",
                        condition_on_previous_text=False, without_timestamps=True,
                    )
                    text = " ".join(segment.text.strip() for segment in segments).strip()
                except Exception:
                    return self.reply(503, {})
                self.reply(200, {"text": text[:160]})
            finally:
                slot.release()

    with ThreadingHTTPServer(("127.0.0.1", port), VoiceHandler) as server:
        print(f"PhoWhisper-small ready on 127.0.0.1:{port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    model_path = snapshot_download(
        MODEL, revision=REVISION, allow_patterns=["*.json", "model.bin", "LICENSE"]
    )
    model = WhisperModel(model_path, device="cpu", compute_type="int8", cpu_threads=4)
    serve(model, int(os.environ.get("PHOWHISPER_PORT", "7020")))
