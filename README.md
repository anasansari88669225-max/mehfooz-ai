# Mehfooz AI

**Karachi’s Intelligent Public Safety Network** · CodeStorm Karachi 2026 · Mehfooz / Safer Streets

Mehfooz AI turns citizen reports into cases a simulated city operator can review. A citizen can describe a hazard in English, Urdu, or Roman Urdu, attach a photo or voice clip, and share a location. Gemini can turn those inputs into a structured summary, observable evidence, a severity recommendation, and suggested department. The command center brings related reports together for review, and citizens follow the outcome with a private tracking ID.

![Mehfooz AI reporting panel over a map of Karachi](docs/screenshots/citizen-report.png)

## Quick start

Install Python 3.10+ and Node.js 22.12+ or 24+. From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe scripts/serve.py
```

On macOS and Linux, use `.venv/bin/python` and `npm` in the same commands. Open [Mehfooz AI](http://127.0.0.1:8000) in a browser. The default offline demo uses labeled synthetic incidents and a local triage rule set. The local demo operator token is `mehfooz-demo`. Browser location and recording permissions require a trusted context such as localhost or HTTPS.

For frontend hot reload, start the FastAPI server from `backend/` with `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log` using the virtual environment interpreter. Start `npm run dev` from `frontend/` in a second terminal.

## Enable Gemini analysis

1. Copy `.env.example` to `.env` at the repository root.
2. Set `MEHFOOZ_MODE=gemini`, `GEMINI_API_KEY` from a free-tier Google AI Studio project, and `ADMIN_TOKEN` to a private value of at least 16 characters. Leave `GEMINI_MODEL` as `gemini-3.5-flash-lite` or set a supported multimodal model enabled for your project.
3. Pick a separate `DATABASE_PATH` if you want to preserve the clean offline fixture dataset. Set `SEED_DEMO=1` only if you want labeled synthetic starter incidents in live mode.
4. Restart the server, unlock the command center with your token, and submit the example from the [demo script](docs/DEMO.md). Successful analysis shows Gemini as its source. Gemini errors surface in the reporting flow.

For a repeatable live check, run `.venv\Scripts\python.exe scripts/check_gemini.py` from a second terminal once the server is in Gemini mode. It submits one labeled synthetic report with text, a photo, and voice, then checks the persisted analysis and provenance. Use a rehearsal database to keep the judging dataset fresh. Both `serve.py` and `check_gemini.py` accept `--port` when running a separate rehearsal instance.

The model and free tier are documented by Google. Actual availability depends on the API project and quota. Use synthetic or redacted content with the free tier. Keep faces, licence plates, private addresses, and identifying voice details out of demo uploads. See [model capabilities](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite), [pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite), and [Gemini API terms](https://aistudio.google.com/docs/terms#data-use-unpaid).

## Try the full loop

1. Open the map and select **Drop pin here**, click a location, use GPS, or enter coordinates. On a phone, drag the sheet handle down to see more of the map. Select **Continue** to review the report before sending. For a repeatable run, submit the [synthetic road-hazard photo](demo/synthetic-road-hazard.png) with the first report in the [demo script](docs/DEMO.md). Save the tracking ID.
2. Submit a separately worded report near the same pin. Select **Command center** in the header (the arrow on mobile). After signing in, inspect the duplicate suggestion and the evidence behind the match.
3. Confirm or dismiss the suggested link. Update the incident status as an operator and look up the tracking ID in the citizen portal to see the timeline.
4. Explore the map, risk heatmap, department and severity breakdowns, and daily safety intelligence.

## Live voice drafting

In Gemini mode, select **Start live voice** and allow microphone access to talk with Gemini Live Duplex 1. Describe a synthetic incident in English or Urdu. You can speak while the assistant replies, pause the microphone, mute the speakers, or end the session. Select **Use transcript in report** to copy your words into the editable description, then review and submit through the existing report form.

The app confirms the save after the submission succeeds. The conversation helps draft the report and does not contact emergency services. The server uses the existing Gemini project to negotiate WebRTC and keeps its API key on the server. Google applies a separate [Live Duplex quota](https://aistudio.google.com/docs/rate-limits#gemini-live-duplex-1). The report form also supports typed descriptions and recorded attachments. Offline mode still plays its bundled confirmation clips.

## Architecture and data handling

React, TypeScript, and Vite power the citizen portal and command center. Tailwind CSS and Framer Motion style and animate the interface. Leaflet and OpenStreetMap power the map, and Recharts renders incident breakdowns. FastAPI validates the API contract with Pydantic, calls Gemini from the backend, and persists cases and timelines in SQLite. Duplicate suggestions combine nearby location and time with overlap in normalized incident evidence. Operator decisions stay in the simulation.

Citizen tracking exposes a restricted status view. The command center requires operator authentication. The Gemini request excludes GPS coordinates and the location label. The app discards raw media after processing, and SQLite stores the incident analysis and workflow. Treat SQLite as private incident data, and keep the local demo bound to loopback. OpenStreetMap basemap tiles require internet access. See the [architecture diagram](docs/ARCHITECTURE.md) and [AI and asset disclosure](docs/AI-DISCLOSURE.md).

## Submission materials

- [Devpost project description](docs/DEVPOST.md)
- [Two-minute judging pitch](docs/PITCH.md)
- [Live demonstration script](docs/DEMO.md)
- [AI and asset disclosure](docs/AI-DISCLOSURE.md)
- [Test results](docs/TESTING.md)
- [Screenshots](docs/screenshots/)

This hackathon MVP is a public-safety simulation. Department recommendations and incident status updates stay inside the prototype. The official track and submission requirements are listed on [CodeStorm Karachi Devpost](https://codestorm-karachi-hack-day.devpost.com/rules).
