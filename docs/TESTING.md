# Verification

Verified the map-first release on December 25, 2026 PKT on Windows with Python 3.10, Node 24, and Chrome. Test runs used isolated SQLite databases and synthetic input.

| Check | Result |
| --- | --- |
| Frontend build and TypeScript | Vite production build, `tsc --noEmit`, and a clean lockfile install passed. `npm audit` reported zero vulnerabilities. |
| Backend | Python compilation, dependency check, and 22 pytest cases passed, including 13 multilingual flood classification regressions. FastAPI emitted two dependency deprecation warnings. |
| Browser workflow | The offline workflow covered voice recording, report review, editing, Urdu flood routing, incident search, resolution and citizen tracking. The live rehearsal covered photo and audio upload, operator review and matching, and the citizen timeline. |
| Map and dashboard | OpenStreetMap loaded in Chrome. The citizen map accepted pin placement, layer switching and recentering. The dashboard rendered incident markers, a risk heatmap and department and severity breakdowns. |
| Mobile reporting | The map and report sheet fit 320, 375, 390, 768, and 1024 CSS pixels without horizontal overflow. The 390 px browser test collapsed and reopened the sheet, dropped a pin, used simulated GPS, submitted the Urdu Malir report to Gemini, and opened its tracking timeline. |
| Voice input | Chromium recorded a controlled microphone fixture and attached it after stopping. File selection and API audio container validation also passed. |
| Accessibility | The axe WCAG A/AA checks run on the mobile report form, command center and incident drawer reported zero violations. |
| Access and data handling | Unauthenticated admin requests were denied. Citizen tracking excluded submitted text and coordinates. Tests covered invalid media, consent, upload metadata stripping, rate limiting, and concurrent duplicate creation. |
| Live Gemini model | The configured project's model endpoint returned HTTP 200 for `gemini-3.5-flash-lite` and advertised `generateContent`. The application then received structured responses from that API. |
| Live multimodal and language tests | The Roman Urdu report, photo, and voice clip returned findings for the pothole, broken asphalt, and exposed gravel, plus a summary of the voice note. A nearby report in English matched at 39 m. A separate Urdu-script report returned the flooding category and the Water & Drainage recommendation. |
| Live daily intelligence | Refreshing the brief in the authenticated command center generated and displayed a Gemini summary of the daily aggregate counts. |
| Voice playback | Captured sound from Chrome’s Web Audio output for English and Roman Urdu road reports. The mobile Urdu flooding test exercised replay, stop, mute, volume and persistence. Headless Chrome exposed zero SpeechSynthesis voices, so a device-voice fallback could not be heard in this environment. |
| Gemini contract | Automated tests also verified request formatting, consent, structured-response validation, and provider-failure handling with a simulated provider. |

A Gemini request returned HTTP 503 during rehearsal. A subsequent run completed the live workflow with the same configuration.

The 90-second walkthrough with captured English and Urdu voice responses uses live Gemini, labeled synthetic reports, and simulated operator actions. The offline analyzer uses report text and acknowledges attachments. Live Gemini interprets the attached photo and voice note.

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
