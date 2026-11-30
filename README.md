# WardScribe

A fictional ward-rounds prototype for Scaler × Wispr Flow: Kannada, Malayalam and Indian English recording/upload to reviewed clinical notes and an actionable team checklist. No real patient data. This is a local hackathon prototype, not a hospital deployment.

## Start without keys

Install Docker Desktop and start its Linux engine, then run:

```sh
docker compose up --build
```

Open http://localhost:4317. No .env or API key is needed for the main screen, patient workflow, labelled prepared demo, team updates and mock EHR. Ports bind to localhost by default. State persists in the Docker volume.

Alternatively with Node 22 or later (no npm install needed):

```sh
npm start
```

## Enable Gemini recording and upload

Copy `.env.example` to `.env`, set GEMINI_API_KEY locally and run `docker compose up --build` again. Compose reads .env; plain `npm start` does not automatically load it. For native Node use `node --env-file=.env server.js`. Never put keys in browser JavaScript or commit .env. WardScribe uses Gemini 3.5 Flash-Lite for audio processing and draft extraction. GEMINI_MODEL defaults to gemini-3.5-flash-lite in Docker, the Node backend and .env.example, and remains configurable for your account. Audio is sent from the Node backend to Google's generateContent endpoint. No SDK or third-party npm dependencies.

The app records first and processes after Stop; it is not continuous realtime transcription. Uploaded and microphone audio use the same Gemini extraction path. File limit 12 MB. Supported MIME types: WAV, MP3, WebM, M4A/MP4, OGG, FLAC, AAC. Uploaded files must actually contain decodable audio. Quota, missing-key and invalid-output failures show explicit errors; no fake transcript is substituted. Verify language recognition with your own fictional recordings before claiming accuracy. Browser microphone requires localhost or HTTPS. A phone accessing a laptop by plain HTTP IP may not get microphone access; use a trusted HTTPS setup for phone testing.

## Demonstrate the end-to-end flow

1. Give processing consent and choose the labelled fictional prepared demo. Listen to the bundled synthetic English recording; Kannada-English and Malayalam-English prepared transcript variants are clearly disclosed. They are not transcriptions of that English audio and not live model output.
2. Say the command “Next patient, bed twelve” with the browser voice-command control (Chrome speech service, if available), or enter the command manually. This is separate from Gemini recording. Search Ravi to see both matches. Confirm FIC-001 before linking. Manual setup and selection remain available.
3. Review original-language transcript and English clinical note. See the noise flag; open its transcript evidence and record clarification. No obscured investigation is ordered.
4. Change the report-review task from 15:00 to 16:30; confirm owner and date/time context. Confirm task and resolve all uncertainties, then mark note reviewed.
5. Open a second Team session to see the saved update. Both sessions share server state; edits use optimistic revisions to prevent silent overwrites.
6. Open mock EHR, select FIC-001, preview reviewed field mapping and fill. Wrong ID and unreviewed notes are rejected. Filling does not save or sign.

## Chrome extension

Open chrome://extensions, enable developer mode, Load unpacked, select `extension/`. Open http://localhost:4317/ehr.html and use the extension popup. It only fills this exact mock host/page, after preview and ID recheck. A built-in mock adapter also lets judges exercise mapping without installing the extension; it is labelled separately. No actual hospital EHR is integrated.

## Data and boundaries

Processing consent and optional local audio replay consent are separate. The backend never writes raw audio to disk; Gemini processes audio remotely. Retention refers only to browser-memory replay while the page is open, not archival storage. Notes, transcripts and checklist state persist as local JSON in `data/state.json` or the Docker volume. There is no production login, access control, audit-grade history or encryption-at-rest layer. Keep this localhost-only and fictional. The shared team sessions demonstrate synchronization, not authenticated treating-team authorization. Multi-recorder comparison and stethoscope hardware integration are future work; any system microphone may be used.

Gemini output is a draft; patient identity, medicines, allergies, owners, dates and uncertainties need human review. A review label is not clinical validation. The app does not prescribe, sign, or automatically place orders.

## Checks

```sh
npm test
npm run check
docker compose config
```

Official integration references: https://ai.google.dev/gemini-api/docs/audio and https://ai.google.dev/gemini-api/docs/structured-output . Live Gemini inference needs a user-provided server key; the prepared demo needs none.

## GitHub Pages tester

Open https://aswanthwuhan.github.io/Wardscribe/ to enter your Gemini key and open the main dashboard. Choose an existing patient or create a fictional patient, confirm the patient ID, then record or upload audio in the dashboard. Saved Demo Patient 1 and 2 encounters remain available from their patient histories without a key. Both Pages screens have masked key entry, Show/Clear key, a connection check and an editable Gemini model ID with suggestions from the account model list. A successful connection check verifies model-list access, not audio inference or remaining quota. Keys stay in memory and pass directly to the same-origin dashboard when opened from setup; re-enter them after reloading or opening a separate tab. Recording is transcribed after Stop and Generate draft, not while speaking. The static demo sends audio directly to Google only after consent and Generate draft. Use the Docker setup for persistent encounters, team actions and the mock EHR.
