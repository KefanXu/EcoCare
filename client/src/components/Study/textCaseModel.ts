import { FLOW_LABEL, LAYER_ORDER, type FlowKind, type LCE, type Patient } from '../../types/ecology';
import { eventPatient } from '../../lib/eventPatient';

/** Keep the reading condition in sync with the facts available in the map. */
export function textCase(patient: Patient, scenario: LCE) {
  patient = eventPatient(patient, scenario);
  const flows = patient.flows.map(flow => ({
    ...flow,
    sourceEntity: patient.entities.find(entity => entity.id === flow.source)!,
    targetEntity: patient.entities.find(entity => entity.id === flow.target)!,
    affected: scenario.breaksFlowIds.includes(flow.id),
  }));
  return {
    groups: LAYER_ORDER.map(layer => ({ layer, entities: patient.entities.filter(entity => entity.layer === layer) })),
    flows,
    flowGroups: (Object.keys(FLOW_LABEL) as FlowKind[]).map(kind => ({ kind, flows: flows.filter(flow => flow.kind === kind) })).filter(group => group.flows.length),
    conflicts: [...patient.baselineConflicts, ...scenario.addsConflicts],
  };
}

export const TEXT_LAYER_LABELS = {
  individual: 'Jordan and daily care',
  microsystem: 'Home, family, and work',
  mesosystem: 'The care team',
  exosystem: 'Services and access',
  macrosystem: 'The wider care setting',
} as const;
