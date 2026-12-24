import io
import os
import re
from dataclasses import replace
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient
from starlette.exceptions import HTTPException

from app.config import Settings
from app.direct_uploads import Attachment, DirectUploads
from app.main import create_app
from app.postgres_store import PostgresIncidentStore


@pytest.fixture
def configured_storage():
    return Settings(
        seed_demo=False,
        storage_endpoint="https://synthetictest.storage.supabase.co/storage/v1/s3",
        storage_region="us-east-1", storage_access_key="synthetic-access",
        storage_secret_key="synthetic-test-only",
        cron_secret="synthetic-cron-token-for-local-testing",
    )


def test_issue_signs_the_path_type_size_and_expiry(configured_storage):
    from contextlib import contextmanager

    class Connection:
        def execute(self, query, params=()):
            self.params = params
            return self

        def fetchone(self):
            return {"daily": 0, "recent": 0}

    class Store:
        @contextmanager
        def connect(self, write=False):
            yield Connection()

    service = DirectUploads(configured_storage, Store())
    result = service.issue([Attachment(kind="image", size=40, content_type="image/png")])
    url = urlsplit(result["uploads"][0]["url"])
    params = parse_qs(url.query)
    assert url.path.endswith("/mehfooz-photos/" + result["ticket"])
    assert params["X-Amz-Expires"] == ["300"]
    assert params["X-Amz-SignedHeaders"] == ["content-length;content-type;host"]
    assert configured_storage.storage_secret_key not in url.geturl()
    with pytest.raises(HTTPException, match="Unsupported image"):
        service.issue([Attachment(kind="image", size=40, content_type="text/html")])
    with pytest.raises(HTTPException, match="exceeds"):
        service.issue([Attachment(kind="image", size=5242881, content_type="image/png")])


def test_download_rejects_untrusted_metadata_before_read(configured_storage, monkeypatch):
    service = DirectUploads(configured_storage, None)
    body = io.BytesIO(b"invalid")
    monkeypatch.setattr(service.s3, "get_object", lambda **_: {
        "ContentType": "image/png", "ContentLength": 300_000_000, "Body": body,
    })
    with pytest.raises(HTTPException, match="metadata"):
        service.download("test-ticket", {"kind": "image", "size": 7, "content_type": "image/png"})
    assert body.closed


def test_hosted_production_requires_tls_and_storage(monkeypatch):
    for key, value in {
        "VERCEL": "1",
        "VERCEL_ENV": "production",
        "MEHFOOZ_MODE": "offline",
        "ADMIN_TOKEN": "production-fixture-private",
        "DATABASE_URL": "postgresql://test@db.invalid/postgres?sslmode=disable",
        "SUPABASE_S3_ENDPOINT": "https://synthetictest.storage.supabase.co/storage/v1/s3",
        "SUPABASE_S3_REGION": "us-east-1",
        "SUPABASE_S3_ACCESS_KEY_ID": "synthetic-access",
        "SUPABASE_S3_SECRET_ACCESS_KEY": "synthetic-test-only",
        "CRON_SECRET": "synthetic-cron-token-for-local-testing",
    }.items():
        monkeypatch.setenv(key, value)
    with pytest.raises(ValueError, match="sslmode=verify-full"):
        Settings.from_env()
    monkeypatch.setenv("DATABASE_URL", "postgresql://test@db.invalid/postgres?sslmode=verify-full")
    assert not Settings.from_env().synthetic_only
    monkeypatch.setenv("SUPABASE_S3_SECRET_ACCESS_KEY", "")
    with pytest.raises(ValueError, match="all four SUPABASE_S3 settings"):
        Settings.from_env()


@pytest.fixture
def postgres_url():
    url = os.getenv("MEHFOOZ_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set MEHFOOZ_TEST_DATABASE_URL to an isolated local PostgreSQL database")
    parsed = urlsplit(url)
    assert parsed.hostname in {"127.0.0.1", "localhost"} and parsed.path.startswith("/mehfooz_test"), (
        "Integration tests require a dedicated loopback test database."
    )
    return url


def test_postgres_preserves_report_timeline_and_private_data(postgres_url):
    settings = Settings(database_url=postgres_url, seed_demo=False, admin_token="local-test-operator")
    auth = {"Authorization": "Bearer " + settings.admin_token}
    with TestClient(create_app(settings)) as client:
        body = {"description": "A pothole next to the road.", "latitude": "24.92", "longitude": "67.11"}
        first = client.post("/api/reports", data=body)
        assert first.status_code == 201, first.text
        tracking = first.json()["tracking_id"]
        second = client.post("/api/reports", data=body)
        assert second.status_code == 201
        another = second.json()["tracking_id"]
        related = client.get(f"/api/incidents/{another}", headers=auth).json()["duplicates"]
        assert any(match["tracking_id"] == tracking for match in related)
        assert client.patch(f"/api/incidents/{tracking}", headers=auth, json={"status": "under_review"}).status_code == 200

    with TestClient(create_app(settings)) as client:
        saved = client.get(f"/api/track/{tracking}").json()
        assert saved["status"] == "under_review"
        assert [event["status"] for event in saved["timeline"]] == ["reported", "under_review"]
        assert "description" not in saved
        assert client.get(f"/api/incidents/{tracking}").status_code == 401


def test_postgres_upload_ticket_is_single_use_and_cleanup_is_authorized(postgres_url, configured_storage, monkeypatch):
    class ObjectStore:
        def __init__(self):
            self.objects = {}
            self.deleted = []

        def generate_presigned_url(self, operation, Params, ExpiresIn):
            assert operation == "put_object" and ExpiresIn == 300
            self.objects[Params["Bucket"], Params["Key"]] = Params
            return "https://synthetictest.storage.supabase.co/signed"

        def get_object(self, Bucket, Key):
            item = self.objects[Bucket, Key]
            data = blobs[Bucket]
            return {"ContentType": item["ContentType"], "ContentLength": len(data), "Body": io.BytesIO(data)}

        def delete_object(self, Bucket, Key):
            self.deleted.append((Bucket, Key))
            self.objects.pop((Bucket, Key), None)

        def close(self):
            pass

    root = Path(__file__).resolve().parents[2]
    blobs = {
        "mehfooz-photos": (root / "demo/synthetic-road-hazard.png").read_bytes(),
        "mehfooz-audio": (root / "demo/synthetic-voice.wav").read_bytes(),
    }
    storage = ObjectStore()
    monkeypatch.setattr("app.direct_uploads.boto3.client", lambda *a, **kw: storage)
    settings = replace(configured_storage, database_url=postgres_url)
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/health").json()["direct_uploads"]
        payload = {"attachments": [
            {"kind": "image", "content_type": "image/png", "size": len(blobs["mehfooz-photos"])},
            {"kind": "audio", "content_type": "audio/wav", "size": len(blobs["mehfooz-audio"])},
        ]}
        issue = client.post("/api/report-uploads", json=payload)
        assert issue.status_code == 200, issue.text
        ticket = issue.json()["ticket"]
        assert re.fullmatch(r"[A-Za-z0-9_-]{43}", ticket)
        assert client.post("/api/reports", data={"attachment_ticket": ticket + "/../"}).status_code == 422
        result = client.post("/api/reports", data={"attachment_ticket": ticket})
        assert result.status_code == 201, result.text
        detail = client.get(f"/api/incidents/{result.json()['tracking_id']}", headers={
            "Authorization": f"Bearer {settings.admin_token}",
        })
        assert detail.json()["modalities"] == ["image", "audio"]
        assert client.post("/api/reports", data={"attachment_ticket": ticket}).status_code == 422
        assert len(storage.deleted) == 2
        assert client.get("/api/cron/uploads").status_code == 401

        abandoned = client.post("/api/report-uploads", json=payload).json()["ticket"]
        with PostgresIncidentStore(postgres_url).connect(write=True) as conn:
            conn.execute("UPDATE upload_tickets SET expires_at = now() - INTERVAL '11 minutes' WHERE id = ?", (abandoned,))
        assert client.post("/api/reports", data={"attachment_ticket": abandoned}).status_code == 422
        cleaned = client.get("/api/cron/uploads", headers={"Authorization": f"Bearer {settings.cron_secret}"})
        assert cleaned.status_code == 200 and cleaned.json()["removed"] >= 1
        assert ("mehfooz-photos", abandoned) in storage.deleted
