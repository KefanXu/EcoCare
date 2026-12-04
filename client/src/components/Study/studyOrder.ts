export type ReadingCondition = 'static-image' | 'text-description';
export type Condition = ReadingCondition | 'EcoCare';
export type OrderSource = 'researcher' | 'random';
// Keep serialized phase names readable in existing drafts. decision2 is the EcoCare review.
export type TaskPhase = 'case' | 'survey1' | 'explore' | 'decision2' | 'survey2';
export type Phase = 'intake' | TaskPhase | 'complete';
export interface StudyStep { phase: TaskPhase; label: string; trial: 0 | 1 }

export function interactiveTrial(first: Condition = 'static-image'): 0 | 1 {
  return first === 'EcoCare' ? 0 : 1;
}

export function conditionAt(first: Condition = 'static-image', position: number, reading: ReadingCondition = first === 'text-description' ? 'text-description' : 'static-image'): Condition {
  return position === interactiveTrial(first) ? 'EcoCare' : reading;
}

function makeSteps(first: Condition): StudyStep[] {
  const steps: StudyStep[] = [];
  for (const trial of [0, 1] as const) {
    if (conditionAt(first, trial) !== 'EcoCare') steps.push({ phase: 'case', label: 'Read & decide', trial });
    else steps.push({ phase: 'explore', label: 'Explore EcoCare', trial }, { phase: 'decision2', label: 'Review decision', trial });
    steps.push({ phase: trial === 0 ? 'survey1' : 'survey2', label: trial === 0 ? 'First questions' : 'Final questions', trial });
  }
  return steps;
}

const stepsByOrder = { 'static-image': makeSteps('static-image'), 'text-description': makeSteps('text-description'), EcoCare: makeSteps('EcoCare') };
export function studySteps(first: Condition = 'static-image'): readonly StudyStep[] { return stepsByOrder[first]; }

export function drawFirstCondition(): Condition {
  return crypto.getRandomValues(new Uint8Array(1))[0] < 128 ? 'text-description' : 'EcoCare';
}
