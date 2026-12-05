import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyIntake } from '../server/src/research/model';
import type { ResearchEntry } from '../server/src/research/model';
import { addConnection, addFactor, IntakeDraftQueue, removeConnection, removeFactor, renameFactor, setBeforeAbsence, setImpactAvailability, submissionProblems, validDraft } from '../client/src/components/Research/careTags';
import type { IntakeRequest } from '../client/src/components/Research/careTags';
import { validateIntake } from '../server/src/research/validation';
import { copy, decisionPrompt } from '../client/src/components/Research/intakeCopy';

const initial = (): ResearchEntry => ({ id: 'entry-1', subjectCode: 'SYNTHETIC', role: 'patient', language: 'en', status: 'in-progress', createdAt: '', updatedAt: '', revision: 3, intake: emptyIntake('patient') });
const factor = (id: string) => ({ id, label: id, category: 'people' as const, description: '' });
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (error: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('nothing is preselected; duplicate factors and connections are not added', () => {
  let intake = emptyIntake('caregiver', 'zh');
  assert.deepEqual(intake.factors, []);
  intake = addFactor(intake, factor('partner'));
  assert.equal(addFactor(intake, { ...factor('other'), label: ' PARTNER ' }), intake);
  intake = addFactor(intake, factor('meals'));
  assert.equal(renameFactor(intake, 'meals', 'partner'), intake);
  const connection = { id: 'c', source: 'partner', target: 'meals', description: 'helps with' };
  intake = addConnection(intake, connection);
  assert.equal(addConnection(intake, { ...connection, id: 'duplicate' }), intake);
  assert.equal(addConnection(intake, { ...connection, target: 'missing' }), intake);
});

test('deleting a factor prunes references in both events without disturbing unrelated reports', () => {
  let intake = emptyIntake('patient');
  intake.factors = ['a', 'b', 'c'].map(factor);
  intake.connections = [{ id: 'ab', source: 'a', target: 'b', description: 'help' }, { id: 'bc', source: 'b', target: 'c', description: 'information' }];
  intake.events = intake.events.map(event => ({ ...event, beforeNotes: 'My own words', absentBeforeIds: ['a', 'b'], impacts: [{ factorId: 'a', direction: 'unsure', availability: 'unsure', note: '' }, { factorId: 'b', direction: 'easier', availability: 'new', note: 'Help' }], connectionChanges: [{ connectionId: 'ab', change: 'stopped', note: '' }, { connectionId: 'bc', change: 'unsure', note: '' }] })) as typeof intake.events;
  const next = removeFactor(intake, 'a');
  for (const event of next.events) {
    assert.deepEqual(event.absentBeforeIds, ['b']);
    assert.deepEqual(event.impacts.map(i => i.factorId), ['b']);
    assert.deepEqual(event.connectionChanges.map(c => c.connectionId), ['bc']);
    assert.equal(event.beforeNotes, 'My own words');
  }
  assert.equal(intake.factors.length, 3);
  assert.ok(removeConnection(next, 'bc').events.every(e => e.connectionChanges.length === 0));
});

test('no autosave or submit without storage permission', async () => {
  let calls = 0;
  const queue = new IntakeDraftQueue(initial(), (async () => { calls++; }) as IntakeRequest);
  queue.update({ ...queue.snapshot().draft, relationship: 'Friend' });
  assert.equal(await queue.flush(), false);
  assert.equal(await queue.submit(), false);
  assert.equal(calls, 0);
  assert.equal(queue.snapshot().dirty, true);
});

test('single flight saves latest changes after a slow response using acknowledged revision', async () => {
  const calls: { action: string; payload: any; response: ReturnType<typeof deferred<{ entry: ResearchEntry }>> }[] = [];
  const queue = new IntakeDraftQueue(initial(), ((action, payload) => { const response = deferred<{ entry: ResearchEntry }>(); calls.push({ action, payload, response }); return response.promise; }) as IntakeRequest);
  queue.update({ ...queue.snapshot().draft, consentToStore: true, relationship: 'First' });
  const saving = queue.flush();
  queue.update({ ...queue.snapshot().draft, relationship: 'Latest' });
  void queue.flush();
  assert.equal(calls.length, 1);
  calls[0].response.resolve({ entry: { ...initial(), revision: 4, intake: calls[0].payload.intake } });
  await tick();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].payload.revision, 4);
  assert.equal(calls[1].payload.intake.relationship, 'Latest');
  assert.equal(queue.snapshot().draft.relationship, 'Latest');
  assert.equal(queue.snapshot().dirty, true);
  calls[1].response.resolve({ entry: { ...initial(), revision: 5, intake: calls[1].payload.intake } });
  assert.equal(await saving, true);
  assert.equal(queue.snapshot().dirty, false);
});

test('conflicts preserve local answers and permanently stop retries and submit', async () => {
  let calls = 0;
  const queue = new IntakeDraftQueue(initial(), (async () => { calls++; throw { status: 409 }; }) as IntakeRequest);
  queue.update({ ...queue.snapshot().draft, consentToStore: true, relationship: 'Local answer' });
  assert.equal(await queue.flush(), false);
  assert.equal(queue.snapshot().error, 'conflict');
  assert.equal(await queue.retry(), false);
  assert.equal(await queue.submit(), false);
  assert.equal(queue.snapshot().draft.relationship, 'Local answer');
  assert.equal(calls, 1);
});

test('network failure never reports saved and a deliberate retry sends the latest draft', async () => {
  let fail = true;
  const queue = new IntakeDraftQueue(initial(), (async (_action, payload) => { if (fail) throw new Error('offline'); return { entry: { ...initial(), revision: 4, intake: payload!.intake } }; }) as IntakeRequest);
  queue.update({ ...queue.snapshot().draft, consentToStore: true });
  await queue.flush();
  assert.equal(queue.snapshot().dirty, true);
  queue.update({ ...queue.snapshot().draft, relationship: 'Updated while offline' });
  fail = false;
  assert.equal(await queue.retry(), true);
  assert.equal(queue.snapshot().entry.intake.relationship, 'Updated while offline');
});

test('submit waits for saves, freezes edits, and locks only after server acknowledgement', async () => {
  const calls: { action: string; payload: any; response: ReturnType<typeof deferred<{ entry: ResearchEntry }>> }[] = [];
  const queue = new IntakeDraftQueue(initial(), ((action, payload) => { const response = deferred<{ entry: ResearchEntry }>(); calls.push({ action, payload, response }); return response.promise; }) as IntakeRequest);
  queue.update({ ...queue.snapshot().draft, consentToStore: true });
  void queue.flush();
  queue.update({ ...queue.snapshot().draft, relationship: 'Latest' });
  const submitting = queue.submit();
  queue.update({ ...queue.snapshot().draft, relationship: 'Too late' });
  calls[0].response.resolve({ entry: { ...initial(), revision: 4, intake: calls[0].payload.intake } });
  await tick();
  calls[1].response.resolve({ entry: { ...initial(), revision: 5, intake: calls[1].payload.intake } });
  await tick();
  assert.equal(calls[2].action, 'submitIntake');
  assert.equal(calls[2].payload.revision, 5);
  assert.equal(calls[2].payload.intake.relationship, 'Latest');
  assert.equal(queue.snapshot().locked, false);
  calls[2].response.resolve({ entry: { ...initial(), status: 'submitted', revision: 6, intake: calls[2].payload.intake } });
  assert.equal(await submitting, true);
  assert.equal(queue.snapshot().locked, true);
  queue.update(emptyIntake('patient'));
  assert.equal(queue.snapshot().draft.relationship, 'Latest');
  assert.equal(await queue.submit(), false);
});

test('a successful HTTP response without a submitted entry is not a submission receipt', async () => {
  const entry = initial(); entry.intake.consentToStore = true;
  const queue = new IntakeDraftQueue(entry, (async () => ({ entry })) as IntakeRequest);
  assert.equal(await queue.submit(), false);
  assert.equal(queue.snapshot().locked, false);
  assert.equal(queue.snapshot().error, 'network');
});

test('submitted, reviewed and ready entries are read-only on resume', async () => {
  for (const status of ['submitted', 'reviewed', 'ready'] as const) {
    let calls = 0;
    const queue = new IntakeDraftQueue({ ...initial(), status }, (async () => { calls++; }) as IntakeRequest);
    queue.update({ ...queue.snapshot().draft, consentToStore: true });
    await queue.flush(); await queue.submit();
    assert.equal(queue.snapshot().locked, true);
    assert.equal(calls, 0);
  }
});

test('availability changes keep the event baseline valid without changing the other event', () => {
  let intake = emptyIntake('patient');
  intake.consentToStore = true;
  intake.factors = ['a', 'b'].map(factor);
  intake.connections = [{ id: 'ab', source: 'a', target: 'b', description: 'helps with' }];
  intake.events[0].impacts = [{ factorId: 'a', availability: 'unsure', direction: 'unsure', note: 'My words' }];
  intake.events[0].connectionChanges = [{ connectionId: 'ab', change: 'stopped', note: 'My explanation' }];
  const untouched = intake.events[1];
  intake = setImpactAvailability(intake, 0, 'a', 'new');
  assert.deepEqual(intake.events[0].absentBeforeIds, ['a']);
  assert.equal(intake.events[0].connectionChanges[0].change, 'unsure');
  assert.equal(intake.events[0].connectionChanges[0].note, 'My explanation');
  assert.equal(intake.events[1], untouched);
  assert.deepEqual(validateIntake(intake), intake);
  intake = setImpactAvailability(intake, 0, 'a', 'unavailable');
  assert.deepEqual(intake.events[0].absentBeforeIds, []);
  assert.deepEqual(validateIntake(intake), intake);
  intake = setBeforeAbsence(intake, 0, 'a', true);
  assert.equal(intake.events[0].impacts[0].availability, 'unsure');
  assert.equal(intake.events[0].impacts[0].note, 'My words');
  assert.deepEqual(validateIntake(intake), intake);
  intake = setImpactAvailability(intake, 0, 'a', 'new');
  intake = setBeforeAbsence(intake, 0, 'a', false);
  assert.equal(intake.events[0].impacts[0].availability, 'unsure');
  assert.deepEqual(validateIntake(intake), intake);
});

test('draft limits and helper additions match server bounds', () => {
  let intake = emptyIntake('patient'); intake.consentToStore = true;
  assert.equal(addFactor(intake, { ...factor('a'), label: 'x'.repeat(121) }), intake);
  assert.equal(addFactor(intake, { ...factor('a'), description: 'x'.repeat(601) }), intake);
  intake = addFactor(intake, { ...factor('a'), label: 'x'.repeat(120), description: 'x'.repeat(600) });
  intake = addFactor(intake, factor('b'));
  assert.equal(renameFactor(intake, 'b', 'x'.repeat(121)), intake);
  const connection = { id: 'ab', source: 'a', target: 'b', description: 'x'.repeat(601) };
  assert.equal(addConnection(intake, connection), intake);
  intake = addConnection(intake, { ...connection, description: 'x'.repeat(600) });
  Object.assign(intake.events[0], { title: 'x'.repeat(160), description: 'x'.repeat(1000), decision: 'x'.repeat(1000), beforeNotes: 'x'.repeat(1000), timing: 'x'.repeat(120) });
  assert.equal(validDraft(intake), true);
  assert.deepEqual(validateIntake(intake), intake);
  for (const field of ['description', 'decision', 'beforeNotes', 'timing', 'title'] as const) {
    const bad = structuredClone(intake); bad.events[0][field] += 'x';
    assert.equal(validDraft(bad), false, field);
  }
  intake.factors = Array.from({ length: 48 }, (_, i) => factor(`f-${i}`));
  assert.equal(addFactor(intake, factor('extra')), intake);
});

test('blank connection pauses saving locally and resumes when corrected', async () => {
  let calls = 0;
  const entry = initial(); entry.intake.consentToStore = true; entry.intake.factors = ['a', 'b'].map(factor);
  entry.intake.connections = [{ id: 'ab', source: 'a', target: 'b', description: 'helps' }];
  const queue = new IntakeDraftQueue(entry, (async (_action, payload) => { calls++; return { entry: { ...entry, intake: payload!.intake, revision: 4 } }; }) as IntakeRequest);
  queue.update({ ...entry.intake, connections: [{ ...entry.intake.connections[0], description: '' }] });
  assert.equal(await queue.flush(), false);
  assert.equal(queue.snapshot().error, 'validation');
  assert.equal(calls, 0);
  queue.update({ ...queue.snapshot().draft, connections: [{ ...entry.intake.connections[0], description: 'shares readings' }] });
  assert.equal(queue.snapshot().error, null);
  assert.equal(await queue.flush(), true);
  assert.equal(calls, 1);
});

test('submission checks caregiver relationship, factors, and event details or discussion', () => {
  const intake = emptyIntake('caregiver'); intake.consentToStore = true;
  assert.deepEqual(submissionProblems(intake).map(p => p.field), ['relationship', 'factors', 'event', 'event']);
  intake.relationship = 'Friend'; intake.factors = [factor('friend')];
  Object.assign(intake.events[0], { title: 'Changed work hours', description: 'Moved to an earlier shift', timing: 'Last year', status: 'settled' });
  intake.events[1].discussAtInterview = true;
  assert.deepEqual(submissionProblems(intake), []);
  assert.deepEqual(validateIntake(intake, true), intake);
});

test('past events ask about the decision made, upcoming events do not imply a past outcome', () => {
  const event = emptyIntake('patient').events[0];
  for (const status of ['settled', 'ongoing'] as const) {
    assert.match(decisionPrompt({ ...event, status }, copy('en')), /What decision did you make at the time/);
    assert.match(decisionPrompt({ ...event, status }, copy('zh')), /当时/);
  }
  assert.match(decisionPrompt({ ...event, status: 'upcoming' }, copy('en')), /might you need to decide/);
  assert.match(decisionPrompt({ ...event, status: 'happening' }, copy('en')), /are you deciding/);
});

test('withdrawing storage permission during a flight does not send subsequent edits', async () => {
  const response = deferred<{ entry: ResearchEntry }>(); let calls = 0;
  const entry = initial();
  const queue = new IntakeDraftQueue(entry, (() => { calls++; return response.promise; }) as IntakeRequest);
  const sent = { ...entry.intake, consentToStore: true };
  queue.update(sent); const saving = queue.flush();
  queue.update({ ...sent, consentToStore: false, relationship: 'Unsaved' });
  response.resolve({ entry: { ...entry, revision: 4, intake: sent } });
  assert.equal(await saving, false);
  assert.equal(calls, 1);
  assert.equal(queue.snapshot().dirty, true);
  assert.equal(queue.snapshot().draft.consentToStore, false);
});
