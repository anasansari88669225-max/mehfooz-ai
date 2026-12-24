"""Smoke-test a running local Gemini-mode app with a synthetic photo report."""

import os
from pathlib import Path

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
PHOTO = ROOT / "demo" / "synthetic-road-hazard.png"
SYNTHETIC_REPORT = {
    "description": "Gulshan-e-Iqbal mein sadak ke kinare bara gaddha hai. Asphalt toot gaya hai aur kankar bikhray hain.",
    "location_label": "Gulshan-e-Iqbal",
    "latitude": "24.92665",
    "longitude": "67.10741",
    "synthetic": "true",
    "consent": "true",
}


def get_json(response: httpx.Response) -> dict:
    if response.is_error:
        raise SystemExit(f"{response.request.method} returned HTTP {response.status_code}. Check the server console.")
    return response.json()


def main() -> None:
    load_dotenv(ROOT / "backend" / ".env", override=False)
    load_dotenv(ROOT / ".env", override=False)
    token = os.getenv("ADMIN_TOKEN", "").strip()
    if not token:
        raise SystemExit("Set the app's ADMIN_TOKEN in the local environment before running this check.")

    with httpx.Client(base_url="http://127.0.0.1:8000/api", timeout=75, trust_env=False) as client:
        health = get_json(client.get("/health"))
        if health.get("mode") != "gemini":
            raise SystemExit("Start the app in Gemini mode. No report was created.")

        with PHOTO.open("rb") as photo:
            report = get_json(client.post(
                "/reports",
                data=SYNTHETIC_REPORT,
                files={"image": (PHOTO.name, photo, "image/png")},
            ))
        tracking_id = report["tracking_id"]
        incident = get_json(client.get(f"/incidents/{tracking_id}", headers={"Authorization": f"Bearer {token}"}))

    analysis = incident["analysis"]
    if incident.get("analysis_source") != "gemini" or "image" not in incident.get("modalities", []):
        raise SystemExit("The report did not identify Gemini and the image as analysis inputs.")
    if analysis.get("category") != "road" or not analysis.get("visual_findings"):
        raise SystemExit("Gemini responded, but the fixture lacked the expected road-hazard image findings.")

    print(f"PASS: {health['model']} returned structured text-and-image findings.")
    print(f"Synthetic report {tracking_id}: {analysis['title']}")


if __name__ == "__main__":
    try:
        main()
    except httpx.RequestError as exc:
        raise SystemExit(f"Could not reach the local app ({type(exc).__name__}).") from exc
