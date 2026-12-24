# Vercel Services preview

The repository root contains `vercel.json`. The Vite service builds `frontend/dist` and serves the interface, icons and bundled voice recordings. The FastAPI service uses `vercel_api:app` and installs `backend/requirements.txt` through the root requirements file. Public routing sends `/api` and `/api/*` to FastAPI with the prefix intact. The browser uses same-origin requests and hash-based page navigation. The local Vite development proxy still has a loopback default for local development.

Vercel Services is in beta on Hobby. For a private repository, the Hobby project owner must be the Git author recognized by Vercel. This configuration is for a synthetic Preview environment. Production startup is blocked until the incident store is durable. [Services](https://vercel.com/docs/services) · [Private Git deployments](https://vercel.com/docs/git#deploying-private-git-repositories)

## Preview environment variables

Set these only on the intended Preview environment. Start with offline mode for a synthetic preview. Keep Gemini keys and operator credentials in Vercel Secret variables.

| Variable | Requirement |
| --- | --- |
| `MEHFOOZ_EPHEMERAL_PREVIEW` | Required on Vercel Preview. Set to `1` to accept temporary synthetic incident storage. |
| `ADMIN_TOKEN` | Required on Vercel Preview. Use a unique private ASCII token of at least 16 characters with no whitespace. |
| `MEHFOOZ_MODE` | Optional. Defaults to `offline`. Set to `gemini` for live analysis, drafting, and optional cloud confirmations. |
| `GEMINI_API_KEY` | Secret required in Gemini mode. Use a project with billing disabled for free-tier use. |
| `GEMINI_MODEL` | Optional multimodal analysis model override. |
| `GEMINI_FREE_TIER_TTS` | Optional. Set to `1` only for a Gemini project with billing disabled. Omit to start with bundled confirmation clips. |
| `SEED_DEMO` | Optional. Defaults to `1` offline and `0` in Gemini mode. |
| `REPORTS_PER_MINUTE` | Optional per-instance report limit. Defaults to `12`. |

`DATABASE_PATH` and `CORS_ORIGINS` are local setup options. Hosted previews use scratch storage and same-origin routing. There is no client-side API URL or secret to configure. Vercel supplies `VERCEL` and `VERCEL_ENV` automatically.

## Storage and Hobby limits

- **Incident storage.** SQLite in a function's temporary directory is isolated to that instance. A saved synthetic report may disappear on a cold start and a different instance may fail to find its tracking ID. Durable reports, status history, duplicate review, and aggregate counts require a shared hosted database and a compatible storage adapter. This repository does not currently ship that adapter. [Runtime filesystem](https://vercel.com/docs/functions/runtimes#file-system-support)
- **Uploaded media.** The app validates and processes report photos and recordings in memory, then discards the originals. The bundled images and audio are static Vite assets. No object store is needed for small report attachments. The existing local limits of 5 MiB for images and 8 MiB for audio can exceed the Hobby limit of 4.5 MB for the entire multipart request. On Hobby, use small synthetic attachments. Preserving full-size uploads requires direct uploads to a private object store and an ingestion path that fetches and cleans up temporary objects. The larger request-body beta requires a paid plan. [Function body limits](https://vercel.com/docs/functions/limitations#request-body-size) · [Private Blob storage](https://vercel.com/docs/vercel-blob/private-storage)
- **Live voice.** FastAPI negotiates WebRTC over HTTPS. Audio travels between the browser and Gemini with Google's quota and browser permissions. TTS uses same-origin WAV responses, then bundled MP3s, local browser speech and written text. Generated confirmations are cached per instance from fixed phrases. Provider quotas and cold starts can affect the cloud cache and voice availability.
- **Hosted controls.** App-level rate limits are per instance. Before a public launch, use a shared abuse-control policy for public report, live voice and TTS endpoints. Real incident data belongs in an environment with access controls, retention policies and durable storage.

## Verification before release

From a local checkout, run the checks in the README. On an explicitly authorized Vercel preview, check `/api/health`, static voice assets under `/voice/`, operator authentication, and the tracking flow with a labeled synthetic report. Verify both cloud TTS sources and the bundled fallback with the project's quota. Treat cross-instance tracking and uploads above the Hobby body limit as production release blockers.
