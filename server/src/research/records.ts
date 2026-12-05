import type { PersonalStudyAssignment, ResearchEntry } from './model.js';
import type { Preparation } from './ai.js';

export interface EntryRecord {
  entry: ResearchEntry;
  intakeEpoch: number;
  studyEpoch: number;
  invitationHash: string;
  studyCount: number;
  generation: number;
  preparing?: { id: string; at: number };
  preparation?: Preparation & { revision: number; reviewedAt: string; preparedAt: string };
}
export interface AssignmentRecord {
  entryId: string;
  assignment: PersonalStudyAssignment;
  eventOrder: [0, 1] | [1, 0];
  epoch: number;
  expiresAt: number;
  progressUpdatedAt?: string;
}
