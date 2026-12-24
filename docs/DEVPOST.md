# Mehfooz AI — Karachi’s Intelligent Public Safety Network

## Elevator pitch

Mehfooz AI helps a simulated Karachi response center turn multilingual citizen reports, photos, and voice recordings into reviewable incidents. It connects nearby reports that may describe the same hazard and gives every reporter a tracking ID.

## Inspiration

One pothole can appear across several reports. A resident might describe it in Roman Urdu, another might attach a photo, and a third might leave a voice note. Operators need a quick way to see which reports may refer to the same hazard, what the evidence supports, and who should review it.

## What it does

The reporting screen opens on a Karachi map. Residents can move a pin, use GPS, or enter a landmark. On phones, the report sheet slides down so people can inspect the map. Residents can submit a description in English, Urdu, or Roman Urdu, attach a photo or audio recording, and share a location. In Gemini mode, the server sends the selected evidence to Gemini and validates the structured response. The resulting incident has a summary, a suggested severity with a reason, and a suggested department.

After saving, the app reads the suggested incident category aloud in English or Urdu. Roman Urdu users see Latin-script text and hear spoken Urdu. Gemini TTS generated the bundled confirmations.

Mehfooz AI compares recent reports using proximity, timing, and hazard evidence. Potential matches appear with reasons for the operator to review. Each reporter keeps their tracking ID. Operators can investigate incidents on a Karachi map, review severity and department breakdowns, and update status. Citizens can check the resulting timeline using their tracking IDs.

The command center supports a daily safety brief from aggregate incident data. Sample incidents and the included road-hazard photo are synthetic. Department recommendations and status updates are part of a simulation. The prototype performs no real dispatch.

## How we built it

- **Citizen portal and command center** run on React, TypeScript, Vite, Tailwind CSS, and Framer Motion.
- **Mapping and charts** use Leaflet, OpenStreetMap, and Recharts.
- **Incident APIs and storage** use FastAPI, Pydantic, and SQLite.
- **Evidence analysis** uses Gemini’s multimodal API and structured responses. The backend validates model output before saving analysis. An explicitly labeled offline mode supports a repeatable demo when model access is unavailable.
- **Related reports** use a backend matching step that combines spatial, temporal, and semantic evidence.

## Challenges

Different people describe the same hazard differently, even when they stand on the same street. We combined description and hazard evidence with location and time to give reviewers specific reasons to consider a match. Media findings, suggested actions, and operator decisions are visible at different steps of the workflow.

## What we’re proud of

The demo follows a synthetic incident from a citizen’s photo and Roman Urdu description through a second nearby report, operator review, and back to the citizen’s tracking timeline.

## What we learned

A useful triage recommendation needs a reason an operator can inspect. The same applies to duplicate detection. Location and timing narrow the search, while the report content helps explain why two incidents might be related.

## What’s next

We’d evaluate matching on consented local reports, review multilingual accessibility with Karachi residents, and work with municipal partners to define operational safeguards before any live pilot.

## Built with

React, TypeScript, Vite, Tailwind CSS, Framer Motion, Leaflet, OpenStreetMap, Recharts, Python, FastAPI, Pydantic, SQLite, and Google Gemini API.

## AI tools and data

Gemini is the application’s live multimodal analysis provider. We used OpenAI Codex for development assistance and OpenAI ImageGen for the labeled synthetic road-hazard photo. OpenAI Sound generated the synthetic voice note. The repository includes the full disclosure in `docs/AI-DISCLOSURE.md`.

## Submission fields

- **Track** Mehfooz — Safer Streets
- **Repository and demo links** Add the published GitHub URL and a hosted link to the working prototype or its demonstration.
- **Demo video and gallery** Attach the walkthrough MP4 and [screenshots](screenshots/) showing the command center, duplicate review, citizen form, and tracking history.
- **Team** Enter the registered team members and each person’s contributions.

See the [official CodeStorm Karachi rules](https://codestorm-karachi-hack-day.devpost.com/rules) for the submission fields.
