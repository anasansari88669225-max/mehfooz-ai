import os
import re
from dataclasses import dataclass, field, replace
from pathlib import Path
from tempfile import gettempdir
from urllib.parse import parse_qs, urlsplit

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = "gemini-3.5-flash-lite"
DEMO_TOKEN = "mehfooz-demo"


@dataclass(frozen=True)
class Settings:
    mode: str = "offline"
    model: str = DEFAULT_MODEL
    api_key: str = field(default="", repr=False)
    admin_token: str = field(default=DEMO_TOKEN, repr=False)
    database: Path = BACKEND_DIR / "data" / "mehfooz.sqlite3"
    database_url: str = field(default="", repr=False)
    storage_endpoint: str = ""
    storage_region: str = ""
    storage_access_key: str = field(default="", repr=False)
    storage_secret_key: str = field(default="", repr=False)
    cron_secret: str = field(default="", repr=False)
    seed_demo: bool = True
    synthetic_only: bool = False
    free_tier_tts: bool = False
    report_limit: int = 12
    allowed_origins: tuple[str, ...] = (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    )

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(BACKEND_DIR / ".env", override=False)
        load_dotenv(BACKEND_DIR.parent / ".env", override=False)

        mode = os.getenv("MEHFOOZ_MODE", "offline").strip().lower()
        if mode not in ("offline", "gemini"):
            raise ValueError("MEHFOOZ_MODE must be offline or gemini.")
        key = os.getenv("GEMINI_API_KEY", "").strip()
        token = os.getenv("ADMIN_TOKEN", "").strip() or (DEMO_TOKEN if mode == "offline" else "")
        if mode == "gemini" and not key:
            raise ValueError("Gemini mode needs GEMINI_API_KEY in the server environment.")
        if mode == "gemini" and len(token) < 16:
            raise ValueError("Gemini mode needs a private ADMIN_TOKEN of at least 16 characters.")
        if token and (not token.isascii() or any(c.isspace() for c in token)):
            raise ValueError("ADMIN_TOKEN must use ASCII characters without whitespace.")

        model = os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip()
        if not re.fullmatch(r"gemini-[a-z0-9][a-z0-9.-]{0,79}", model):
            raise ValueError("Set GEMINI_MODEL to a Gemini Developer API model ID.")
        database = Path(os.getenv("DATABASE_PATH") or BACKEND_DIR / "data" / "mehfooz.sqlite3")
        if not database.is_absolute():
            database = BACKEND_DIR / database

        seed_setting = os.getenv("SEED_DEMO", "1" if mode == "offline" else "0").strip().lower()
        if seed_setting not in ("1", "0", "true", "false", "yes", "no"):
            raise ValueError("SEED_DEMO must be a boolean value.")
        report_limit = int(os.getenv("REPORTS_PER_MINUTE", "12"))
        if not 1 <= report_limit <= 120:
            raise ValueError("REPORTS_PER_MINUTE must be between 1 and 120.")

        origins = os.getenv("CORS_ORIGINS")
        settings = cls(
            mode=mode,
            model=model,
            api_key=key,
            admin_token=token,
            database=database,
            database_url=os.getenv("DATABASE_URL", "").strip(),
            storage_endpoint=os.getenv("SUPABASE_S3_ENDPOINT", "").strip().rstrip("/"),
            storage_region=os.getenv("SUPABASE_S3_REGION", "").strip(),
            storage_access_key=os.getenv("SUPABASE_S3_ACCESS_KEY_ID", "").strip(),
            storage_secret_key=os.getenv("SUPABASE_S3_SECRET_ACCESS_KEY", "").strip(),
            cron_secret=os.getenv("CRON_SECRET", "").strip(),
            free_tier_tts=os.getenv("GEMINI_FREE_TIER_TTS", "").strip() == "1",
            seed_demo=seed_setting in ("1", "true", "yes"),
            report_limit=report_limit,
            allowed_origins=(
                tuple(origin.strip() for origin in origins.split(",") if origin.strip())
                if origins is not None
                else cls.allowed_origins
            ),
        )
        return validate_storage_settings(settings)


def validate_storage_settings(settings: Settings) -> Settings:
    hosted = os.getenv("VERCEL") == "1"
    storage = (settings.storage_endpoint, settings.storage_region, settings.storage_access_key,
               settings.storage_secret_key, settings.cron_secret)
    if any(storage) and not (all(storage) and settings.database_url):
        raise ValueError("Direct uploads require DATABASE_URL, all four SUPABASE_S3 settings, and CRON_SECRET.")
    if all(storage):
        endpoint = urlsplit(settings.storage_endpoint)
        allowed_host = re.fullmatch(r"[a-z0-9]+(?:\.storage)?\.supabase\.co", endpoint.hostname or "")
        if (endpoint.scheme != "https" or not allowed_host or endpoint.path != "/storage/v1/s3"
                or endpoint.username or endpoint.password or endpoint.port or endpoint.query or endpoint.fragment):
            raise ValueError("Use the HTTPS Supabase S3 endpoint from the Storage dashboard.")
        if len(settings.cron_secret) < 32 or not settings.cron_secret.isascii():
            raise ValueError("Set a private CRON_SECRET of at least 32 ASCII characters.")
    if not hosted:
        return settings
    if settings.admin_token == DEMO_TOKEN or len(settings.admin_token) < 16:
        raise ValueError("Set a private ADMIN_TOKEN of at least 16 characters for a hosted deployment.")
    if settings.database_url and all(storage):
        if parse_qs(urlsplit(settings.database_url).query).get("sslmode") != ["verify-full"]:
            raise ValueError("Hosted DATABASE_URL requires sslmode=verify-full.")
        return replace(settings, allowed_origins=())

    if (settings.database_url or any(storage) or os.getenv("MEHFOOZ_EPHEMERAL_PREVIEW") != "1"
            or os.getenv("VERCEL_ENV") == "production"):
        raise ValueError(
            "Production requires durable storage. Set DATABASE_URL and the Supabase upload settings. "
            "Enable MEHFOOZ_EPHEMERAL_PREVIEW only for synthetic previews."
        )
    return replace(
        settings,
        database=Path(gettempdir()) / "mehfooz-synthetic-preview.sqlite3",
        allowed_origins=(),
        synthetic_only=True,
    )
