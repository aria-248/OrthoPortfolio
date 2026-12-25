# OrthoPortfolio

A private, local-first professional portfolio and surgical logbook for orthopaedic surgeons, built to collect evidence for international career moves.

**Open → Speak → Review → Save → Done.** You tap the microphone and talk about your day: several operations, a research meeting, a webinar. The app splits that into suggested entries. It never guesses a role, supervisor, outcome or date. You check the suggestions and save them.

> This is not an EMR or a patient-management system. It must never hold patient-identifiable information, and it actively warns when text looks like it contains some.

## What it does

| Area | Highlights |
|---|---|
| **Today** | One of seven quiet landscapes, a new one each day, that follow the clock from sunrise to night. One button to speak, six to add an entry from lists, your to-do list and theatre list. |
| **Voice** | Speak, check, save. Recordings are autosaved every second and recovered after an interruption. On-device rules split one note into several draft entries. Anything unclear is asked, never guessed. |
| **Case Log** | Choose from lists or tap the skeleton. Theatre list (plan now, log it afterwards), a body map, how your role is changing, a playbook of your own technique notes, sign-off sheets and summaries. |
| **To-do** | Arranged by day, with a week strip, an optional time, a morning notification, and one button that adds the list to the phone’s calendar. |
| **Inbox** | Notes kept for later. Slide to archive or delete; deleting asks first. |
| **Research** | Projects on a path from idea to published. Nothing is *Published* without a date and a DOI, PMID or link. |
| **Portfolio** | The whole record as a tree with a leaf for each entry, a one-page snapshot as PDF or picture, CVs, audit, courses, teaching, clinics, achievements and qualifications. |
| **Career** | Everything about posts and other countries, and only here: its own short setup, goals, requirements with sources and dates checked, applications, offers, and UK or New Zealand logbook columns. |
| **Backup** | Automatic versions in your own Google Drive, the same versions on the device, sync between devices, one-tap backup file, optional password. |
| **Personal** | Six colour sets in light and dark, seven views, photo or initials, what to be called, text size, your own lists, fields, sections and reminders. |
| **Exports** | PDF, CSV and calendar files, made on the device. |

## Setting it up

**[docs/SETUP.md](docs/SETUP.md)**: GitHub Pages, phones and Google Drive, step by step.

## For developers

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # dist/: the website, works at any address, offline once opened
npm run build:single # dist-single/index.html: one self-contained page, without Drive backup
npm test             # unit tests; two simulated devices sync through the real Drive script
npx playwright install chromium
npm run test:e2e     # browser tests: flows, accessibility, small screens, 5,000 operations
```

Node 20 or newer. Microphone and offline use need HTTPS or `localhost`. To publish from this source instead of uploading the built files, push it to GitHub and choose **Settings → Pages → Source: GitHub Actions**; `.github/workflows/deploy.yml` does the rest.

- [CLAUDE.md](CLAUDE.md): conventions for changing the code
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): modules, data flow, sync
- [docs/DATABASE.md](docs/DATABASE.md): tables, migrations, backup format
- [docs/PRIVACY.md](docs/PRIVACY.md): what is stored where, and what can leave the device
- [docs/TRANSCRIPTION.md](docs/TRANSCRIPTION.md): Whisper or your own transcription server

## Honest limitations

- Browsers can clear stored data. That is why Drive backup exists. Saving to Drive happens while the app is open, not when it is closed.
- Tested in Chromium at phone, tablet and laptop sizes, and against an imitation of Google's services. Not tested on physical phones, in Safari or Firefox, or against a live Google account.
- Live speech-to-text depends on the browser. In an iPhone Home Screen app, and wherever the browser has no speech service, the app opens the text box so you can use the microphone on the keyboard. Finished recordings are not turned into text unless Whisper or your own server is set up.
- Notifications cannot fire while the app is fully closed. The calendar buttons on the To-do list and in **Settings → Reminders** make the phone do the reminding.
- The rules engine handles common dictation patterns. Unusual phrasing lands in "Not organised" for you to convert.
- Career pages contain body names and home pages only. Eligibility, fees and timelines are yours to record from official sources.
