import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-ecocare', firestore: { rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
after(async () => env?.cleanup());
beforeEach(async () => env.clearFirestore());
const meta = uid => ({ schemaVersion: 1, sessionId: 'session-123', ownerUid: uid, participantCode: 'P001', role: 'patient', payloadHash: 'a'.repeat(64), bytes: 100, recordCount: 1, chunkCount: 1, status: 'uploading', createdAt: serverTimestamp(), completedAt: null });

test('only the owner can create/read; strangers cannot read or list studies', async () => {
  const owner = env.authenticatedContext('owner').firestore();
  const other = env.authenticatedContext('other').firestore();
  const anonymous = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anonymous, 'studySubmissions', 'missing')));
  await assertFails(setDoc(doc(anonymous, 'studySubmissions', 'session-123'), meta('owner')));
  await assertFails(setDoc(doc(other, 'studySubmissions', 'session-123'), meta('owner')));
  await assertSucceeds(getDoc(doc(owner, 'studySubmissions', 'session-123')));
  await assertSucceeds(setDoc(doc(owner, 'studySubmissions', 'session-123'), meta('owner')));
  await assertSucceeds(getDoc(doc(owner, 'studySubmissions', 'session-123')));
  await assertFails(getDoc(doc(other, 'studySubmissions', 'session-123')));
  await assertFails(getDocs(collection(owner, 'studySubmissions')));
  await assertFails(updateDoc(doc(owner, 'studySubmissions', 'session-123'), { participantCode: 'P002' }));
});

test('chunks can be retried, not replaced; finalization seals all data', async () => {
  const owner = env.authenticatedContext('owner').firestore();
  const other = env.authenticatedContext('other').firestore();
  const ref = doc(owner, 'studySubmissions', 'session-123');
  await setDoc(ref, meta('owner'));
  const chunk = doc(ref, 'chunks', '0000');
  await assertSucceeds(setDoc(chunk, { index: 0, json: '{"test":true}' }));
  await assertSucceeds(setDoc(chunk, { index: 0, json: '{"test":true}' }));
  await assertFails(setDoc(chunk, { index: 0, json: 'changed' }));
  await assertFails(getDoc(doc(other, 'studySubmissions/session-123/chunks/0000')));
  await assertFails(setDoc(doc(ref, 'chunks', '0001'), { index: 1, json: 'out of range' }));
  await assertSucceeds(updateDoc(ref, { status: 'complete', completedAt: serverTimestamp() }));
  assert.equal((await getDoc(ref)).data().status, 'complete');
  await assertFails(setDoc(chunk, { index: 0, json: '{"test":true}' }));
  await assertFails(updateDoc(ref, { status: 'uploading', completedAt: null }));
  await assertFails(deleteDoc(ref));
});

test('rules reject malformed identifiers, oversized chunks and extra metadata', async () => {
  const owner = env.authenticatedContext('owner').firestore();
  const ref = doc(owner, 'studySubmissions', 'session-123');
  await assertFails(setDoc(ref, { ...meta('owner'), participantCode: 'person@example.com' }));
  await assertFails(setDoc(ref, { ...meta('owner'), extra: 'not allowed' }));
  await assertFails(setDoc(ref, { ...meta('owner'), chunkCount: 401 }));
  await setDoc(ref, meta('owner'));
  await assertFails(setDoc(doc(ref, 'chunks', '0000'), { index: 0, json: 'x'.repeat(180001) }));
});
