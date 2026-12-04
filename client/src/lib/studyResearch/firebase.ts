import { initializeApp } from 'firebase/app';
import { browserSessionPersistence, getAuth, setPersistence, signInAnonymously, signOut, connectAuthEmulator } from 'firebase/auth';
import { doc, getFirestore, runTransaction, serverTimestamp, writeBatch, connectFirestoreEmulator } from 'firebase/firestore/lite';
import { splitPayload, type SubmissionDraft } from './submissionModel';

// Firebase web configuration is public. Access is enforced by Authentication and firestore.rules.
const app = initializeApp({
  apiKey: 'AIzaSyBUAKsCYoDLmLFphW5JrqVKgYUx9nsMx7Q',
  authDomain: 'ecocare-7dfc1.firebaseapp.com',
  projectId: 'ecocare-7dfc1',
  storageBucket: 'ecocare-7dfc1.firebasestorage.app',
  messagingSenderId: '939742427203',
  appId: '1:939742427203:web:c3edd2f545c8ceb288bcf6',
}, 'ecocare-study');
const auth = getAuth(app);
const db = getFirestore(app);
export async function signOutStudy() { await signOut(auth); }
if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATORS === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export async function uploadStudy(draft: SubmissionDraft, onProgress: (value: number) => void) {
  if (!navigator.onLine) throw new Error('We could not reach Firebase. Check your connection and try again. Your copy is still here.');
  if (!(import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATORS === '1')) {
    // Fail closed while a project is still using permissive test-mode rules.
    let probe: Response;
    try { probe = await fetch('https://firestore.googleapis.com/v1/projects/ecocare-7dfc1/databases/(default)/documents/studySubmissions/connection-check-nonexistent', { signal: AbortSignal.timeout(15000) }); }
    catch { throw new Error('We could not reach Firebase. Check your connection and try again. Your copy is still here.'); }
    if (probe.status !== 403 || (await probe.json()).error?.status !== 'PERMISSION_DENIED') {
      throw new Error('Private study access rules are not ready. Ask the researcher to publish the EcoCare Firestore rules before sending any data.');
    }
  }
  await setPersistence(auth, browserSessionPersistence);
  await auth.authStateReady();
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
  const chunks = splitPayload(draft.payload);
  const manifest = doc(db, 'studySubmissions', draft.sessionId);
  const completed = await runTransaction(db, async tx => {
    const existing = await tx.get(manifest);
    if (existing.exists()) {
      const data = existing.data();
      if (data.ownerUid !== user.uid || data.payloadHash !== draft.payloadHash || data.participantCode !== draft.participantCode) {
        throw new Error('This study already has a different submission. Download your copy and ask the researcher for help.');
      }
      return data.status === 'complete' ? data.completedAt.toDate().toISOString() as string : null;
    }
    tx.set(manifest, {
      schemaVersion: 1, sessionId: draft.sessionId, ownerUid: user.uid,
      participantCode: draft.participantCode, role: draft.role,
      payloadHash: draft.payloadHash, bytes: draft.bytes, recordCount: draft.recordCount,
      chunkCount: chunks.length, status: 'uploading', createdAt: serverTimestamp(), completedAt: null,
    });
    return null;
  });
  if (completed) { onProgress(100); return { submittedAt: completed, path: manifest.path }; }
  // Small batches stay below Firestore request limits. Deterministic IDs make retries idempotent.
  for (let offset = 0; offset < chunks.length; offset += 10) {
    const batch = writeBatch(db);
    chunks.slice(offset, offset + 10).forEach((json, i) => {
      const index = offset + i;
      batch.set(doc(manifest, 'chunks', String(index).padStart(4, '0')), { index, json });
    });
    await batch.commit();
    onProgress(Math.round(Math.min(offset + 10, chunks.length) / chunks.length * 95));
  }
  await runTransaction(db, async tx => {
    const snapshot = await tx.get(manifest);
    if (snapshot.data()?.status !== 'complete') tx.update(manifest, { status: 'complete', completedAt: serverTimestamp() });
  });
  // Server acknowledgement is the success boundary, never a local queued write.
  const receipt = await runTransaction(db, async tx => (await tx.get(manifest)).data()!);
  onProgress(100);
  return { submittedAt: receipt.completedAt.toDate().toISOString() as string, path: manifest.path };
}
