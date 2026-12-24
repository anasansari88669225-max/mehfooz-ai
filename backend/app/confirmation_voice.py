"""Generate and cache speech for the fixed public confirmation catalog."""
import asyncio
import base64
import io
import json
import wave
from pathlib import Path
from time import monotonic

import httpx

from .analysis import GEMINI_BASE

MODELS = ("gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts")
MESSAGES = json.loads(
    (Path(__file__).resolve().parents[2] / "frontend/src/responses.json").read_text(encoding="utf-8")
)
MAX_AUDIO_BYTES = 2_000_000


def to_wav(blob: dict) -> bytes:
    encoded = blob.get("data", "")
    if not isinstance(encoded, str) or not 0 < len(encoded) <= (MAX_AUDIO_BYTES + 2) // 3 * 4:
        raise ValueError("Invalid audio length")
    audio = base64.b64decode(encoded, validate=True)
    if not audio or len(audio) > MAX_AUDIO_BYTES:
        raise ValueError("Invalid audio length")

    if audio.startswith(b"RIFF"):
        with wave.open(io.BytesIO(audio), "rb") as source:
            frames = source.readframes(source.getnframes())
            if not frames or len(frames) != source.getnframes() * source.getsampwidth() * source.getnchannels():
                raise ValueError("Incomplete WAV")
        return audio

    mime, *parameters = blob.get("mimeType", "").lower().split(";")
    if mime.strip() not in ("audio/l16", "audio/pcm"):
        raise ValueError("Unsupported audio type")
    params = dict(part.strip().split("=", 1) for part in parameters if "=" in part)
    rate = int(params.get("rate", "24000"))
    channels = int(params.get("channels", "1"))
    if not 8000 <= rate <= 48000 or channels not in (1, 2) or len(audio) % (channels * 2):
        raise ValueError("Invalid PCM")
    # Gemini returns signed 16-bit little-endian PCM.
    output = io.BytesIO()
    with wave.open(output, "wb") as target:
        target.setparams((channels, 2, rate, 0, "NONE", "not compressed"))
        target.writeframes(audio)
    return output.getvalue()


class ConfirmationVoice:
    def __init__(self, client: httpx.AsyncClient, api_key: str):
        self.client = client
        self.headers = {"x-goog-api-key": api_key}
        self.cache: dict[tuple[str, str, str], bytes] = {}
        self.locks = {model: asyncio.Lock() for model in MODELS}
        self.cooldowns: dict[str, float] = {}

    async def audio(self, model: str, category: str, language: str) -> bytes | None:
        key = (model, category, language)
        async with self.locks[model]:
            if key in self.cache:
                return self.cache[key]
            if monotonic() < self.cooldowns.get(model, 0):
                return None

            message = MESSAGES[category][language]
            dialect = "Pakistani Urdu" if language == "ur" else "English"
            try:
                response = await asyncio.wait_for(self.client.post(
                    f"{GEMINI_BASE}/models/{model}:generateContent",
                    headers=self.headers,
                    json={
                        "contents": [{"parts": [{"text": f"Read only the following words in clear {dialect}: {message}"}]}],
                        "generationConfig": {
                            "responseModalities": ["AUDIO"],
                            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Kore"}}},
                        },
                    },
                ), timeout=7)
                response.raise_for_status()
                candidate = response.json()["candidates"][0]
                if candidate.get("finishReason") not in (None, "STOP"):
                    raise ValueError("Incomplete speech")
                part = next(part["inlineData"] for part in candidate["content"]["parts"] if "inlineData" in part)
                audio = to_wav(part)
            except httpx.HTTPStatusError as exc:
                self.cooldowns[model] = monotonic() + (300 if exc.response.status_code in (401, 403, 404, 429) else 20)
                return None
            except (httpx.RequestError, asyncio.TimeoutError, ValueError, TypeError, KeyError, IndexError,
                    AttributeError, StopIteration, EOFError, wave.Error):
                self.cooldowns[model] = monotonic() + 20
                return None
            self.cache[key] = audio
            return audio
