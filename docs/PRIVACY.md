# Privacy and data handling

## Principles

1. **A portfolio, not a clinical record.** The app stores the surgeon's own professional activity: procedures done, broad de-identified indications, roles, outcomes in aggregate, research, teaching and credentials. It must never hold patient-identifiable information.
2. **Private by default.** No account, no analytics, no server of ours. Data stays in the browser unless the user connects their own Google Drive.
3. **Nothing leaves without consent.** Remote engines are off until the user explicitly allows each one, and the consent date is recorded and can be withdrawn.

## Patient identifiers

The app shows a persistent reminder on every case log screen and clinical form. `services/privacy.ts` scans case, follow-up, clinical and audit forms, transcripts and review cards, and warns about:

- patient record numbers (UHID, MRN, IP/OP/CR numbers, Aadhaar, ABHA, "hospital number")
- phone numbers and email addresses
- "patient Name…", "named …" and honorific + name patterns
- address-like text (house number + road, nagar, colony, sector…)
- date-of-birth mentions
- long digit runs (6 or more digits, excluding years)

These are warnings, not silent edits, so the user stays in control and the warning remains visible until the text is removed. Attachments on clinical records are labelled for evidence (such as signed logbook pages), never patient images.

## What is stored where

| Data | Location |
|---|---|
| Records, notes, audio, attachments, settings, history | IndexedDB in this browser profile |
| Theme, density and text size (to avoid a flash on load) | localStorage |
| App files for offline use | Service worker cache (code only, no data) |
| Backup files | Wherever the user saves them |
| Drive versions, recordings and files | The user's own Google Drive, folder "OrthoPortfolio backups", only if connected |

The on-device database is **not** encrypted by the app. Users should protect the device with a passcode and use a private browser profile. Exported backups can be encrypted (AES-256-GCM, PBKDF2-SHA256 with 600,000 iterations, through Web Crypto). There is no password recovery.

## What can leave the device, and when

| Feature | What is sent | To whom | Requires |
|---|---|---|---|
| Claude dictation | Live speech (handled by the host; the app receives text only) | Anthropic | Running as a Claude artifact, plus the user's consent in-app and in the host's own prompt |
| Browser speech recognition | Live microphone audio | The browser vendor's speech service (in most browsers) | The user's consent |
| Your transcription server | The recording file | A server the user operates | The user sets the address and gives consent |
| Cloud organising (Claude) | The note's text only, never audio | Anthropic | Running as a Claude artifact, plus the user's consent |
| Google Drive backup | Every entry, note, setting, recording and attachment | The user's own Google account | The user sets it up. Optional password: contents are then encrypted before they leave |

The recording screen always shows whether transcription is on this device or remote. Stored audio is sent only to the user's own Drive, once connected. Fonts and code are all served with the app; nothing loads from other sites. API credentials never live in the frontend: the "your server" option exists so that keys stay server-side.

## Deletion

- Deleting a record moves it to Trash (restorable). Purging removes it and its attachments.
- Deleting a note removes its transcript and audio. Records created from it remain.
- Settings → Data → *Delete everything* removes the whole database from the browser.
- Demo entries are labelled, excluded from exports by default, and removable in one step.

## About the Google Drive connection

- The permission Google asks for covers the whole Drive, because Apps Script has no narrower one for this. The script itself only creates, reads and bins files in its own folder; it is short enough to read.
- "Anyone" access means the address answers without a Google sign-in. The random key is what protects it. Address and key together (the connection code) give access to the backups, so treat them like a password. To cut off a lost device, delete the deployment in Apps Script and connect again.
- The key is stored on the device and never written into a backup.
- Without a password, anyone who can open that Google account can read the backups.
- A content security policy limits where the hosted page can send data: its own address and Google's script service only.
