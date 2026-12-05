/** Shared intake contract. Participant reports remain separate from approved maps. */
export type CareRole = 'patient' | 'caregiver';
export type CareCategory = 'people' | 'routines' | 'tools' | 'information' | 'services' | 'circumstances';
export type EventStatus = 'settled' | 'ongoing' | 'happening' | 'upcoming' | 'unsure';
export type ImpactDirection = 'harder' | 'easier' | 'both' | 'unsure';
export interface CareFactor { id: string; label: string; category: CareCategory; description: string }
export interface CareConnection { id: string; source: string; target: string; description: string }
export interface CareEvent {
  id: string; title: string; description: string; timing: string; status: EventStatus | '';
  decision: string; discussAtInterview: boolean;
  beforeNotes: string; absentBeforeIds: string[];
  impacts: { factorId: string; direction: ImpactDirection; availability: 'same' | 'new' | 'unavailable' | 'unsure'; note: string }[];
  connectionChanges: { connectionId: string; change: 'changed' | 'stopped' | 'unsure'; note: string }[];
}
export interface PersonalIntake {
  version: 1; role: CareRole; language: 'en' | 'zh'; relationship: string;
  consentToStore: boolean; consentToAI: boolean;
  factors: CareFactor[]; connections: CareConnection[];
  events: [CareEvent, CareEvent]; connectionDiscussion: boolean;
}
export interface PersonalMap {
  id: string; name: string; condition: string; background: string;
  entities: { id: string; label: string; category: 'stakeholder' | 'practice' | 'component' | 'information'; layer: 'individual' | 'microsystem' | 'mesosystem' | 'exosystem' | 'macrosystem'; description: string; easyLabel?: string; easyDescription?: string }[];
  flows: { id: string; source: string; target: string; label: string; kind: 'data' | 'guidance' | 'feedback' | 'communication'; content: string; description: string }[];
  baselineConflicts: { id: string; title: string; entityIds: string[]; flowIds: string[]; description: string }[];
  scenarios: { id: string; name: string; description: string; easyName?: string; easyStory?: string; disruptsEntityIds: string[]; breaksFlowIds: string[]; addsConflicts: PersonalMap['baselineConflicts']; addsEntities?: PersonalMap['entities']; addsFlows?: PersonalMap['flows']; suggestedPrompts: string[]; impactNotes?: Record<string, { standard: string; easy: string }> }[];
}
export interface MapSuggestion {
  id: string; kind: 'factor' | 'connection' | 'impact'; explanation: string;
  factor?: CareFactor; connection?: CareConnection;
  eventId?: string; impact?: CareEvent['impacts'][number];
}
export interface ResearchEntry {
  id: string; subjectCode: string; role: CareRole; language: 'en' | 'zh';
  status: 'invited' | 'in-progress' | 'submitted' | 'reviewed' | 'ready';
  createdAt: string; updatedAt: string; revision: number;
  intake: PersonalIntake; submittedAt?: string;
  review?: { notes: string; reviewedAt: string; revision: number };
  suggestions?: MapSuggestion[];
  approved?: { version: string; revision: number; approvedAt: string; maps: [PersonalMap, PersonalMap]; acceptedSuggestionIds: string[] };
  invitationExpiresAt?: string; invitationRevoked?: boolean;
}
export interface PersonalStudyAssignment {
  id: string; entryId: string; subjectCode: string; role: CareRole; language: 'en' | 'zh';
  aiAllowed?: boolean;
  firstCondition: 'text-description' | 'EcoCare'; orderSource: 'researcher' | 'random';
  mapVersion: string; intakeRevision: number;
  maps: [PersonalMap, PersonalMap]; events: [CareEvent, CareEvent];
  createdAt: string; progress?: unknown;
}
export function emptyEvent(id: string): CareEvent {
  return { id, title: '', description: '', timing: '', status: '', decision: '', discussAtInterview: false, beforeNotes: '', absentBeforeIds: [], impacts: [], connectionChanges: [] };
}
export function emptyIntake(role: CareRole, language: 'en' | 'zh' = 'en'): PersonalIntake {
  return { version: 1, role, language, relationship: '', consentToStore: false, consentToAI: false, factors: [], connections: [], events: [emptyEvent('personal-event-1'), emptyEvent('personal-event-2')], connectionDiscussion: false };
}
