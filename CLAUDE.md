# CLAUDE.md: OrthoPortfolio conventions

Read this before changing code. The product principle wins every tie: **the surgeon should spend time practising medicine, not managing the app.** If a change makes the daily workflow (Open → Speak → Review → Save → Done) slower or busier, redesign it.

## Stack

React 18 + TypeScript (strict) + Vite, Tailwind CSS 3 (CSS-variable theme tokens), Dexie 4 over IndexedDB, Zod 3, lucide-react icons. Vitest + fake-indexeddb for unit tests, Playwright for end-to-end. No backend of ours: the optional Drive backup talks to `drive-script/Code.js`, which runs in the user's own Google account.

## Layout

```
src/
  app/          App shell, routing (plain #name hashes), global context (overlays, toasts, settings)
  components/   Reusable UI: ui/ primitives, RecordForm, RecordEditor, RecordDetail, RecordList
  domain/       Types, module field definitions (modules.ts), Zod schemas, seed taxonomies, settings
  db/           Dexie database (db.ts) and the repository (repo.ts) — the ONLY place that writes records
  services/     Recorder, transcription providers, extraction, backup, export, search, reminders, privacy, platform host
  features/     Screens: today, capture (record → transcript → review), inbox, cases, research, portfolio, career, settings, search
drive-script/   The Apps Script the user pastes into their Google account (ES5, no libraries)
tests/unit      Vitest (jsdom + fake-indexeddb). tests/e2e  Playwright.
```

## Rules

1. **One record envelope.** Every professional record is a `ProRecord` (`domain/types.ts`) whose payload lives in `data`. The fields for each type come from `MODULES` in `domain/modules.ts`. To add a field to a type, add a `FieldDef` there. Forms, detail views, search, CSV and backups pick it up automatically. User-defined fields follow the same path through `settings.customFields`.
2. **Write through the repository.** Use `createRecord`, `updateRecord`, `deleteRecord` (soft delete), `restoreRecord` and `purgeRecord` from `db/repo.ts`. They validate, stamp timestamps and write the audit history. Don't call `db.records.put` from UI code. Permanent deletion must go through `bury()` so other devices delete too.
3. **Never invent clinical or professional facts.** The extractor and any future provider must leave role, supervisor, procedure, outcome, complications, publication status, qualification and dates blank unless the words support them, and must attach `source` and `confidence` to each value. Cloud output goes through `fenceDraft()`. Drafts are saved only after the user confirms them.
4. **Publication safety.** `Published` requires a publication date plus a DOI, PMID or link (`MODULES.research/publication.validate`). Don't relax this.
5. **Privacy.** No patient identifiers. Keep `services/privacy.ts` warnings in every clinical form and in the transcript screen. Nothing leaves the device without a recorded consent (`settings.consents[providerId]`). Stored audio goes nowhere except the user's own Drive, and only after they connect it. Never put API credentials in frontend code.
6. **Local-first.** Every feature must work offline except optional remote engines. Use `saveFile()` from `services/platform/host.ts` for downloads (it handles both a plain browser and the Claude artifact host).
7. **Schema changes.** Add a new `this.version(n)` with an `.upgrade()` in `db/db.ts`, bump `SCHEMA_VERSION`, and keep backups restorable (`domain/schemas.ts`). See docs/DATABASE.md.
8. **UI.** Colourful but calm. Colours come only from the tokens in `src/app/appearance.ts` and `src/index.css`; each section has its own hue. No points, streaks, badges or guilt. Every control needs a label and a 44px target and must work with the keyboard. Respect `prefers-reduced-motion`. Check light and dark, 320px and 390px; `tests/e2e/quality.spec.ts` enforces most of this.
9. **Copy.** Plain, short, sentence case. Never claim more than is true ("encrypted backup", not "encrypted app"; "may be delayed", not "guaranteed").
10. **Tests.** Add or extend a unit test for any domain, extraction, repository or backup change, and an e2e test for new user flows. Run `npm run typecheck && npm test && npm run test:e2e`.

## What belongs where

- Anything about working in another country (destinations, goals, requirements, foreign logbook formats, currencies) lives in `src/features/career` only. An end-to-end test checks the other screens for it.
- The views on Today are drawn in `src/components/scenery/paint.ts`. Keep the top 42% open sky, details small, and check `SKIES` ink contrast in `tests/unit/looks.test.ts`.

## Sync rules (easy to break)

- Always pull and merge before pushing. Never push from an empty device over existing versions.
- Anything that changes a synced row must change `updatedAt` (the hooks in `db/db.ts` do it). Merges run inside `markMerge(tx)` so they don't look like edits.
- Return version text exactly as it was saved. Parsing and writing it out again changes the field order and fails its own checksum.
- `services/sync/retention.ts` and the rules in `drive-script/Code.js` must stay identical (a test compares them).
- Never build a release with `VITE_E2E=1`: it opens the content policy to a local test server.

## Extraction cheat-sheet

`services/extraction/rules.ts`:

- `splitSentences` splits the note (abbreviations like "Dr." are protected).
- The same date carries forward from earlier sentences. Future dates (task due dates) never carry.
- A sentence with a known procedure and no reading, teaching or CPD cue becomes case draft(s). A count ("two PFNAs") becomes that many drafts.
- A following sentence that only adds a role or supervisor attaches to the case(s) just mentioned.
- Otherwise the priority is task (sentence start) > achievement > audit > teaching > CPD > research > clinical. Unmatched sentences are returned for manual conversion.
- Procedures, synonyms and abbreviations come from the user's editable taxonomy plus aliases. Mis-hearings are fixed by the vocabulary (`vocabulary.ts`), which never expands abbreviations.
