"""Short-lived, private upload slots for incident attachments."""
import io
import json
import secrets
from contextlib import closing
from typing import Literal

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.datastructures import Headers, UploadFile

from .config import Settings
from .media import AUDIO_TYPES, IMAGE_MIMES, MAX_AUDIO, MAX_IMAGE
from .postgres_store import PostgresIncidentStore

UPLOAD_TTL = 300
BUCKETS = {"image": "mehfooz-photos", "audio": "mehfooz-audio"}
MAX_SIZES = {"image": MAX_IMAGE, "audio": MAX_AUDIO}


class Attachment(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    kind: Literal["image", "audio"]
    size: int = Field(gt=0, le=MAX_AUDIO)
    content_type: str = Field(min_length=1, max_length=80)

    @field_validator("content_type")
    @classmethod
    def normalize_mime(cls, value: str) -> str:
        return value.split(";", 1)[0].strip().lower()


class UploadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    attachments: list[Attachment] = Field(min_length=1, max_length=2)
    consent: bool = False
    synthetic: bool = False


class DirectUploads:
    def __init__(self, settings: Settings, store: PostgresIncidentStore):
        self.store = store
        self.s3 = boto3.client(
            "s3", endpoint_url=settings.storage_endpoint, region_name=settings.storage_region,
            aws_access_key_id=settings.storage_access_key, aws_secret_access_key=settings.storage_secret_key,
            config=Config(
                signature_version="s3v4", s3={"addressing_style": "path"},
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
                connect_timeout=5, read_timeout=12, retries={"total_max_attempts": 2},
            ),
        )

    def issue(self, attachments: list[Attachment]) -> dict:
        kinds = {asset.kind for asset in attachments}
        if len(kinds) != len(attachments):
            raise HTTPException(422, "Only one image and one audio recording are allowed.")
        for asset in attachments:
            supported = {*IMAGE_MIMES.values(), "image/jpg"} if asset.kind == "image" else AUDIO_TYPES
            if asset.content_type not in supported:
                raise HTTPException(422, f"Unsupported {asset.kind} format.")
            if asset.size > MAX_SIZES[asset.kind]:
                raise HTTPException(413, f"The {asset.kind} exceeds its upload limit.")

        ticket = secrets.token_urlsafe(32)
        assets = [asset.model_dump() for asset in attachments]
        try:
            slots = [{
                "kind": asset.kind,
                "content_type": asset.content_type,
                "url": self.s3.generate_presigned_url(
                    "put_object",
                    Params={"Bucket": BUCKETS[asset.kind], "Key": ticket,
                            "ContentType": asset.content_type, "ContentLength": asset.size},
                    ExpiresIn=UPLOAD_TTL,
                ),
            } for asset in attachments]
        except (BotoCoreError, ClientError):
            raise HTTPException(503, "Could not prepare attachments. Try again shortly.") from None

        with self.store.connect(write=True) as conn:
            limits = conn.execute("""
                SELECT count(*) AS daily, count(*) FILTER (
                    WHERE issued_at > now() - INTERVAL '1 minute'
                ) AS recent FROM upload_tickets WHERE issued_at > now() - INTERVAL '24 hours'
            """).fetchone()
            if limits["daily"] >= 24 or limits["recent"] >= 5:
                raise HTTPException(429, "Temporary attachment quota reached. Try again later.")
            conn.execute("""
                INSERT INTO upload_tickets (id, assets, expires_at)
                VALUES (?, ?::jsonb, now() + (? * INTERVAL '1 second'))
            """, (ticket, json.dumps(assets), UPLOAD_TTL))
        return {"ticket": ticket, "uploads": slots}

    def claim(self, ticket: str) -> list[dict]:
        with self.store.connect(write=True) as conn:
            row = conn.execute("""
                UPDATE upload_tickets SET claimed = true
                WHERE id = ? AND NOT claimed AND expires_at > now()
                RETURNING assets
            """, (ticket,)).fetchone()
        if not row:
            raise HTTPException(422, "Attachments expired or were already submitted. Upload them again.")
        return row["assets"]

    def download(self, ticket: str, asset: dict) -> UploadFile:
        try:
            response = self.s3.get_object(Bucket=BUCKETS[asset["kind"]], Key=ticket)
            with closing(response["Body"]) as stream:
                if (response["ContentLength"] != asset["size"]
                        or response["ContentType"] != asset["content_type"]):
                    raise HTTPException(422, "Uploaded attachment metadata does not match its authorization.")
                contents = stream.read(asset["size"] + 1)
            if len(contents) != asset["size"]:
                raise HTTPException(422, "The attachment was incomplete. Upload it again.")
        except ClientError as exc:
            if exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode") == 404:
                raise HTTPException(422, "An attachment is missing. Upload it again.") from None
            raise HTTPException(503, "Could not read the attachment. Try again shortly.") from None
        except BotoCoreError:
            raise HTTPException(503, "Could not read the attachment. Try again shortly.") from None
        return UploadFile(io.BytesIO(contents), headers=Headers({"content-type": asset["content_type"]}))

    def discard(self, ticket: str, assets: list[dict]) -> bool:
        removed = True
        for asset in assets:
            try:
                self.s3.delete_object(Bucket=BUCKETS[asset["kind"]], Key=ticket)
            except (BotoCoreError, ClientError):
                removed = False
        return removed

    def clean_expired(self) -> int:
        with self.store.connect() as conn:
            rows = conn.execute("""
                SELECT id, assets FROM upload_tickets
                WHERE expires_at < now() - INTERVAL '10 minutes' AND NOT cleaned
                ORDER BY expires_at LIMIT 60
            """).fetchall()
        removed = [row["id"] for row in rows if self.discard(row["id"], row["assets"])]
        with self.store.connect(write=True) as conn:
            for ticket in removed:
                conn.execute("UPDATE upload_tickets SET cleaned = true WHERE id = ?", (ticket,))
            conn.execute("DELETE FROM upload_tickets WHERE cleaned AND issued_at < now() - INTERVAL '2 days'")
        return len(removed)
