import type { LCE, Patient } from '../types/ecology';

/** Keep the before-event record intact while showing reported new resources. */
export function eventPatient(patient: Patient, scenario: LCE | null | undefined): Patient {
  if (!scenario?.addsEntities?.length && !scenario?.addsFlows?.length) return patient;
  const entities = [...patient.entities];
  const ids = new Set(entities.map(entity => entity.id));
  for (const entity of scenario.addsEntities ?? []) {
    if (!ids.has(entity.id)) { entities.push(entity); ids.add(entity.id); }
  }
  const flows = [...patient.flows];
  const flowIds = new Set(flows.map(flow => flow.id));
  for (const flow of scenario.addsFlows ?? []) {
    if (!flowIds.has(flow.id) && ids.has(flow.source) && ids.has(flow.target)) {
      flows.push(flow); flowIds.add(flow.id);
    }
  }
  return { ...patient, entities, flows };
}
