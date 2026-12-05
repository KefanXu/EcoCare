import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { requireThat } from './validation.js';

export type Collection = 'entries' | 'subjects' | 'grants' | 'sessions' | 'throttles' | 'revisions' | 'approvals' | 'assignments' | 'audit';
export interface Reader {
  get<T>(collection: Collection, key: string): Promise<T | null>;
}
export interface Transaction extends Reader {
  set<T>(collection: Collection, key: string, value: T): void;
}
export interface ResearchStore extends Reader {
  transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T>;
  list<T>(collection: Collection, limit: number, where?: { field: string; value: string }): Promise<T[]>;
}

/** Only server Admin access; existing Firestore rules implicitly deny these collections. */
export class FirebaseResearchStore implements ResearchStore {
  constructor(private readonly db: Firestore) {}
  private ref(collection: Collection, key: string) {
    requireThat(/^[A-Za-z0-9_-]{1,128}$/.test(key));
    return this.db.collection(`ecocareResearch_${collection}`).doc(key);
  }
  async get<T>(collection: Collection, key: string): Promise<T | null> {
    const snapshot = await this.ref(collection, key).get(); return snapshot.exists ? snapshot.data() as T : null;
  }
  transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(async native => run({
      get: async <V>(collection: Collection, key: string) => {
        const snapshot = await native.get(this.ref(collection, key)); return snapshot.exists ? snapshot.data() as V : null;
      },
      set: <V>(collection: Collection, key: string, value: V) => {
        requireThat(Buffer.byteLength(JSON.stringify(value)) <= 750000, 413, 'Record is too large');
        native.set(this.ref(collection, key), value as Record<string, unknown>);
      },
    }));
  }
  async list<T>(collection: Collection, limit: number, where?: { field: string; value: string }): Promise<T[]> {
    requireThat(Number.isInteger(limit) && limit > 0 && limit <= 501);
    const ref = this.db.collection(`ecocareResearch_${collection}`);
    const query = where ? ref.where(where.field, '==', where.value) : ref;
    const result = await query.limit(limit).get(); return result.docs.map(d => d.data() as T);
  }
}

export async function productionStore(env: NodeJS.ProcessEnv = process.env): Promise<ResearchStore> {
  const name = 'ecocare-research';
  const existing = getApps().find(app => app.name === name);
  const credential = env.FIREBASE_SERVICE_ACCOUNT_JSON ? cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON)) : applicationDefault();
  await credential.getAccessToken();
  const app = existing ?? initializeApp({ credential }, name);
  return new FirebaseResearchStore(getFirestore(app));
}
