import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach } from 'vitest';
import { db, useDatabase } from '@/db/db';
import { ensureSeeded } from '@/db/repo';

// jsdom lacks SubtleCrypto; use Node's Web Crypto implementation
if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });

// jsdom's Blob cannot be structured-cloned into IndexedDB or read with arrayBuffer(); browsers' can
Object.defineProperty(globalThis, 'Blob', { value: NodeBlob, configurable: true, writable: true });

let n = 0;
beforeEach(async () => {
  useDatabase(`op-test-${Date.now()}-${n++}`);
  await ensureSeeded();
});
afterEach(async () => {
  await db.delete();
});
