# Database

IndexedDB via Dexie. Database name `orthoportfolio`, schema version **2** (`SCHEMA_VERSION` in `src/db/db.ts`).

## Tables

| Table | Key | Indexes | Contents |
|---|---|---|---|
| `records` | `id` | `type, updatedAt, createdAt, parentId, *tags` | Every professional record (`ProRecord`): cases, follow-ups, research, publications, audit, CPD, teaching, clinical, documents, achievements, pathways, requirements, applications, offers, tasks, custom-section entries |
| `notes` | `id` | `createdAt, status` | Voice and typed notes: transcript, raw transcript, provider and location, status, tags, comments, created record ids, pending drafts |
| `audio` | `id` | `noteId` | Final audio blobs |
| `audioChunks` | `++id` | `sessionId, [sessionId+seq]` | Autosave chunks while recording, deleted when the note is saved, recovered at startup if left over |
| `files` | `id` | `recordId` | Attachments and documents (and the optional Whisper model, id `whisper-model`, which is never included in backups) |
| `taxonomy` | `id` | `kind` | Editable lists (procedures, roles, stages, countries…) with aliases, `archived`, `order` and `meta` |
| `tags` | `id` | `label` | Tags with aliases, colour and group |
| `vocabulary` | `id` | `term` | Preferred terms, mis-heard variants, an `ambiguous` flag |
| `tombstones` | `id` | — | Ids deleted for good, so other devices delete them too |
| `media` | `id` | `kind` | List of recordings and files, whether or not their contents are on this device |
| `snapshots` | `id` | `t` | Earlier versions kept on this device, compressed |
| `history` | `++id` | `at, recordId, action` | Local audit log: created, edited, verified, exported, deleted, restored, purged |
| `settings` | `key` | — | Row `drive`: the Drive address, key and optional encryption key; never in a backup. Row `app` holding `AppSettings` (profile, appearance, consents, reminders, custom fields and sections, backup status) |

### Record envelope

```ts
{
  id, type, data: { [fieldKey]: value }, tags: string[],
  createdAt, updatedAt, deletedAt: string | null,      // soft delete → Trash
  parentId?: string | null,                            // follow-up→case, requirement→pathway, publication→project
  attachments?: string[],                              // file ids
  origin?: { noteId, sourceText, extractor },          // provenance from dictation
  fieldMeta?: { [fieldKey]: { source, confidence, note } },
  isDemo?: true
}
```

Field values are strings, numbers, booleans, string arrays or arrays of small objects (audit cycles, activity logs). Dates are local `YYYY-MM-DD` strings. Timestamps are ISO.

## Migrations

Never edit an existing `version()` block. To change the schema:

```ts
this.version(3).stores({ records: 'id, type, updatedAt, createdAt, parentId, *tags, [type+updatedAt]' })
  .upgrade(async (tx) => {
    await tx.table('records').toCollection().modify((r) => { /* convert */ });
  });
```

Then bump `SCHEMA_VERSION`. Backups from older versions must still restore: convert them in `restoreBackup` if the shape changed. Newer backups are refused by older apps with a clear message.

Settings are merged over defaults on every read (`mergeSettings`), so new settings keys never need a migration.

## Backup format

```json
{
  "format": "orthoportfolio-backup",
  "formatVersion": 2,
  "schemaVersion": 2,
  "exportedAt": "…",
  "counts": { "records": 0, "notes": 0, "audio": 0, "files": 0, "tags": 0 },
  "checksum": "sha256 hex",
  "tables": { "records": [], "notes": [], "taxonomy": [], "tags": [], "vocabulary": [], "history": [], "settings": [], "tombstones": [], "media": [] },
  "blobs": { "audio": [{ "id", "mime", "base64", "meta" }], "files": [ … ] }
}
```

- **Validation.** Every table is validated with Zod (`backupSchema`). Invalid files are rejected and nothing is changed.
- **Integrity.** SHA-256 over the tables and every byte of every blob, checked on import against the text as written. Format 1 files, which covered only the start of each blob, are still accepted. Versions in Drive and on the device use the same format with empty `blobs`.
- **Merge.** Same `id`: the later `updatedAt` wins. Different `id` but the same content (for a case: date, procedure, diagnosis, institution): each entry already here can stand in for one from the file, so two identical operations on one day are both kept. Restoring into an empty app always replaces, so the profile and look come back too.
- **Replace.** All tables are cleared, then the backup is written exactly.
- **Encrypted.** `{ "format": "orthoportfolio-encrypted-backup", "kdf": "PBKDF2-SHA256", "iterations": 600000, "cipher": "AES-256-GCM", "salt", "iv", "ciphertext" }`. Everything uses Web Crypto. There is no password recovery.
