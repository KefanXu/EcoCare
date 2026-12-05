export type Layer =
  | 'individual'
  | 'microsystem'
  | 'mesosystem'
  | 'exosystem'
  | 'macrosystem';

export type EntityCategory = 'component' | 'stakeholder' | 'information' | 'practice';

export type FlowKind = 'data' | 'guidance' | 'feedback' | 'communication';

export interface EcoEntity {
  id: string;
  label: string;
  category: EntityCategory;
  layer: Layer;
  description: string;
  /** Optional plain-language name shown in Easy mode (e.g. "Sugar Sensor"). */
  easyLabel?: string;
  /** Optional one-sentence plain-language description for Easy mode. */
  easyDescription?: string;
}

export interface InfoFlow {
  id: string;
  source: string;
  target: string;
  /** Verb-phrase describing the action of the flow (e.g. "dispenses", "consumes"). */
  label: string;
  kind: FlowKind;
  /** Short noun phrase naming the information that travels along the flow
   * (e.g. "Insulin prescription", "Treatment plan"). Shown in the Inspector and
   * as the hover tooltip on the flow. */
  content: string;
  description: string;
}

export interface Conflict {
  id: string;
  title: string;
  entityIds: string[];
  flowIds: string[];
  description: string;
}

export interface LCE {
  id: string;
  name: string;
  description: string;
  /** Optional short plain-language name for Easy mode. */
  easyName?: string;
  /** Optional one-sentence plain-language story for Easy mode. */
  easyStory?: string;
  disruptsEntityIds: string[];
  breaksFlowIds: string[];
  addsConflicts: Conflict[];
  /** Reported resources that become available after the event, not AI strategies. */
  addsEntities?: EcoEntity[];
  addsFlows?: InfoFlow[];
  suggestedPrompts: string[];
  /** How this LCE impacts each disrupted entity, keyed by entity id. */
  impactNotes?: Record<string, ImpactNote>;
}

export interface ImpactNote {
  /** Standard-mode explanation of the impact. */
  standard: string;
  /** Plain-language Easy-mode explanation. */
  easy: string;
}

export interface Patient {
  id: string;
  name: string;
  condition: string;
  background: string;
  entities: EcoEntity[];
  flows: InfoFlow[];
  baselineConflicts: Conflict[];
  scenarios: LCE[];
}

export type SelectionKind = 'entity' | 'flow';

export interface SelectionRef {
  id: string;
  kind: SelectionKind;
}

export const LAYER_ORDER: Layer[] = [
  'individual',
  'microsystem',
  'mesosystem',
  'exosystem',
  'macrosystem',
];

export const LAYER_LABEL: Record<Layer, string> = {
  individual: 'Individual',
  microsystem: 'Microsystem',
  mesosystem: 'Mesosystem',
  exosystem: 'Exosystem',
  macrosystem: 'Macrosystem',
};

export const CATEGORY_LABEL: Record<EntityCategory, string> = {
  component: 'Component',
  stakeholder: 'Stakeholder',
  information: 'Information',
  practice: 'Practice',
};

export const CATEGORY_COLOR: Record<EntityCategory, string> = {
  component: '#f4a896',
  stakeholder: '#f6d36b',
  information: '#86c5d8',
  practice: '#f1948a',
};

export const FLOW_LABEL: Record<FlowKind, string> = {
  data: 'Data',
  guidance: 'Guidance',
  feedback: 'Feedback',
  communication: 'Communication',
};

/**
 * Everyday words for Easy mode. Standard mode keeps the research terms above;
 * Easy mode uses these everywhere (legend, cards, lists) so the same thing is
 * never called two different names.
 */
export const EASY_CATEGORY_LABEL: Record<EntityCategory, string> = {
  stakeholder: 'Person',
  component: 'Thing or tool',
  practice: 'Daily routine',
  information: 'Information',
};

/** What a line carries, as a short noun phrase: "It carries facts and numbers." */
export const EASY_FLOW_LABEL: Record<FlowKind, string> = {
  data: 'facts and numbers',
  guidance: 'advice',
  feedback: 'updates',
  communication: 'messages',
};

export const FLOW_COLOR: Record<FlowKind, string> = {
  data: '#d4a574',
  guidance: '#a48ac9',
  feedback: '#7ab388',
  communication: '#9ca3af',
};

export const LAYER_RING_FILL: Record<Layer, string> = {
  individual: '#ffffff',
  microsystem: '#fdf2e9',
  mesosystem: '#e8f5e9',
  exosystem: '#dceefb',
  macrosystem: '#cfe6f5',
};
