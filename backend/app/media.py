import io
import warnings
import wave
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException

MIB = 1024 * 1024
MAX_IMAGE = 5 * MIB
MAX_AUDIO = 8 * MIB
MAX_REQUEST = MAX_IMAGE + MAX_AUDIO + 64 * 1024
IMAGE_MIMES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
AUDIO_TYPES = {
    "audio/wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/x-wav": "audio/wav",
    "audio/vnd.wave": "audio/wav",
    "audio/mpeg": "audio/mpeg",
    "audio/mp3": "audio/mpeg",
    "audio/webm": "audio/webm",
    "audio/ogg": "audio/ogg",
    "application/ogg": "audio/ogg",
    "audio/mp4": "audio/m4a",
    "audio/m4a": "audio/m4a",
    "audio/x-m4a": "audio/m4a",
    "audio/flac": "audio/flac",
    "audio/x-flac": "audio/flac",
}


@dataclass(frozen=True)
class Media:
    mime_type: str
    contents: bytes


async def load_bytes(upload: UploadFile, limit: int, label: str) -> bytes:
    contents = await upload.read(limit + 1)
    if len(contents) > limit:
        raise HTTPException(413, f"{label} exceeds the {limit // MIB} MiB size limit.")
    if not contents:
        raise HTTPException(422, f"{label} is empty.")
    return contents


def sanitize_image(contents: bytes, declared_type: str) -> Media:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(contents), formats=list(IMAGE_MIMES)) as image:
                if IMAGE_MIMES.get(image.format) != declared_type or getattr(image, "is_animated", False):
                    raise ValueError
                if image.width * image.height > 24_000_000:
                    raise ValueError
                oriented = ImageOps.exif_transpose(image)
                oriented.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
                rgb = oriented.convert("RGB")
                clean = Image.new("RGB", rgb.size)
                clean.paste(rgb)
                result = io.BytesIO()
                clean.save(result, format="JPEG", quality=86, optimize=True)
    except (
        OSError,
        ValueError,
        SyntaxError,
        UnidentifiedImageError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as exc:
        raise HTTPException(422, "Upload a valid still JPEG, PNG, or WebP image.") from exc
    return Media("image/jpeg", result.getvalue())


async def read_image(upload: UploadFile) -> Media:
    declared_type = (upload.content_type or "").split(";", 1)[0].strip().lower()
    if declared_type == "image/jpg":
        declared_type = "image/jpeg"
    contents = await load_bytes(upload, MAX_IMAGE, "Image")
    return await run_in_threadpool(sanitize_image, contents, declared_type)


def valid_wave(contents: bytes) -> bool:
    if not (contents.startswith(b"RIFF") and contents[8:12] == b"WAVE"):
        return False
    try:
        with wave.open(io.BytesIO(contents)) as audio:
            duration = audio.getnframes() / audio.getframerate()
            if duration <= 0 or duration > 120:
                return False
            frame_width = audio.getsampwidth() * audio.getnchannels()
            audio.setpos(audio.getnframes() - 1)
            return len(audio.readframes(1)) == frame_width
    except (OSError, EOFError, ValueError, wave.Error, ZeroDivisionError):
        return False


def valid_audio(contents: bytes, mime: str | None) -> bool:
    header = contents[:8192]
    if mime == "audio/wav":
        return valid_wave(contents)
    if mime == "audio/mpeg":
        if contents.startswith(b"ID3") and len(contents) >= 10:
            tag_size = 0
            for digit in contents[6:10]:
                if digit > 0x7F:
                    return False
                tag_size = (tag_size << 7) | digit
            tag_end = 10 + tag_size + (10 if contents[3] == 4 and contents[5] & 0x10 else 0)
            header = contents[tag_end : tag_end + 4]
        return len(header) >= 4 and header[0] == 0xFF and (header[1] & 0xE0) == 0xE0
    if mime == "audio/webm":
        return (
            header.startswith(b"\x1a\x45\xdf\xa3")
            and (b"A_OPUS" in header or b"A_VORBIS" in header)
            and not any(codec in header for codec in (b"V_VP8", b"V_VP9", b"V_AV1"))
        )
    if mime == "audio/ogg":
        return header.startswith(b"OggS") and (b"OpusHead" in header or b"\x01vorbis" in header)
    if mime == "audio/m4a":
        return header[4:8] == b"ftyp" and (
            b"M4A " in header[:64] or b"soun" in contents
        ) and b"vide" not in contents
    if mime == "audio/flac":
        return header.startswith(b"fLaC") and len(header) > 42
    return False


async def read_audio(upload: UploadFile) -> Media:
    declared_type = (upload.content_type or "").split(";", 1)[0].strip().lower()
    mime = AUDIO_TYPES.get(declared_type)
    contents = await load_bytes(upload, MAX_AUDIO, "Audio")
    if mime is None or not valid_audio(contents, mime):
        raise HTTPException(422, "Upload a valid WAV (up to two minutes), MP3, WebM, Ogg, M4A, or FLAC audio file.")
    return Media(mime, contents)
