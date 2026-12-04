import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import '../client/node_modules/fake-indexeddb/auto/index.mjs';
import { startSession, type StudySession } from '../client/src/components/Study/studyModel';
import { prepareSubmission, researchExport, splitPayload, submissionError, validParticipantCode } from '../client/src/lib/studyResearch/submissionModel';
import { clearResearch, readResearch, recordResearch, readSubmission, saveSubmission, recordingContext, recordingKey, type ResearchContext } from '../client/src/lib/studyResearch/journal';
import { beginAIRecord } from '../client/src/lib/studyResearch/capture';
import { streamChat } from '../client/src/lib/chatClient';

Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
const saved = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', { value: { getItem: (key: string) => saved.get(key) ?? null } });
const view = Object.assign(new EventTarget(), { location: { search: '?studyWorkspace=1&session=research-test' }, parent: undefined as unknown });
view.parent = view;
Object.defineProperty(globalThis, 'window', { value: view });
const context: ResearchContext = { sessionId: 'research-test', role: 'patient', phase: 'explore', trial: 2, surface: 'workspace' };

function completed(firstCondition: 'text-description' | 'EcoCare' = 'text-description'): StudySession {
  const session = startSession('patient', 'lce-insurance', 'lce-relocation', 'en', firstCondition);
  const answers = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, 3]));
  return { ...session, phase: 'complete', decisions: ['First decision', 'Second decision'], answers: [answers, answers] };
}

test('codes allow researcher identifiers but not email addresses, names with spaces, or path injection', () => {
  for (const value of ['P001', 'CG-001', 'Clinician_03', 'p.04', ' P123 ']) assert.equal(validParticipantCode(value), true);
  for (const value of ['', '  ', '../patient', 'A/B', 'Someone Name', 'person@example.com', 'a'.repeat(65)]) assert.equal(validParticipantCode(value), false);
});

test('UTF-8 chunks reassemble exactly and stay under the byte limit', () => {
  const payload = JSON.stringify({ text: '研究🧑🏽‍⚕️ care '.repeat(2000) });
  const parts = splitPayload(payload, 97);
  assert.equal(parts.join(''), payload);
  assert.ok(parts.every(part => new TextEncoder().encode(part).length <= 97));
  assert.deepEqual(JSON.parse(parts.join('')), JSON.parse(payload));
});

test('only fully completed valid studies can be prepared, in either order', async () => {
  for (const order of ['text-description', 'EcoCare'] as const) {
    const session = completed(order);
    const submission = await prepareSubmission(session, 'P001', { records: [], storageWarning: false });
    assert.equal(submission.participantCode, 'P001');
    assert.equal(submission.payloadHash.length, 64);
    assert.equal(JSON.parse(submission.payload).trials[0].condition, order);
    await assert.rejects(prepareSubmission({ ...session, phase: 'survey2' }, 'P001', { records: [], storageWarning: false }));
    await assert.rejects(prepareSubmission({ ...session, answers: [{}, {}] }, 'P001', { records: [], storageWarning: false }));
  }
});

test('journals keep prior conversations, isolate sessions, preserve first timestamps, and support clearing', async () => {
  recordResearch(context, 'chat-message', { content: 'First user question' }, 'user-one');
  recordResearch(context, 'chat-message', { content: 'Partial' }, 'assistant-one');
  const first = await readResearch(context.sessionId);
  recordResearch(context, 'chat-message', { content: 'Complete answer' }, 'assistant-one');
  recordResearch(context, 'chat-cleared', { messageIds: ['user-one', 'assistant-one'] });
  recordResearch(context, 'chat-message', { content: 'New chat question' }, 'user-two');
  recordResearch({ ...context, sessionId: 'another' }, 'click', { private: 'other study' });
  const result = await readResearch(context.sessionId);
  assert.equal(result.storageWarning, false);
  assert.equal(result.records.length, 4);
  const answer = result.records.find(item => item.id === 'assistant-one')!;
  assert.equal(answer.at, first.records.find(item => item.id === 'assistant-one')?.at);
  assert.deepEqual(answer.data, { content: 'Complete answer' });
  assert.ok(result.records.some(item => item.id === 'user-one'));
  const submission = await prepareSubmission(completed(), 'P2', result);
  await saveSubmission(submission);
  assert.deepEqual(await readSubmission(submission.sessionId), submission);
  assert.equal(researchExport(completed(), result).research.records.length, 0);
  await clearResearch(context.sessionId);
  assert.equal((await readResearch(context.sessionId)).records.length, 0);
  assert.equal((await readResearch('another')).records.length, 1);
});

test('capture is gated by active study state; AI output includes cancelled partial responses', async () => {
  assert.equal(recordingContext('workspace'), null);
  saved.set(recordingKey(context.sessionId), JSON.stringify({ ...context, enabled: false }));
  assert.equal(recordingContext('workspace'), null);
  saved.set(recordingKey(context.sessionId), JSON.stringify({ ...context, enabled: true }));
  assert.equal(recordingContext('workspace')?.sessionId, context.sessionId);
  const ai = beginAIRecord({ messages: [{ role: 'user', content: 'Can you refine my idea?' }] });
  ai.delta('A partial answer'); ai.finish('cancelled');
  const result = await readResearch(context.sessionId);
  const exchange = result.records.find(item => item.kind === 'ai-exchange')!.data as { response: string; status: string };
  assert.equal(exchange.response, 'A partial answer');
  assert.equal(exchange.status, 'cancelled');
  saved.clear();
});

test('Firebase failures are explained without claiming a successful submission', () => {
  assert.match(submissionError({ code: 'permission-denied' }), /not allowed/);
  assert.match(submissionError({ code: 'auth/operation-not-allowed' }), /not enabled/);
  assert.match(submissionError({ code: 'unavailable' }), /connection/);
});

test('AI streaming captures the full request and successful response, without changing displayed content', async () => {
  saved.set(recordingKey(context.sessionId), JSON.stringify({ ...context, enabled: true }));
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  globalThis.fetch = async () => new Response(new ReadableStream({ start(controller) {
    controller.enqueue(encoder.encode('data: {"delta":"First sentence. "}\n\n'));
    controller.enqueue(encoder.encode('data: {"delta":"第二句话。"}\n\ndata: [DONE]\n\n'));
    controller.close();
  } }), { status: 200 });
  try {
    let displayed = ''; let done = false;
    const request = { messages: [{ role: 'user' as const, content: 'Synthetic streaming test' }], context: { selectedEntities: ['pharmacy'] } };
    await streamChat(request, { onDelta: text => { displayed += text; }, onDone: () => { done = true; }, onError: message => assert.fail(message) });
    assert.equal(done, true);
    assert.equal(displayed, 'First sentence. 第二句话。');
    const result = await readResearch(context.sessionId);
    const exchange = result.records.filter(item => item.kind === 'ai-exchange').map(item => item.data as { request: typeof request; response: string; status: string }).find(item => item.status === 'complete')!;
    assert.deepEqual(exchange.request, request);
    assert.equal(exchange.response, displayed);
  } finally { globalThis.fetch = originalFetch; saved.clear(); }
});
