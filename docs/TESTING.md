# Verification

Verified December 25, 2026 PKT on Windows with Python 3.10, Node 24, and Chromium.

| Check | Result |
| --- | --- |
| Frontend build and TypeScript | Vite production build, `tsc --noEmit`, and a clean lockfile install passed. `npm audit` reported zero vulnerabilities. |
| Backend | Python compilation, dependency check, and nine pytest tests passed. |
| Browser workflow | Passed in both offline and live Gemini modes. A synthetic photo and Roman Urdu report yielded a tracking ID. The second English report surfaced as a potential match 39 m away with a shared pothole signal. Operator confirmation and the status change appeared in the application and citizen tracking. |
| Map and dashboard | OpenStreetMap loaded in Chromium. Risk heatmap and fit controls worked. Markers remained available with tiles blocked. Severity, department, and daily aggregate views rendered. |
| Mobile reporting | Report and tracking pages fit 320, 375, 390, 768, and 1024 CSS pixels. The form accepted Urdu text, switched among the three languages, and read controlled geolocation. |
| Voice input | Chromium recorded a controlled microphone fixture and attached it after stopping. File selection and API audio container validation also passed. |
| Accessibility | axe reported zero violations in the WCAG A/AA checks run on the command center, duplicate drawer, and mobile report form. |
| Access and data handling | Unauthenticated admin requests were denied. Citizen tracking excluded submitted text and coordinates. Tests covered invalid media, consent, upload metadata stripping, rate limiting, and concurrent duplicate creation. |
| Live Gemini model | The configured project's model endpoint returned HTTP 200 for `gemini-3.5-flash-lite` and advertised `generateContent`. The application then received structured responses from that API. |
| Live multimodal and language tests | The Roman Urdu report, photo, and voice clip returned findings for the pothole, broken asphalt, and exposed gravel, plus a summary of the voice note. A nearby report in English matched at 39 m. A separate Urdu-script report returned the flooding category and the Water & Drainage recommendation. |
| Live daily intelligence | Refreshing the brief in the authenticated command center generated and displayed a Gemini summary of the daily aggregate counts. |
| Gemini contract | Automated tests also verified request formatting, consent, structured-response validation, and provider-failure handling with a simulated provider. |

The recorded walkthrough uses live Gemini, labeled synthetic reports, and simulated operator actions. The offline analyzer uses report text and acknowledges attachments. Live Gemini interprets the attached photo and voice note.

## Repeat the checks

From the repository root on Windows:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe -m compileall -q backend scripts
Push-Location backend
..\.venv\Scripts\python.exe -m pytest -q
Pop-Location
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
```

Follow the [live demo script](DEMO.md) for the browser workflow. The [README](../README.md#enable-gemini-analysis) describes the live smoke test for a configured Gemini project.
