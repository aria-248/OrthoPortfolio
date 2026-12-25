# Architecture

## Overview

```
┌────────────── UI (React) ───────────────┐
│ Today · Case Log · Research · Portfolio │   features/*
│ Career · Inbox · Settings · Search      │
│ Capture sheet (record → review)         │
└───────────────┬─────────────────────────┘
                │ useLiveQuery (reactive reads)        writes
┌───────────────▼─────────────┐      ┌──────────────────────────┐
│ Repository  db/repo.ts      │◄─────│ Services                 │
│ validate · history · trash  │      │ recorder, transcription, │
└───────────────┬─────────────┘      │ extraction, backup, sync,│
                │                    │ export, search, privacy, │
┌───────────────▼─────────────┐      │ reminders, platform host │
│ Dexie / IndexedDB  db/db.ts │      └──────────────────────────┘
└─────────────────────────────┘
```

- **Domain-driven forms.** `domain/modules.ts` declares every record type's fields (kind, taxonomy source, required, quick, group). `RecordForm`, `RecordDetail`, CSV export, search and validation all read these definitions, so there is one form engine rather than one form per module. Custom fields and sections are `FieldDef`s stored in settings and merged at runtime (`fieldsFor`).
- **Taxonomies.** Procedures, subspecialties, roles, supervision levels, research stages, study types, CPD, teaching and clinical types, document types, requirement categories, application statuses and countries are rows in the `taxonomy` table. They can be renamed, archived, reordered and given aliases. Procedures carry `meta.subspecialty` and `meta.region`, which the extractor uses as *suggestions* with lower confidence.
- **Tags.** A separate `tags` table with aliases, colours and groups. Merging re-tags records and notes and keeps the old label as an alias, so voice and search still resolve it.

## Capture pipeline

1. **Record** (`services/recorder.ts`). `MediaRecorder` with a 1-second timeslice. Each chunk is written straight to `audioChunks`. On stop, the chunks are joined, saved to `audio`, and deleted in one transaction. At startup `recoverRecordings()` turns any leftover chunks into a *Recovered* Inbox note.
2. **Transcribe** (`services/transcription/providers.ts`). A provider interface with `live` engines (Claude dictation, Web Speech), `file` engines (Whisper WASM, your own server) and `manual`. `resolveProvider()` picks local first, then a remote engine the user consented to. Live engines start synchronously inside the user's click, as browsers and hosts require.
3. **Correct** (`services/extraction/vocabulary.ts`). Listed variants are replaced with preferred terms and the casing of terms is fixed. Corrections are shown and can be undone.
4. **Extract** (`services/extraction`). `rulesProvider` (on device, default) or `claudeProvider` (opt-in, consent-gated). Cloud output is schema-validated and passed through `fenceDraft()`, which drops guarded fields whose `source` is not in the transcript and caps confidence.
5. **Review** (`features/capture/Review.tsx`). One card per draft: a type switcher, an include toggle, the source quote, clarifying questions with one-tap answers ("Use 13 Dec", "Direct", "Indirect"), the quick fields with *From note* / *Check* marks, a project picker (add to an existing research project) and a case picker for follow-ups.
6. **Commit** (`services/extraction/commit.ts`). Only accepted drafts are written, each validated exactly like a hand-entered record. Failures stay pending in the note. The note's status becomes `converted`, `partially_converted` or `awaiting_review`, and the note itself is kept.

## Extraction engine

See `CLAUDE.md` for the sentence rules. Confidence below 0.75 shows a *Check* mark. Things the engine asks rather than guesses:

- No date mentioned → blank, with "Use recording date" offered.
- "under supervision" without direct or indirect → role *Primary surgeon*, supervision blank, plus a question.
- "performed" alone → no role (the spec's own example uses "performed" for an operation the user assisted on).
- "with Dr X" → supervisor at 0.6 confidence with a note. "under / supervised by Dr X" → 0.9.
- An ambiguous abbreviation in the vocabulary → kept as spoken at 0.5 confidence.
- "published" mentioned → stage not set to Published, plus a question asking for the date and DOI or PMID.
- A follow-up remark → a follow-up draft that must be linked to a case. Outcome is never inferred, and union status is taken only from explicit words ("united", "non-union").

## Platform host

`services/platform/host.ts` detects whether the app runs inside a Claude artifact. If it does, it uses the host's `dictation`, `downloads` and `sample` capabilities, otherwise standard browser APIs (`MediaRecorder`, `<a download>`, `window.print`). Capabilities are resolved lazily and every feature has a fallback.

## Backup and sync

```
edit → 12 s quiet → pull newest version → merge → push new version → Drive
                                   ↑ another device pushed first? pull, merge, try again
```

- **Script, not sign-in.** Google's browser-only sign-in gives short-lived tokens and needs a tap to renew each one, so it cannot save silently. The user therefore deploys a small web app in their own account (`drive-script/Code.js`), protected by a random key. Requests are `text/plain` posts because Apps Script cannot answer CORS preflights.
- **When.** After 12 quiet seconds, at most every 20 seconds, every 5 minutes while visible, when the app is hidden, reopened or back online. Only while the app is open.
- **Merge** (`services/sync/merge.ts`). Row by row, the later `updatedAt` wins, and the losing edit is kept in the history. Deletions travel as tombstones. Same-named tags and list items made on two devices are joined and links re-pointed.
- **Versions** (`retention.ts`). The newest four, then one per 10 minutes for 2 hours, per 4 hours for a day, per day for 9 days, per week for 5 weeks, per month to 100 days. That always covers latest, an hour, a day, two days, a week and a month. If an upload has over 30% fewer entries, nothing older is removed. The same rules apply to copies on the device (`services/backup/snapshots.ts`).
- **Go back** is a new edit, not an erase: later entries go to Trash and the state just before is saved first.
- **Recordings and files** are sent once each (limit 30 MB) to their own folder.

## Offline

- `public/sw.js` gets its file list and version from a plugin in `vite.config.ts` at build time, so every release is noticed. The app offers "Update" and never reloads under someone who is typing.
- All data is in IndexedDB, so search, exports and backup files work offline.

## Reminders

`services/notifications/reminders.ts` contains pure functions (`dailyCheckinDue`, `weeklyReview`, `inQuietHours`) that the Today screen and a one-minute in-app timer evaluate. System notifications go through the service worker registration when the user has allowed them. Timing while the app is closed is not guaranteed, and the UI says so.
