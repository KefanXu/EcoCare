import assert from 'node:assert/strict';
import test from 'node:test';
import { samplePatient } from '../client/src/data/samplePatient';
import { textCase } from '../client/src/components/Study/textCaseModel';
import { conditionAt, studySteps } from '../client/src/components/Study/studyOrder';

for (const scenario of samplePatient.scenarios) {
  test(`text case includes every factor, connection and conflict for ${scenario.id}`, () => {
    const result = textCase(samplePatient, scenario);
    const entities = result.groups.flatMap(group => group.entities);
    assert.deepEqual(entities, samplePatient.entities);
    assert.equal(new Set(entities.map(entity => entity.id)).size, samplePatient.entities.length);
    assert.ok(entities.every(entity => entity.description));
    assert.equal(result.flows.length, samplePatient.flows.length);
    const groupedFlows = result.flowGroups.flatMap(group => group.flows);
    assert.equal(groupedFlows.length, result.flows.length);
    assert.deepEqual(new Set(groupedFlows.map(flow => flow.id)), new Set(result.flows.map(flow => flow.id)));
    for (const group of result.flowGroups) {
      assert.ok(group.flows.length > 0);
      assert.ok(group.flows.every(flow => flow.kind === group.kind));
    }
    for (const flow of result.flows) {
      assert.ok(flow.sourceEntity && flow.targetEntity);
      assert.ok(flow.description && flow.content && flow.label);
      assert.equal(flow.affected, scenario.breaksFlowIds.includes(flow.id));
    }
    assert.deepEqual(result.conflicts, [...samplePatient.baselineConflicts, ...scenario.addsConflicts]);
  });
}

test('text condition supports either order without relabeling historical picture sessions', () => {
  assert.equal(conditionAt('text-description', 0), 'text-description');
  assert.equal(conditionAt('EcoCare', 1, 'text-description'), 'text-description');
  assert.equal(conditionAt(undefined, 0), 'static-image');
  assert.equal(conditionAt('EcoCare', 1), 'static-image');
  assert.equal(studySteps('text-description')[0].phase, 'case');
  assert.equal(studySteps('EcoCare')[0].phase, 'explore');
});
