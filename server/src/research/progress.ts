import type { PersonalStudyAssignment } from './model.js';
import { array, boolean, boundedJson, choice, integer, object, requireThat, string, unique } from './validation.js';

function date(value: unknown): string {
  const result = string(value, 40, 1); requireThat(Number.isFinite(Date.parse(result))); return result;
}

/** StudySession-shaped data only. Identity, order, and map metadata are server-bound. */
export function validateProgress(value: unknown, assignment: PersonalStudyAssignment): Record<string, unknown> {
  boundedJson(value, 64000);
  const v = object(value, ['version', 'id', 'role', 'baseline', 'event', 'language', 'phase', 'firstCondition', 'readingCondition', 'orderSource', 'intake', 'decisions', 'selectedIdea', 'decision2Edited', 'interactiveDecisionEdited', 'answers', 'page', 'startedAt', 'researchNoticeAcceptedAt', 'transitions', 'personalAssignment']);
  requireThat(v.version === 1 && v.id === assignment.id && v.role === assignment.role && v.language === assignment.language && v.baseline === assignment.events[0].id && v.event === assignment.events[1].id && v.firstCondition === assignment.firstCondition && v.readingCondition === 'text-description' && v.orderSource === assignment.orderSource, 400, 'Study progress does not match this assignment');
  const metadata = object(v.personalAssignment, ['id', 'entryId', 'mapVersion', 'intakeRevision']);
  requireThat(metadata.id === assignment.id && metadata.entryId === assignment.entryId && metadata.mapVersion === assignment.mapVersion && metadata.intakeRevision === assignment.intakeRevision, 400, 'Study metadata does not match this assignment');
  const phases = assignment.firstCondition === 'EcoCare' ? ['intake', 'explore', 'decision2', 'survey1', 'case', 'survey2', 'complete'] : ['intake', 'case', 'survey1', 'explore', 'decision2', 'survey2', 'complete'];
  const phase = choice(v.phase, phases); const stage = phases.indexOf(phase);
  const page = integer(v.page, 3); requireThat(phase !== 'intake' || page === 0);
  const decisions = array(v.decisions, 2, d => string(d, 6000)); requireThat(decisions.length === 2);
  const answers = array(v.answers, 2, answer => {
    const result = object(answer, Array.from({ length: 16 }, (_, i) => String(i + 1)));
    Object.values(result).forEach(answer => requireThat(answer === 'skip' || (Number.isInteger(answer) && Number(answer) >= 1 && Number(answer) <= 5)));
    return result;
  });
  requireThat(answers.length === 2);
  for (const [i, survey] of ['survey1', 'survey2'].entries()) {
    const surveyStage = phases.indexOf(survey);
    if (stage >= surveyStage) requireThat(decisions[i].trim(), 400, 'A decision is required before the questionnaire');
    if (stage > surveyStage) requireThat(Object.keys(answers[i]).length === 16, 400, 'Complete the questionnaire before advancing');
    if (phase === survey) requireThat(Array.from({ length: page * 4 }, (_, n) => String(n + 1)).every(key => key in answers[i]));
  }
  const startedAt = date(v.startedAt);
  if (v.researchNoticeAcceptedAt !== undefined) date(v.researchNoticeAcceptedAt);
  const transitions = array(v.transitions, 200, item => {
    const t = object(item, ['phase', 'at']); return { phase: choice(t.phase, phases), at: date(t.at) };
  });
  requireThat(transitions.length > 0 && transitions[0].phase === 'intake' && transitions.at(-1)!.phase === phase);
  let previous = Date.parse(startedAt);
  transitions.forEach((t, i) => {
    requireThat(Date.parse(t.at) >= previous && (i === 0 || phases.indexOf(t.phase) <= phases.indexOf(transitions[i - 1].phase) + 1)); previous = Date.parse(t.at);
  });
  if (v.selectedIdea !== undefined && v.selectedIdea !== null) {
    const idea = object(v.selectedIdea, ['id', 'title', 'rationale', 'steps']);
    string(idea.id, 128, 1); string(idea.title, 600, 1); string(idea.rationale, 12000);
    if (idea.steps !== undefined) array(idea.steps, 3, step => string(step, 2000, 1));
  }
  if (v.decision2Edited !== undefined) boolean(v.decision2Edited);
  if (v.interactiveDecisionEdited !== undefined) boolean(v.interactiveDecisionEdited);
  if (v.intake !== undefined) {
    const fields = assignment.role === 'patient' ? ['conditionYears', 'patientConditions', 'careSupport'] : ['caregivingYears', 'caregiverConditions', 'caregivingTasks'];
    const intake = object(v.intake, ['ageRange', 'gender', 'aiExperience', ...fields]);
    for (const answer of Object.values(intake)) {
      const a = object(answer, ['choices', 'detail']); const choices = array(a.choices, 8, item => string(item, 160, 1)); requireThat(choices.length > 0); unique(choices);
      if (a.detail !== undefined) string(a.detail, 120);
    }
  }
  return structuredClone(v);
}
