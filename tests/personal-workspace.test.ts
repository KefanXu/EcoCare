import assert from 'node:assert/strict';
import test from 'node:test';
import { configurePersonalStudy, personalDecisionPrompt, studyAIAllowed } from '../client/src/lib/personalStudyRuntime';
import { emptyEvent, type PersonalMap, type PersonalStudyAssignment } from '../server/src/research/model';
import { buildSystemPrompt } from '../server/src/systemPrompt';

const map = (eventId: string, label: string): PersonalMap => ({
  id: eventId, name: 'Your care', condition: 'Diabetes', background: 'Participant-reported care.',
  entities: [{ id: 'patient', label: 'You', category: 'stakeholder', layer: 'individual', description: 'Your care.' }, { id: label, label, category: 'stakeholder', layer: 'microsystem', description: label }],
  flows: [], baselineConflicts: [], scenarios: [{ id: eventId, name: eventId, description: 'A personal event', disruptsEntityIds: [label], breaksFlowIds: [], addsConflicts: [], suggestedPrompts: [] }],
});
const assignment: PersonalStudyAssignment = { id: 'personal-test', entryId: 'participant-test', subjectCode: 'TEST-LOCAL', role: 'patient', language: 'en', aiAllowed: false, firstCondition: 'text-description', orderSource: 'researcher', mapVersion: 'approved-v1', intakeRevision: 3, createdAt: new Date().toISOString(), maps: [map('change-one', 'first-helper'), map('change-two', 'second-helper')], events: [{ ...emptyEvent('change-one'), title: 'First change', status: 'settled', decision: 'I asked for help.' }, { ...emptyEvent('change-two'), title: 'Second change', status: 'upcoming' }] };
configurePersonalStudy(assignment);
const saved = new Map<string, string>();
Object.defineProperty(globalThis, 'window', { value: { location: { search: '?studyWorkspace=1&personalSession=personal-test&session=personal-test&trial=2&role=patient&event=change-two&lang=en' } }, configurable: true });
Object.defineProperty(globalThis, 'sessionStorage', { value: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value), removeItem: (key: string) => saved.delete(key) }, configurable: true });
Object.defineProperty(globalThis, 'localStorage', { get: () => { throw new Error('Personal studies must not access the public map cache'); }, configurable: true });
const { useEcoStore: store } = await import('../client/src/store/useEcoStore');
const model = await import('../client/src/components/Study/studyModel');

test('personal workspace loads the assigned event-specific map and preserves it through reset', () => {
  assert.equal(store.getState().patient.id, 'change-two');
  assert.equal(store.getState().activeScenarioId, 'change-two');
  assert.equal(store.getState().patient.entities.some(e => e.id === 'first-helper'), false);
  store.getState().setScenario('change-one');
  assert.equal(store.getState().activeScenarioId, 'change-two');
  store.getState().resetEcology();
  assert.equal(store.getState().patient.id, 'change-two');
  assert.equal(store.getState().patient.name, 'Your care');
});

test('personal study resumes only the correct approved version and assigned conditions', () => {
  const started = model.startSession('patient', 'change-one', 'change-two', 'en');
  const session = { ...started, id: assignment.id, personalAssignment: { id: assignment.id, entryId: assignment.entryId, mapVersion: assignment.mapVersion, intakeRevision: assignment.intakeRevision } };
  assert.ok(model.parseSession(JSON.stringify(session)));
  assert.equal(model.parseSession(JSON.stringify({ ...session, firstCondition: 'EcoCare' })), null);
  assert.equal(model.parseSession(JSON.stringify({ ...session, personalAssignment: { ...session.personalAssignment, mapVersion: 'another-version' } })), null);
  assert.equal(model.validEvents('lce-relocation', 'lce-insurance'), false);
  assert.equal(model.exportSession(session).studyTrack, 'personal-care-ecology');
  assert.equal(model.questionnaire('patient').some(text => text.includes('Jordan')), false);
});

test('past events ask about the reported decision and missing AI consent blocks network requests', async () => {
  assert.match(personalDecisionPrompt(1), /did you make/);
  assert.match(personalDecisionPrompt(2), /would you choose/);
  assert.equal(studyAIAllowed(), false);
  let calls = 0; const original = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error('Unexpected request'); };
  try {
    const { fetchProposals, streamChat } = await import('../client/src/lib/chatClient');
    assert.deepEqual(await fetchProposals({ messages: [], context: {} }), []);
    let error = '';
    await streamChat({ messages: [], context: {} }, { onDelta() {}, onDone() {}, onError(value) { error = value; } });
    assert.match(error, /permission/);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
});

test('AI instructions distinguish personal reports from the fictional case and retrospective decisions', () => {
  const prompt = buildSystemPrompt({ participantRole: 'caregiver', personalContext: { eventStatus: 'settled', reportedDecision: 'I asked a friend.' }, patient: { name: 'The person you support', condition: 'Diabetes', background: '' }, scenario: null, selectedEntities: [], selectedFlows: [], activeConflicts: [] });
  assert.match(prompt, /care reported by this participant/);
  assert.match(prompt, /do not assume the caregiver has diabetes/i);
  assert.match(prompt, /decision they made/);
  assert.doesNotMatch(prompt, /never assume the participant is that patient/);
});
