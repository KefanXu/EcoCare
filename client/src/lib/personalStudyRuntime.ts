import type { PersonalStudyAssignment } from '../../../server/src/research/model';

let assignment: PersonalStudyAssignment | null = null;

/** Set only after an authenticated server response, before importing the map/store. */
export function configurePersonalStudy(value: PersonalStudyAssignment) { assignment = value; }
export function personalStudy() { return assignment; }
export function studyAIAllowed() { return !assignment || assignment.aiAllowed === true; }
export function personalMap(trial: number) { return assignment?.maps[trial === 2 ? 1 : 0]; }
export function personalDecisionPrompt(trial: number) {
  const event = assignment?.events[trial === 2 ? 1 : 0];
  return event && (event.status === 'settled' || event.status === 'ongoing')
    ? 'What decision did you make about this event, and why?'
    : 'What would you choose to do about this event, and why?';
}
