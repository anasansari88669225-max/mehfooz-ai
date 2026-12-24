# Live demonstration

## Set up before judging

1. Follow the [repository setup instructions](../README.md). Open the [citizen map](http://127.0.0.1:8000/#report) and [command center](http://127.0.0.1:8000/#command) in separate tabs so the map and charts can load in advance.
2. For a live Gemini run, select `MEHFOOZ_MODE=gemini`, supply the server-side `GEMINI_API_KEY`, and unlock the command center using the configured `ADMIN_TOKEN`. Rehearse with the selected model and check the analysis provenance before presenting.
3. For a run without a Gemini credential, select `MEHFOOZ_MODE=offline`. Tell judges the build is using its deterministic demo analysis and point to the visible mode label. An offline server can still use internet basemap tiles when available.
4. Use a fresh SQLite database for the presentation to avoid earlier rehearsals showing up as duplicate candidates. Keep the [synthetic road-hazard image](../demo/synthetic-road-hazard.png) and the following two reports ready. The location coordinates are scenario inputs.

| Input | Report A | Report B |
| --- | --- | --- |
| Description | Gulshan-e-Iqbal mein sadak ke kinare bara gaddha hai. Asphalt toot gaya hai aur kankar bikhray hain. | There is a large pothole by the curb in Gulshan-e-Iqbal. Broken asphalt and loose gravel are visible in the lane. |
| Location label | Gulshan-e-Iqbal | Gulshan-e-Iqbal |
| Latitude | `24.92665` | `24.92690` |
| Longitude | `67.10741` | `67.10760` |
| Photo | `synthetic-road-hazard.png` | Leave blank |
| Optional audio | [`synthetic-voice.wav`](../demo/synthetic-voice.wav) | Leave blank |

## Run the demo

1. **Report the hazard.** Open **Report an incident**. Paste report A, enter its label and coordinates, and upload the synthetic image. For the live three-input walkthrough, also attach the included voice note. Select **Continue** to review the text, pin, and attachments. In Gemini mode, mark it as a synthetic test report and confirm that the data is safe to send to Gemini. Select **Submit report** and save the tracking ID. Listen for the confirmation in the detected language. Replay it with the circular arrow if automatic playback is blocked.
2. **Show the structured evidence.** In **Command center**, open the new incident. Read the actual summary, severity reason, and department recommendation. Point out the analysis mode. For a live run, show the visible hazard reported by Gemini only if the result supports it.
3. **Report the same hazard again.** Use **Report an incident** for report B. Enter the second location and select **Continue**. In Gemini mode, mark the report as synthetic and confirm consent. Submit the second report. Retain the second tracking ID.
4. **Review the potential duplicate.** Open report B in the command center. Show the match explanation, including location and hazard evidence when present. After checking both reports, select **Confirm match**. The reports remain trackable individually.
5. **Update the simulated workflow.** Change the status of report A to **Under review**, then select **Save status**. Show the incident’s latest timeline entry. If the judge asks, use **In progress** and **Resolved** to demonstrate the remaining steps.
6. **Close the loop.** Select **Track** in the citizen header or **Track a report** in the operator sidebar, enter report A’s ID, and show its updated status and history. Mention that residents can choose **Use GPS** on their own devices. Fixed pins make this scenario repeatable.

## If the run needs more time

- Recheck the analysis mode and configured model before the presentation. If live Gemini becomes unavailable, switch to offline mode and identify it by name before continuing. If switching mid-run, restart the scenario against the offline database and retain the new tracking IDs.
- Open **Safety intelligence** after showing the tracking update. In Gemini mode, select **Refresh brief** to generate a summary from the daily incident counts.
- Keep the [two-minute narration](PITCH.md) ready alongside this checklist.
