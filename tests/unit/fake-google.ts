/**
 * Runs the real drive-script/Code.js against an in-memory imitation of the Google services it uses.
 * This checks our script and engine together; it cannot check Google's side.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

interface FakeFile { id: string; name: string; bytes: Buffer; trashed: boolean; folder: string }

export class FakeGoogle {
  files = new Map<string, FakeFile>();
  folders = new Map<string, { id: string; name: string; trashed: boolean }>();
  props = new Map<string, string>();
  online = true;
  now: () => number = () => Date.now();
  calls: string[] = [];
  /** Runs once just before the next push is handled */
  beforePush?: () => void;
  private n = 0;
  private ctx: vm.Context;

  constructor(public key: string) {
    const wrapFile = (f: FakeFile) => ({
      getId: () => f.id, getName: () => f.name, isTrashed: () => f.trashed, setTrashed: (v: boolean) => (f.trashed = v),
      getBlob: () => ({ getDataAsString: () => f.bytes.toString('utf8'), getBytes: () => f.bytes }),
    });
    const wrapFolder = (id: string): unknown => ({
      getId: () => id, getUrl: () => `https://drive.google.com/drive/folders/${id}`, isTrashed: () => this.folders.get(id)!.trashed,
      createFolder: (name: string) => this.mkFolder(name, wrapFolder),
      createFile: (b: { bytes: Buffer; name: string }) => {
        const f = { id: `file${++this.n}`, name: b.name, bytes: b.bytes, trashed: false, folder: id };
        this.files.set(f.id, f);
        return wrapFile(f);
      },
      getFilesByName: (name: string) => {
        const l = [...this.files.values()].filter((f) => f.folder === id && f.name === name && !f.trashed);
        return { hasNext: () => l.length > 0, next: () => wrapFile(l.shift()!) };
      },
    });
    const self = this;
    class GDate extends Date { constructor() { super(self.now()); } }
    this.ctx = vm.createContext({
      Date: GDate, JSON, Math, String, Number,
      DriveApp: {
        createFolder: (name: string) => this.mkFolder(name, wrapFolder),
        getFolderById: (id: string) => { if (!this.folders.has(id)) throw new Error('No item'); return wrapFolder(id); },
        getFileById: (id: string) => { const f = this.files.get(id); if (!f) throw new Error('No item'); return wrapFile(f); },
      },
      Utilities: {
        newBlob: (d: string | Buffer, _m: string, name: string) => ({ bytes: Buffer.from(d as string), name }),
        base64Decode: (s: string) => Buffer.from(s, 'base64'), base64Encode: (b: Buffer) => b.toString('base64'),
      },
      PropertiesService: { getScriptProperties: () => ({
        getProperty: (k: string) => this.props.get(k) ?? null,
        setProperty: (k: string, v: string) => { if (v.length > 9216) throw new Error('Argument too large: value'); this.props.set(k, v); },
      }) },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t: string) => ({ setMimeType: () => t }) },
    });
    vm.runInContext(readFileSync('drive-script/Code.js', 'utf8').replace("'__KEY__'", `'${key}'`), this.ctx);
  }

  private mkFolder(name: string, wrap: (id: string) => unknown) {
    const id = `folder${++this.n}`;
    this.folders.set(id, { id, name, trashed: false });
    return wrap(id);
  }

  post(body: string): string {
    const q = JSON.parse(body);
    this.calls.push(q.action);
    if (q.action === 'push' && this.beforePush) { const f = this.beforePush; this.beforePush = undefined; f(); }
    this.ctx.__e = { postData: { contents: body } };
    return vm.runInContext('doPost(__e)', this.ctx) as string;
  }

  run<T>(expr: string): T { return vm.runInContext(expr, this.ctx) as T; }

  live(folderName: string): FakeFile[] {
    const ids = [...this.folders.values()].filter((f) => f.name === folderName).map((f) => f.id);
    return [...this.files.values()].filter((f) => ids.includes(f.folder) && !f.trashed);
  }

  /** Stand in for the browser's fetch */
  fetch = async (_url: unknown, init?: { body?: unknown }): Promise<Response> => {
    if (!this.online) throw new TypeError('Failed to fetch');
    return new Response(this.post(String(init?.body)));
  };
}
