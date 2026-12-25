# Transcription engines

The app works without any engine: you record, then type the key points while listening back. Engines make that step automatic.

## Whisper.cpp in the browser (on device, experimental)

Audio never leaves the device.

1. Build the WebAssembly example from [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (`examples/whisper.wasm`, built with Emscripten as described in that repository).
2. Copy the generated `main.js` and the `.wasm` and worker files it loads into `public/whisper/`, so the app can load `./whisper/main.js`.
3. Download a ggml model. `ggml-base.en.bin` is a good balance; `tiny` is faster, `small` is more accurate.
4. Open **Settings → Voice → Whisper on this device → Choose model file**. The model is stored in IndexedDB on this device only, and is never included in backups.

The adapter (`src/services/transcription/whisper.ts`) decodes the recording, resamples it to 16 kHz mono with an `OfflineAudioContext`, writes the model into the Emscripten file system, and calls `Module.init` and `Module.full_default`. If your whisper.cpp version exposes a different API, adapt that file only.

Some browsers need cross-origin isolation (COOP/COEP headers) for multithreaded WebAssembly. Configure those on your host if Whisper runs single-threaded or fails to start.

## Your own transcription server (remote)

Use this for a cloud speech API without putting its key in the app.

- The app sends `POST <your URL>` with `multipart/form-data`: `audio` (the recording) and `language` (for example `en-IN`).
- It expects `200 { "text": "…" }`.
- The hosted app may only contact addresses listed when it was built: `VITE_TRANSCRIBE_ORIGIN=https://speech.example.org npm run build`.
- The address must use HTTPS (or `http://localhost` for development).

A minimal proxy holds your API key, forwards the audio to the speech service, and returns the text. Add your organisation's own access control.

## Browser speech recognition (remote in most browsers)

Chrome and Edge send audio to the vendor's speech service. Safari may process audio on the device or on Apple's servers. The app treats it as remote and asks for consent. It is live-only: it transcribes while you speak.

## Claude dictation (when published as a Claude artifact)

When OrthoPortfolio is opened as a Claude artifact in a Chromium browser or the Claude desktop app, the host's dictation can turn speech into text. The page never touches the microphone itself and receives only text. It is remote and needs consent.

## Medical vocabulary

Independent of the engine, **Settings → Vocabulary** lists preferred spellings and the mis-heard forms to correct ("p f n a" → PFNA, "oriff" → ORIF). Corrections are shown after each transcript and can be undone. Abbreviations are never expanded automatically. Mark ambiguous ones so they get a low confidence and a "Check" mark.
