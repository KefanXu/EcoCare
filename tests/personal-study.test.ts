import test from 'node:test';
import assert from 'node:assert/strict';
import type { PersonalIntake, MapSuggestion } from '../server/src/research/model';
import { validateIntake, validateSuggestions, requireStudyReady } from '../server/src/research/validation';
import { acceptSuggestions, buildPersonalMaps } from '../server/src/research/maps';
import { validatePreparation } from '../server/src/research/ai';

import { syntheticIntake } from './personal-study-fixtures.test';

test('intake validates bounded data, consent, IDs, and every reference', () => {
  assert.deepEqual(validateIntake(syntheticIntake(), true), syntheticIntake());
  const invalid: PersonalIntake[] = [];
  let i = syntheticIntake(); i.factors.push(i.factors[0]); invalid.push(i);
  i = syntheticIntake(); i.connections[0].source = 'missing'; invalid.push(i);
  i = syntheticIntake(); i.events[0].absentBeforeIds = ['missing']; invalid.push(i);
  i = syntheticIntake(); i.events[0].impacts[0].factorId = 'missing'; invalid.push(i);
  i = syntheticIntake(); i.events[0].connectionChanges = [{ connectionId: 'missing', change: 'stopped', note: '' }]; invalid.push(i);
  i = syntheticIntake(); i.events[1].absentBeforeIds = []; invalid.push(i);
  i = syntheticIntake(); i.factors[0].id = 'patient'; invalid.push(i);
  i = syntheticIntake(); i.factors[0].description = 'x'.repeat(601); invalid.push(i);
  i = syntheticIntake(); i.consentToStore = false; invalid.push(i);
  for (const value of invalid) assert.throws(() => validateIntake(value));
  assert.throws(() => validateIntake({ ...syntheticIntake(), approved: {} }));
  assert.throws(() => validateIntake(JSON.parse('{"__proto__":{"polluted":true}}')));
  assert.throws(() => validateIntake({ ...syntheticIntake(), factors: Array(49).fill(syntheticIntake().factors[0]) }));
});

test('discussion is allowed at submission but blocks study approval; past decisions are retained and required', () => {
  const intake = syntheticIntake(); intake.events[1].discussAtInterview = true; intake.events[1].title = '';
  assert.doesNotThrow(() => validateIntake(intake, true)); assert.throws(() => requireStudyReady(intake));
  const missingDecision = syntheticIntake(); missingDecision.events[0].decision = ''; assert.throws(() => requireStudyReady(missingDecision));
  const maps = buildPersonalMaps(syntheticIntake(), 3);
  assert.match(maps[0].scenarios[0].description, /Decision made: I changed when I planned meals/);
});

test('event baselines are isolated, include a neutral center, and additions are not baseline facts', () => {
  const intake = syntheticIntake();
  intake.connections.push({ id: 'transport-meals', source: 'transport', target: 'meals', description: 'Brings food home' });
  const [first, second] = buildPersonalMaps(intake, 4);
  assert.ok(first.entities.some(e => e.id === 'transport')); assert.ok(!second.entities.some(e => e.id === 'transport'));
  assert.ok(second.scenarios[0].addsEntities?.some(e => e.id === 'transport'));
  assert.ok(second.scenarios[0].addsFlows?.some(f => f.id === 'transport-meals'));
  assert.ok(!second.flows.some(f => f.id === 'transport-meals'));
  assert.equal(first.entities.find(e => e.id === 'patient')?.label, 'You');
  assert.equal(first.provenance.sources['factors/patient'].origin, 'derived');
  intake.role = 'caregiver'; intake.relationship = 'Partner';
  assert.equal(buildPersonalMaps(intake, 4)[0].entities.find(e => e.id === 'patient')?.label, 'Person you support');
  assert.match(second.scenarios[0].description, /New after event, not in baseline: Transport/);
  assert.equal(second.provenance.effectBasis, 'expected');
  first.entities[0].label = 'Changed'; assert.notEqual(second.entities[0].label, 'Changed');
});

test('positive, mixed, and unknown effects are visible but never imply broken flows or disruptions', () => {
  for (const direction of ['easier', 'both', 'unsure'] as const) {
    const intake = syntheticIntake(); intake.events[0].impacts[0].direction = direction;
    const map = buildPersonalMaps(intake, 1)[0];
    assert.deepEqual(map.scenarios[0].disruptsEntityIds, []); assert.deepEqual(map.scenarios[0].breaksFlowIds, []);
    assert.match(map.entities.find(e => e.id === 'meals')!.description, new RegExp(direction));
  }
  const intake = syntheticIntake(); intake.events[0].impacts[0].direction = 'harder';
  let map = buildPersonalMaps(intake, 1)[0]; assert.deepEqual(map.scenarios[0].disruptsEntityIds, ['meals']); assert.deepEqual(map.scenarios[0].breaksFlowIds, []);
  intake.events[0].connectionChanges = [{ connectionId: 'meal-help', change: 'stopped', note: 'No longer planning together' }];
  map = buildPersonalMaps(intake, 1)[0]; assert.deepEqual(map.scenarios[0].breaksFlowIds, ['meal-help']);
});

test('accepted/rejected suggestions never mutate reports and cannot overwrite them or reference rejected factors', () => {
  const intake = syntheticIntake(); const original = structuredClone(intake);
  const proposals: MapSuggestion[] = [
    { id: 's-factor', kind: 'factor', explanation: 'Possible additional support, to confirm', factor: { id: 'nurse', label: 'Nurse', category: 'people', description: 'Possible support' } },
    { id: 's-link', kind: 'connection', explanation: 'Possible practical support', connection: { id: 'nurse-meals', source: 'nurse', target: 'meals', description: 'Discusses meal planning' } },
  ];
  assert.throws(() => acceptSuggestions(intake, proposals, ['s-link']));
  assert.throws(() => acceptSuggestions(intake, proposals, ['missing']));
  assert.throws(() => acceptSuggestions(intake, proposals, ['s-factor', 's-factor']));
  const maps = buildPersonalMaps(intake, 9, proposals, ['s-factor', 's-link']);
  assert.equal(maps[0].provenance.sources['factors/nurse'].origin, 'accepted-ai');
  assert.equal(maps[0].provenance.sources['factors/friend'].origin, 'reported');
  assert.match(maps[0].entities.find(e => e.id === 'nurse')!.description, /Accepted AI suggestion/);
  assert.ok(!buildPersonalMaps(intake, 9, proposals, [])[0].entities.some(e => e.id === 'nurse'));
  assert.deepEqual(intake, original);
  assert.throws(() => validateSuggestions([{ ...proposals[0], factor: { ...proposals[0].factor!, id: 'friend' } }], intake));
  assert.throws(() => validateSuggestions([{ id: 's-impact', kind: 'impact', explanation: 'overwrite', eventId: intake.events[0].id, impact: intake.events[0].impacts[0] }], intake));
  assert.throws(() => validatePreparation({ suggestions: proposals, model: 'test', sources: { 's-factor': ['other-participant/factor'], 's-link': ['events/unknown'] } }, intake));
});
