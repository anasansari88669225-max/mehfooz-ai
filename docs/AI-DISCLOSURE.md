# AI tool and synthetic data disclosure

## AI in the application

- **Google Gemini API** processes citizen-provided text and attached image or voice evidence in live mode. It produces structured triage suggestions and can write a daily brief from aggregate incident data. Reviewers decide whether to confirm suggested matches and update status.
- **Offline demo mode** produces deterministic analysis without a Gemini call. The dashboard and demo walkthrough identify this mode explicitly.
- **Human decisions** are required for operational status changes. The entire response workflow is simulated and department suggestions do not initiate dispatch.

## Confirmation voice

Google Gemini 2.5 Flash Preview TTS and Gemini 3.1 Flash TTS Preview generated the English and Urdu confirmation recordings from fixed scripts. The client selects a recording using the saved report’s category and language. These scripts exclude identifying details, coordinates, tracking IDs and raw incident descriptions. The player can use a matching browser speech voice if a recording fails.

## AI used in development

- **OpenAI Codex** assisted with architecture, backend and frontend implementation, test creation, debugging, and submission materials.
- **OpenAI ImageGen** generated [the synthetic road-hazard photo](../demo/synthetic-road-hazard.png). The built-in tool was prompted to show a prominent pothole with broken asphalt and exposed gravel on an anonymous Karachi-inspired street and visibly label it `SYNTHETIC DEMO IMAGE`.
- **OpenAI Sound** generated the [fictional English voice note](../demo/synthetic-voice.wav) used to test voice input and show the three-input demo.

## Demo material

The image, example descriptions, seeded incidents, and scenario locations are for demonstration. The image depicts a fictional hazard. The pin placements are sample coordinates in Karachi and should only be used during the scripted demo. OpenStreetMap supplies the basemap under its own attribution.

## Third-party credits

- The interactive map uses Leaflet and tiles credited to [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Inter, Barlow Condensed, and IBM Plex Mono are served through Fontsource. Their bundled [font licenses](../frontend/public/licenses/) travel with the frontend build.
- The interface uses Lucide icons. Dependency manifests list the remaining libraries and frameworks.
