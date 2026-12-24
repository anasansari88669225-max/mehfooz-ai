# Vercel and Supabase release

Keep the Vercel project root at the repository root. Vercel Services builds Vite from `frontend/` and serves FastAPI through `vercel_api:app`. The ordered rewrites send `/api` and `/api/*` to FastAPI with the prefix intact. The frontend, bundled audio, and API share one origin. Use the GitHub integration to build remotely after approval. This avoids the Windows CLI builder-cache symlink failure. [Vercel Services](https://vercel.com/docs/services) · [Git deployments](https://vercel.com/docs/git)

## Configure Supabase after approval

1. Create or select a dedicated **Free** Supabase project. Use a separate Preview database and storage project where the account quota permits. Keep Preview inputs synthetic.
2. Review and apply both [SQL migrations](../supabase/migrations/) in order as the database owner. The first creates the private incident schema and application role. The second configures private photo and audio buckets with file size and MIME limits. Keep anonymous and authenticated Storage policies from granting access to either bucket.
3. Create a dedicated database login with a strong password and grant it only membership in `mehfooz_api`. The application account should lack schema ownership and database administration privileges. Form the transaction-pooler URL using that login. The pooler username normally ends in the project reference. Use `sslmode=verify-full` so the app verifies the server with trusted CA certificates.
4. Enable Supabase's S3 protocol for the project. Confirm Storage is patched to version 1.89.10 or newer before issuing signed PUT URLs. Copy the displayed endpoint and region, then generate server-only S3 credentials. These credentials have broad access within the project, so use dedicated Storage. Verify a browser CORS preflight and signed PUT from the eventual Vercel origin. [Supabase Storage advisory](https://github.com/supabase/storage/security/advisories/GHSA-3m3f-pjv4-x2fp)

The app checks the incident schema at startup. Existing SQLite files stay on the local machine. Moving old incident records is a separate data migration requiring approval.

## Vercel environment variables

| Variable | Requirement |
| --- | --- |
| `DATABASE_URL` | Secret. Restricted PostgreSQL transaction-pooler URL with `sslmode=verify-full`. |
| `SUPABASE_S3_ENDPOINT` | Exact project HTTPS endpoint ending in `/storage/v1/s3`. |
| `SUPABASE_S3_REGION` | Region shown in Supabase Storage settings. |
| `SUPABASE_S3_ACCESS_KEY_ID` | Server secret for signed uploads and cleanup. |
| `SUPABASE_S3_SECRET_ACCESS_KEY` | Paired server secret. |
| `CRON_SECRET` | Server secret of at least 32 ASCII characters. Vercel sends it to the production cleanup route daily at 03:00 UTC. Invoke the protected route manually to clean expired uploads in Preview. |
| `ADMIN_TOKEN` | Private ASCII operator token of at least 16 characters without whitespace. |
| `MEHFOOZ_MODE` | Optional. Defaults to `offline`; set `gemini` for cloud analysis and live voice drafting. |
| `GEMINI_API_KEY` | Server secret required in Gemini mode. Use a billing-disabled project for free-tier calls. |
| `GEMINI_MODEL` | Optional multimodal model override. |
| `GEMINI_FREE_TIER_TTS` | Optional. Enable with `1` after confirming Gemini billing is disabled. |
| `SEED_DEMO` | Optional. Defaults to `1` offline and `0` in Gemini mode. |
| `REPORTS_PER_MINUTE` | Optional per-instance throttle. Defaults to `12`. |

Vercel supplies `VERCEL` and `VERCEL_ENV`. Scope secrets to the intended environment. Browser builds use relative URLs and need no `VITE_*` secrets. `DATABASE_PATH` remains a local SQLite setting. A synthetic-only temporary preview can be enabled with `MEHFOOZ_EPHEMERAL_PREVIEW=1` and no storage settings. Its SQLite records are instance-local. Production requires PostgreSQL and private Storage.

## Upload and persistence behavior

Each report can claim one image slot and one audio slot. Each five-minute PUT URL is bound to the generated object key, MIME type, and byte length. The browser uploads bytes directly to private Supabase Storage. FastAPI receives only the report fields and opaque ticket, consumes the ticket once, validates the stored bytes, and sanitizes images before analysis. Raw media is deleted after ingestion. The authenticated cleanup also removes abandoned, failed, or reuploaded objects after expiry. PostgreSQL keeps the incident, duplicate review, and tracking timeline.

The 5 MiB photo and 8 MiB audio limits fit Supabase Free and avoid Vercel's 4.5 MB function body limit. Ticket issuance is capped across instances at five per minute and 24 per rolling day. Supabase Free currently includes 500 MB database space, 1 GB file storage and 5 GB uncached egress, and may pause idle projects. Vercel Hobby permits the daily cleanup schedule and is for personal, non-commercial use. Gemini quota and browser permissions still apply. [Supabase Free](https://supabase.com/pricing) · [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Request limits](https://vercel.com/docs/functions/limitations#request-body-size) · [Supabase S3 compatibility](https://supabase.com/docs/guides/storage/s3/compatibility)

## Approval and verification

After approval, connect the private repository to the Vercel project and use the remote Git build. Verify that Vercel recognizes the commit author as the Hobby project owner. Test on the approved Preview URL with synthetic content. Confirm the homepage, health API, and bundled audio; submit a photo and a WAV larger than 4.5 MB; confirm the upload goes directly to Supabase and the tracking history survives a fresh function instance. Check that anonymous object access fails, expired tickets fail, and authenticated cleanup removes an abandoned test object. Verify cloud TTS and bundled playback before making a public deployment.

To run the local PostgreSQL integration tests, apply the incident migration to an isolated loopback database named `mehfooz_test*`, grant the test login `mehfooz_api`, and set `MEHFOOZ_TEST_DATABASE_URL` before running pytest. These tests use synthetic data and a local S3 substitute. With no database URL, the local demo continues to use SQLite.
