import assert from 'node:assert/strict';
import test from 'node:test';
import { eventPatient } from '../client/src/lib/eventPatient';
import { textCase } from '../client/src/components/Study/textCaseModel';
import { buildPersonalMaps } from '../server/src/research/maps';
import { syntheticIntake } from './personal-study-fixtures.test';

test('reported new resources appear in the active map and reading condition, without changing the baseline', () => {
  const intake = syntheticIntake();
  intake.connections.push({ id: 'new-link', source: 'friend', target: 'transport', description: 'Helps with the new bus route' });
  const [, baseline] = buildPersonalMaps(intake, 2);
  const original = JSON.stringify(baseline);
  const active = eventPatient(baseline, baseline.scenarios[0]);
  assert.equal(baseline.entities.some(e => e.id === 'transport'), false);
  assert.equal(active.entities.filter(e => e.id === 'transport').length, 1);
  assert.equal(active.flows.filter(f => f.id === 'new-link').length, 1);
  assert.equal(JSON.stringify(baseline), original);
  assert.equal(eventPatient(baseline, null), baseline);
  const read = textCase(baseline, baseline.scenarios[0]);
  assert.equal(read.groups.flatMap(group => group.entities).length, active.entities.length);
  assert.deepEqual(read.flows.map(f => f.id), active.flows.map(f => f.id));
  assert.equal(eventPatient(active, baseline.scenarios[0]).entities.length, active.entities.length);
});

test('invalid addition connections cannot render dangling endpoints', () => {
  const [baseline] = buildPersonalMaps(syntheticIntake(), 1);
  const active = eventPatient(baseline, { ...baseline.scenarios[0], addsFlows: [{ id: 'missing', source: 'friend', target: 'absent', label: 'Unconfirmed', content: '', kind: 'communication', description: '' }] });
  assert.equal(active.flows.some(f => f.id === 'missing'), false);
});
