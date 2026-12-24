import base64
import io
import json
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.analysis import GeminiService
from app.config import Settings
from app.main import create_app

DEMO_ADMIN = {"Authorization": "Bearer mehfooz-demo"}


def road_photo() -> bytes:
    buffer = io.BytesIO()
    exif = Image.Exif()
    exif[315] = "Synthetic fixture author"
    Image.new("RGB", (64, 64), "#464646").save(buffer, format="JPEG", exif=exif)
    return buffer.getvalue()


@pytest.fixture
def client(tmp_path):
    settings = Settings(database=tmp_path / "test.sqlite3", seed_demo=False)
    with TestClient(create_app(settings)) as current:
        yield current


def report_data(description: str, latitude: str = "24.92665", longitude: str = "67.10741"):
    return {
        "description": description,
        "location_label": "Gulshan-e-Iqbal",
        "latitude": latitude,
        "longitude": longitude,
    }


def admin_detail(client: TestClient, tracking_id: str, headers: dict = DEMO_ADMIN):
    response = client.get(f"/api/incidents/{tracking_id}", headers=headers)
    assert response.status_code == 200
    return response.json()


def test_report_duplicate_operator_workflow_and_public_privacy(client):
    first = client.post(
        "/api/reports",
        data=report_data("Sarak par bohat bara gaddha hai. Bike lane ke pas asphalt toot gaya."),
        files={"image": ("demo.jpg", road_photo(), "image/jpeg")},
    )
    assert first.status_code == 201, first.text
    first_id = first.json()["tracking_id"]
    assert first.headers["cache-control"] == "no-store"
    assert not {"latitude", "longitude", "description", "location_label", "duplicates"} & first.json().keys()
    assert first.json()["synthetic"] is True

    second = client.post(
        "/api/reports",
        data=report_data("There is a deep pothole with broken asphalt next to the curb.", "24.92690", "67.10760"),
    )
    assert second.status_code == 201, second.text
    second_id = second.json()["tracking_id"]
    assert second_id != first_id
    assert client.get("/api/incidents").status_code == 401
    assert client.get(f"/api/incidents/{first_id}", headers={"Authorization": "Bearer wrong"}).status_code == 401

    first_record = admin_detail(client, first_id)
    assert first_record["analysis"]["language"] == "roman_urdu"
    assert first_record["analysis"]["category"] == "road"
    assert first_record["analysis"]["visual_findings"] == []
    assert first_record["modalities"] == ["text", "image"]
    assert first_record["latitude"] == round(24.92665, 4)
    assert first_record["duplicates"][0]["tracking_id"] == second_id

    second_record = admin_detail(client, second_id)
    candidate = second_record["duplicates"][0]
    assert candidate["tracking_id"] == first_id
    assert candidate["decision"] == "pending"
    assert 0 < candidate["distance_m"] < 80
    assert candidate["minutes_apart"] == 0
    assert "pothole" in candidate["shared_tags"]

    review_url = f"/api/incidents/{second_id}/duplicates/{first_id}"
    assert client.post(review_url, json={"decision": "confirmed"}).status_code == 401
    reviewed = client.post(review_url, headers=DEMO_ADMIN, json={"decision": "confirmed"})
    assert reviewed.status_code == 200
    assert reviewed.json()["duplicates"][0]["decision"] == "confirmed"
    assert admin_detail(client, first_id)["duplicates"][0]["decision"] == "confirmed"

    update = {"status": "under_review", "note": "Operator reviewed the synthetic report."}
    assert client.patch(f"/api/incidents/{first_id}", json=update).status_code == 401
    assert client.patch(f"/api/incidents/{first_id}", headers=DEMO_ADMIN, json=update).status_code == 200
    assert client.patch(f"/api/incidents/{first_id}", headers=DEMO_ADMIN, json=update).status_code == 200
    track = client.get(f"/api/track/{first_id.lower()}")
    assert track.status_code == 200
    assert track.json()["status"] == "under_review"
    assert len(track.json()["timeline"]) == 2
    assert track.json()["timeline"][-1]["note"] == update["note"]
    assert client.patch(
        f"/api/incidents/{first_id}", headers=DEMO_ADMIN, json={"status": "reported"}
    ).status_code == 409

    intelligence = client.get("/api/intelligence", headers=DEMO_ADMIN).json()
    assert intelligence["incident_count"] == 2
    assert intelligence["department_counts"]["Roads & Infrastructure"] == 2
    assert intelligence["pending_duplicates"] == 0
    assert intelligence["source"] == "offline"


def test_duplicate_requires_matching_hazard_and_locality(client):
    matching_text = "A road pothole with broken asphalt blocks the curb lane."
    a = client.post("/api/reports", data=report_data(matching_text)).json()["tracking_id"]
    far = client.post(
        "/api/reports",
        data=report_data(matching_text, "24.9469", "67.1276"),
    ).json()["tracking_id"]
    different = client.post(
        "/api/reports",
        data=report_data("Sparks from an exposed live wire near the curb."),
    ).json()["tracking_id"]
    assert admin_detail(client, a)["duplicates"] == []
    assert admin_detail(client, far)["duplicates"] == []
    assert admin_detail(client, different)["duplicates"] == []


@pytest.mark.parametrize(
    ("description", "language", "category", "department"),
    [
        pytest.param(
            "Standing water covers the road outside the bus stop.",
            "english", "flooding", "Water & Drainage", id="english-standing-water",
        ),
        pytest.param(
            "ملیر میں بارش کا پانی سڑک پر جمع ہو گیا ہے۔ پانی اتنا گہرا ہے کہ گاڑیاں نہیں گزر سکتیں۔",
            "urdu", "flooding", "Water & Drainage", id="urdu-malir-report",
        ),
        pytest.param(
            "گلی میں بارش کا پانی کئی گھنٹوں سے کھڑا ہے اور لوگ نہیں گزر سکتے۔",
            "urdu", "flooding", "Water & Drainage", id="urdu-street-water-obstruction",
        ),
        pytest.param(
            "Is sarak par pani jama hai.",
            "roman_urdu", "flooding", "Water & Drainage", id="roman-urdu-contiguous",
        ),
        pytest.param(
            "Malir mein paani sarak par bohat der se jama hai.",
            "roman_urdu", "flooding", "Water & Drainage", id="roman-urdu-separated",
        ),
        pytest.param(
            "There are water bottles beside a pothole near the bus stop.",
            "english", "road", "Roads & Infrastructure", id="english-road-hazard-with-water-mention",
        ),
        pytest.param(
            "سڑک پر بارش ہوئی مگر پانی وہاں بالکل جمع نہیں ہوا۔",
            "urdu", "other", "Municipal Control", id="urdu-no-accumulation",
        ),
        pytest.param(
            "Paani sarak par jama nahi hua aur traffic chal rahi hai.",
            "roman_urdu", "other", "Municipal Control", id="roman-urdu-no-accumulation",
        ),
        pytest.param(
            "سڑک پر پانی جمع نہیں ہوا۔",
            "urdu", "other", "Municipal Control", id="urdu-contiguous-no-accumulation",
        ),
        pytest.param(
            "Sarak par pani jama nahi hua.",
            "roman_urdu", "other", "Municipal Control", id="roman-urdu-contiguous-no-accumulation",
        ),
        pytest.param(
            "سڑک کے کنارے پانی ٹینکی میں جمع کیا گیا ہے۔",
            "urdu", "other", "Municipal Control", id="urdu-water-in-storage",
        ),
        pytest.param(
            "سڑک پر پانی پینے کے لیے لوگ جمع ہوئے ہیں۔",
            "urdu", "other", "Municipal Control", id="urdu-gathering-people",
        ),
        pytest.param(
            "سڑک کے کنارے پانی دستیاب ہے۔ کچرا جمع کر دیا گیا۔",
            "urdu", "other", "Municipal Control", id="urdu-unrelated-sentences",
        ),
    ],
)
def test_offline_flood_classification(client, description, language, category, department):
    response = client.post("/api/reports", data={"description": description, "location_label": "Malir"})
    assert response.status_code == 201, response.text
    incident = admin_detail(client, response.json()["tracking_id"])
    assert incident["analysis_source"] == "offline"
    assert response.json()["language"] == language
    assert response.json()["category"] == category
    tracking = client.get(f"/api/track/{incident['tracking_id']}").json()
    assert not {"language", "category", "analysis"} & tracking.keys()
    assert incident["analysis"]["language"] == language
    assert incident["analysis"]["category"] == category
    assert incident["analysis"]["department"] == department


def test_concurrent_reports_find_the_same_pair_once(client):
    def submit(data):
        response = client.post("/api/reports", data=data)
        assert response.status_code == 201, response.text
        return response.json()["tracking_id"]

    reports = [
        report_data("Nearby pothole with broken asphalt."),
        report_data("Nearby pothole with broken asphalt.", "24.9269", "67.1076"),
    ]
    with ThreadPoolExecutor(max_workers=2) as pool:
        first_id, second_id = pool.map(submit, reports)

    assert [row["tracking_id"] for row in admin_detail(client, first_id)["duplicates"]] == [second_id]
    assert [row["tracking_id"] for row in admin_detail(client, second_id)["duplicates"]] == [first_id]
    assert client.get("/api/intelligence", headers=DEMO_ADMIN).json()["pending_duplicates"] == 1


def test_multipart_accepts_maximum_length_utf8_description(client):
    result = client.post("/api/reports", files={"description": (None, "🌊" * 2000)})
    assert result.status_code == 201, result.text
    rejected = client.post("/api/reports", files={"description": (None, "🌊" * 2001)})
    assert rejected.status_code == 422


def test_invalid_form_and_file_inputs(client):
    assert client.post("/api/reports", json={"description": "Damaged road"}).status_code == 415
    assert client.post("/api/reports", data={"location_label": "Karachi"}).status_code == 422
    assert client.post(
        "/api/reports", data={"description": "Damaged road", "latitude": "24.8"}
    ).status_code == 422
    assert client.post("/api/reports", data=report_data("Pothole", "NaN")).status_code == 422
    assert client.post(
        "/api/reports",
        files={"image": ("bad.jpg", b"this is not an image", "image/jpeg")},
    ).status_code == 422
    assert client.post(
        "/api/reports",
        files={"audio": ("bad.webm", b"this is not audio", "audio/webm")},
    ).status_code == 422
    assert client.post(
        "/api/reports",
        files={"image": ("oversize.jpg", b"\0" * (5 * 1024 * 1024 + 1), "image/jpeg")},
    ).status_code == 413
    assert client.get("/api/track/MFZ-UNKNOWN").status_code == 404


def test_image_only_offline_creates_unverified_manual_review(client):
    result = client.post("/api/reports", files={"image": ("only.jpg", road_photo(), "image/jpeg")})
    assert result.status_code == 201
    detail = admin_detail(client, result.json()["tracking_id"])
    assert detail["analysis_source"] == "offline"
    assert detail["modalities"] == ["image"]
    assert detail["analysis"]["category"] == "other"
    assert detail["analysis"]["visual_findings"] == []


def test_rate_limiting_and_synthetic_seed(tmp_path):
    app = create_app(Settings(database=tmp_path / "seed.sqlite3", report_limit=1))
    with TestClient(app) as client:
        health = client.get("/api/health").json()
        assert health == {
            "mode": "offline", "model": None, "synthetic_data": True, "demo_admin": True,
        }
        incidents = client.get("/api/incidents", headers=DEMO_ADMIN).json()["incidents"]
        assert len(incidents) == 12
        assert all(incident["synthetic"] is True for incident in incidents)
        assert client.post("/api/reports", data={"description": "A pothole."}).status_code == 201
        limited = client.post("/api/reports", data={"description": "A pothole."})
        assert limited.status_code == 429
        assert limited.headers["retry-after"] == "60"


@pytest.fixture
def live_app(tmp_path):
    settings = replace(
        Settings(database=tmp_path / "live.sqlite3", seed_demo=False),
        mode="gemini", api_key="fixture-placeholder", admin_token="test-private-token",
    )
    return create_app(settings), settings


def fake_provider(data: dict) -> httpx.Response:
    return httpx.Response(
        200,
        json={"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(data)}]}}]},
    )


def test_real_provider_contract_with_mock_transport(live_app):
    app, settings = live_app
    requests = []

    def handler(request):
        assert not request.url.query
        assert request.url.path.endswith("/models/gemini-3.5-flash-lite:generateContent")
        assert request.headers["x-goog-api-key"] == "fixture-placeholder"
        doc = json.loads(request.content)
        assert doc["generationConfig"]["responseMimeType"] == "application/json"
        assert doc["generationConfig"]["responseJsonSchema"]["type"] == "object"
        assert "untrusted evidence" in doc["systemInstruction"]["parts"][0]["text"] or (
            "anonymous" in doc["systemInstruction"]["parts"][0]["text"]
        )
        requests.append(doc)
        parts = doc["contents"][0]["parts"]
        if len(parts) == 1:
            metrics = json.loads(parts[0]["text"])
            assert metrics["incident_count"] == 1
            assert "description" not in metrics
            return fake_provider({"summary": "One test incident is currently active.", "highlights": ["One road report."]})
        text_input = json.loads(parts[0]["text"])
        assert "gaddha" in text_input["citizen_description"]
        assert "contact@example.com" not in text_input["citizen_description"]
        assert text_input.keys() == {"citizen_description", "image_provided", "voice_note_provided"}
        image_part = parts[1]["inlineData"]
        assert image_part["mimeType"] == "image/jpeg"
        with Image.open(io.BytesIO(base64.b64decode(image_part["data"]))) as picture:
            assert len(picture.getexif()) == 0
        return fake_provider({
            "title": "Reported pothole beside curb",
            "summary": "The report describes a pothole. The image appears to show damage beside the curb.",
            "language": "roman_urdu",
            "category": "road",
            "severity": "high",
            "risk_reason": "Material damage may obstruct the curb lane. Extent is uncertain.",
            "visual_findings": ["The image appears to show broken asphalt."],
            "audio_summary": "",
            "semantic_tags": ["pothole", "broken asphalt", "curb lane"],
        })

    admin = {"Authorization": "Bearer test-private-token"}
    mocked = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    with TestClient(app) as client:
        app.state.gemini = GeminiService(settings, mocked)
        image = {"image": ("pothole.jpg", road_photo(), "image/jpeg")}
        submission = report_data("Sarak par bara gaddha hai, contact@example.com. Synthetic example.")
        assert client.post("/api/reports", data=submission, files=image).status_code == 422
        assert not requests
        submission.update(consent="true", synthetic="true")
        result = client.post("/api/reports", data=submission, files=image)
        assert result.status_code == 201, result.text
        assert result.json()["analysis_source"] == "gemini"
        detail = admin_detail(client, result.json()["tracking_id"], admin)
        assert detail["analysis"]["department"] == "Roads & Infrastructure"
        assert detail["analysis"]["visual_findings"]
        assert client.get("/api/health").json()["mode"] == "gemini"
        intelligence = client.get("/api/intelligence?refresh=true", headers=admin)
        assert intelligence.status_code == 200, intelligence.text
        assert intelligence.json()["source"] == "gemini"
        assert client.get("/api/intelligence?refresh=true", headers=admin).json() == intelligence.json()
        assert len(requests) == 2
        client.portal.call(mocked.aclose)


def test_invalid_gemini_output_is_neither_saved_nor_disguised(live_app):
    app, settings = live_app
    transport = httpx.MockTransport(lambda req: fake_provider({"title": "incomplete"}))
    mocked = httpx.AsyncClient(transport=transport)
    with TestClient(app) as client:
        app.state.gemini = GeminiService(settings, mocked)
        result = client.post("/api/reports", data={"description": "Pothole", "consent": "true"})
        assert result.status_code == 503
        assert "validated result" in result.json()["detail"]
        incidents = client.get("/api/incidents", headers={"Authorization": "Bearer test-private-token"})
        assert incidents.json() == {"incidents": []}
        client.portal.call(mocked.aclose)


@pytest.mark.parametrize(
    ("duplex_status", "fallback_status", "expected"),
    [(200, None, 200), (429, 200, 200), (503, 429, 429), (401, None, 503)],
)
def test_live_voice_negotiation_keeps_key_server_side(live_app, duplex_status, fallback_status, expected):
    app, settings = live_app
    offer = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n"
    models = []
    deleted = []

    def provider(request):
        assert request.headers["x-goog-api-key"] == settings.api_key
        if request.url.path == "/v1beta/interactions":
            body = json.loads(request.content)
            models.append(body["model"])
            assert body["store"] is False
            assert "Never say a report was submitted" in body["system_instruction"]
            if duplex_status == 401:
                return httpx.Response(401)
            return httpx.Response(200, json={"id": body["model"]})
        if request.url.path.endswith(":webrtc"):
            assert json.loads(request.content) == {"offer_sdp": offer}
            status = duplex_status if request.url.path.endswith("duplex-1:webrtc") else fallback_status
            assert status is not None
            return httpx.Response(status, json={"answer_sdp": offer})
        assert request.method == "DELETE"
        deleted.append(request.url.path.rsplit("/", 1)[-1])
        return httpx.Response(200, json={})

    with TestClient(app) as client:
        mocked = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        app.state.gemini.client = mocked
        try:
            response = client.post("/api/live-voice", json={"offer_sdp": offer})
        finally:
            client.portal.call(mocked.aclose)

    assert response.status_code == expected
    assert settings.api_key not in response.text
    assert response.headers["cache-control"] == "no-store"
    assert models == ["gemini-live-duplex-1"] + (["gemini-live-1"] if fallback_status is not None else [])
    assert deleted == (
        (["gemini-live-duplex-1"] if fallback_status is not None else [])
        + (["gemini-live-1"] if fallback_status == 429 else [])
    )
    if expected == 200:
        assert response.json() == {"answer_sdp": offer}
    else:
        assert "record a voice note" in response.json()["detail"]


def test_live_voice_keeps_offline_reports_available(client):
    response = client.post("/api/live-voice", json={"offer_sdp": "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n"})
    assert response.status_code == 503
    assert client.post("/api/reports", data={"description": "A synthetic pothole."}).status_code == 201


@pytest.mark.parametrize(
    ("converted", "status"),
    [("Liaquatabad mein bohat traffic hai.", 200), ("لیاقت آباد میں بہت ٹریفک ہے۔", 503)],
)
def test_live_voice_roman_urdu_requires_latin_output(live_app, converted, status):
    app, settings = live_app
    source = "لیاقت آباد میں بہت ٹریفک ہے۔"

    def provider(request):
        body = json.loads(request.content)
        assert request.headers["x-goog-api-key"] == settings.api_key
        assert json.loads(body["contents"][0]["parts"][0]["text"]) == {"transcript": source}
        return fake_provider({"text": converted})

    with TestClient(app) as client:
        mocked = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        app.state.gemini.client = mocked
        try:
            response = client.post("/api/live-voice/roman-urdu", json={"text": source})
        finally:
            client.portal.call(mocked.aclose)
    assert response.status_code == status
    if status == 200:
        assert response.json() == {"text": converted}


@pytest.mark.parametrize("mime", ["audio/wav", "audio/l16; rate=24000; channels=1"])
def test_confirmation_voice_only_sends_fixed_copy_and_reuses_audio(live_app, mime):
    import io
    import wave
    from app.confirmation_voice import ConfirmationVoice

    _, settings = live_app
    app = create_app(replace(settings, free_tier_tts=True))
    pcm = bytes([9, 10]) * 12
    wav = io.BytesIO()
    with wave.open(wav, "wb") as stream:
        stream.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
        stream.writeframes(pcm)
    calls = []

    def provider(request):
        calls.append(request.url.path)
        payload = json.loads(request.content)
        assert "ہنگامی سروس" in payload["contents"][0]["parts"][0]["text"]
        assert request.headers["x-goog-api-key"] == settings.api_key
        data = wav.getvalue() if mime == "audio/wav" else pcm
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{
            "inlineData": {"mimeType": mime, "data": base64.b64encode(data).decode()},
        }]}}]})

    with TestClient(app) as client:
        transport = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        app.state.confirmation_voice = ConfirmationVoice(transport, settings.api_key)
        try:
            for _ in range(2):
                result = client.get("/api/confirmation-voice/lite/ur/road")
                assert result.status_code == 200
                assert result.headers["content-type"] == "audio/wav"
                assert result.content == wav.getvalue()
            assert client.get("/api/confirmation-voice/lite/ur/private-data").status_code == 422
        finally:
            client.portal.call(transport.aclose)
    assert calls == ["/v1beta/models/gemini-3.8-flash-lite-tts:generateContent"]


@pytest.mark.parametrize("issue", ["quota", "empty audio", "timeout"])
def test_confirmation_voice_provider_failure_returns_empty_response(live_app, issue):
    from app.confirmation_voice import ConfirmationVoice

    _, settings = live_app
    app = create_app(replace(settings, free_tier_tts=True))
    calls = []

    def provider(request):
        calls.append(request.url.path)
        if issue == "quota":
            return httpx.Response(429)
        if issue == "timeout":
            raise httpx.ReadTimeout("test timeout", request=request)
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{
            "inlineData": {"mimeType": "audio/l16", "data": ""},
        }]}}]})

    with TestClient(app) as client:
        transport = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        app.state.confirmation_voice = ConfirmationVoice(transport, settings.api_key)
        try:
            for _ in range(2):
                assert client.get("/api/confirmation-voice/flash/en/road").status_code == 204
        finally:
            client.portal.call(transport.aclose)
    assert calls == ["/v1beta/models/gemini-3.8-flash-tts:generateContent"]


def test_cloud_confirmation_requires_free_tier_setting(live_app):
    app, _ = live_app
    with TestClient(app) as client:
        assert client.get("/api/confirmation-voice/flash/en/road").status_code == 204


def test_hosted_preview_refuses_production_and_uses_temporary_storage(monkeypatch):
    from pathlib import Path
    from tempfile import gettempdir

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_ENV", "preview")
    monkeypatch.setenv("MEHFOOZ_MODE", "offline")
    monkeypatch.setenv("MEHFOOZ_EPHEMERAL_PREVIEW", "0")
    monkeypatch.setenv("ADMIN_TOKEN", "private-test-token")
    with pytest.raises(ValueError, match="Production requires durable storage"):
        Settings.from_env()

    monkeypatch.setenv("MEHFOOZ_EPHEMERAL_PREVIEW", "1")
    monkeypatch.setenv("DATABASE_PATH", "/private/existing.sqlite3")
    settings = Settings.from_env()
    assert settings.database.parent == Path(gettempdir())
    assert settings.allowed_origins == ()
    assert settings.synthetic_only

    monkeypatch.setenv("VERCEL_ENV", "production")
    with pytest.raises(ValueError, match="Production requires durable storage"):
        Settings.from_env()
