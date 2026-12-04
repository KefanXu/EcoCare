export interface ResearchContext {
  sessionId: string;
  phase: string;
  trial: number;
  role: string;
  surface: 'study' | 'workspace';
}
export interface ResearchRecord extends ResearchContext {
  id: string;
  kind: string;
  at: string;
  updatedAt: string;
  data: unknown;
}

export const recordingKey = (id: string) => `ecocare:recording:${id}`;
export const RECORDING_WARNING = 'ecocare-research-storage-warning';
const RESEARCH_RECORD = 'ecocare-research-record';
const memory = new Map<string, ResearchRecord>();
const firstSeen = new Map<string, string>();
let database: Promise<IDBDatabase> | undefined;
let pending: Promise<unknown> = Promise.resolve();

function db() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ecocare-research', 1);
    request.onupgradeneeded = () => {
      const records = request.result.createObjectStore('records', { keyPath: ['sessionId', 'id'] });
      records.createIndex('sessionId', 'sessionId');
      request.result.createObjectStore('submissions', { keyPath: 'sessionId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = undefined; reject(request.error); };
    request.onblocked = () => reject(new Error('Research storage is blocked.'));
  });
}

async function transaction<T>(store: string, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, mode);
    const request = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? request.error);
    tx.onabort = () => reject(tx.error ?? new Error('Research storage write was interrupted.'));
  });
}

export function recordingContext(surface: ResearchContext['surface']): ResearchContext | null {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get(surface === 'workspace' ? 'studyWorkspace' : 'study') !== '1') return null;
    const id = surface === 'workspace' ? params.get('session') : JSON.parse(sessionStorage.getItem('ecocare.study.v1') ?? 'null')?.id;
    if (!id) return null;
    const state = JSON.parse(sessionStorage.getItem(recordingKey(id)) ?? 'null');
    if (!state?.enabled || state.sessionId !== id) return null;
    return { sessionId: id, phase: state.phase, trial: state.trial, role: state.role, surface };
  } catch { return null; }
}

export function recordResearch(context: ResearchContext, kind: string, data: unknown, id: string = crypto.randomUUID()) {
  // The outer page owns pending writes and recovery memory, even after the iframe closes.
  if (typeof window !== 'undefined' && window.parent !== window) {
    try {
      const event = new CustomEvent(RESEARCH_RECORD, { cancelable: true, detail: { context, kind, data, id } });
      if (!window.parent.dispatchEvent(event)) return id;
    } catch { /* A standalone workspace uses its own journal. */ }
  }
  const key = `${context.sessionId}:${id}`;
  const now = new Date().toISOString();
  if (!firstSeen.has(key)) firstSeen.set(key, now);
  const record: ResearchRecord = { ...context, id, kind, at: firstSeen.get(key)!, updatedAt: now, data: JSON.parse(JSON.stringify(data)) };
  memory.set(key, record);
  pending = pending.then(async () => {
    const existing = await transaction<ResearchRecord | undefined>('records', 'readonly', store => store.get([context.sessionId, id]));
    if (existing) { record.at = existing.at; firstSeen.set(key, existing.at); }
    return transaction('records', 'readwrite', store => store.put(record));
  }).then(() => {
    if (memory.get(key) === record) memory.delete(key);
  }).catch(() => {
    // Keep failed writes in memory for a recovery download; never silently discard them.
    window.dispatchEvent(new Event(RECORDING_WARNING));
    if (window.parent !== window) window.parent.dispatchEvent(new Event(RECORDING_WARNING));
  });
  return id;
}

export function attachResearchBridge(sessionId: string) {
  const receive = (event: Event) => {
    const detail = (event as CustomEvent).detail;
    if (detail?.context?.sessionId !== sessionId) return;
    event.preventDefault();
    recordResearch(detail.context, detail.kind, detail.data, detail.id);
  };
  window.addEventListener(RESEARCH_RECORD, receive);
  return () => window.removeEventListener(RESEARCH_RECORD, receive);
}

export async function readResearch(sessionId: string): Promise<{ records: ResearchRecord[]; storageWarning: boolean }> {
  await pending;
  let stored: ResearchRecord[] = [];
  let storageWarning = false;
  try { stored = await transaction('records', 'readonly', store => store.index('sessionId').getAll(sessionId)); }
  catch { storageWarning = true; }
  const records = new Map(stored.map(record => [record.id, record]));
  for (const record of memory.values()) if (record.sessionId === sessionId) { records.set(record.id, record); storageWarning = true; }
  return { records: [...records.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)), storageWarning };
}

export function readSubmission<T>(sessionId: string): Promise<T | undefined> {
  return transaction('submissions', 'readonly', store => store.get(sessionId));
}
export function saveSubmission<T extends { sessionId: string }>(value: T) {
  return transaction('submissions', 'readwrite', store => store.put(value));
}
export async function clearResearch(sessionId: string) {
  await pending;
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(['records', 'submissions'], 'readwrite');
    const request = tx.objectStore('records').index('sessionId').openCursor(sessionId);
    request.onsuccess = () => { const cursor = request.result; if (cursor) { cursor.delete(); cursor.continue(); } };
    tx.objectStore('submissions').delete(sessionId);
    tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(tx.error);
  });
  for (const [key, record] of memory) if (record.sessionId === sessionId) memory.delete(key);
  for (const key of firstSeen.keys()) if (key.startsWith(`${sessionId}:`)) firstSeen.delete(key);
}
