import { exportSession, parseSession, type StudySession } from '../../components/Study/studyModel';
import type { ResearchRecord } from './journal';

export const CHUNK_BYTES = 180_000;
export interface SubmissionDraft {
  sessionId: string;
  participantCode: string;
  role: StudySession['role'];
  payload: string;
  payloadHash: string;
  bytes: number;
  recordCount: number;
  preparedAt: string;
  receipt?: { submittedAt: string; path: string };
}

export function validParticipantCode(code: string) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(code.trim());
}

/** Chunk by UTF-8 size, never in the middle of a Unicode character. */
export function splitPayload(payload: string, limit = CHUNK_BYTES) {
  if (limit < 4) throw new Error('Chunk size must allow a Unicode character.');
  const chunks: string[] = [];
  let part = '';
  let size = 0;
  const encoder = new TextEncoder();
  for (const character of payload) {
    const bytes = encoder.encode(character).length;
    if (size + bytes > limit) { chunks.push(part); part = ''; size = 0; }
    part += character; size += bytes;
  }
  if (part) chunks.push(part);
  return chunks;
}

export function researchExport(session: StudySession, journal: { records: ResearchRecord[]; storageWarning: boolean }) {
  return {
    ...exportSession(session),
    research: {
      schemaVersion: 1,
      noticeAcceptedAt: session.researchNoticeAcceptedAt ?? null,
      storageWarning: journal.storageWarning,
      recordingScope: 'Study clicks (control identifiers and viewport coordinates), map changes, decisions, and AI messages/exchanges. No keystroke or screen recording.',
      records: journal.records.filter(record => record.sessionId === session.id),
    },
  };
}

export async function prepareSubmission(session: StudySession, code: string, journal: { records: ResearchRecord[]; storageWarning: boolean }): Promise<SubmissionDraft> {
  if (session.phase !== 'complete' || !parseSession(JSON.stringify(session))) throw new Error('Finish both study tasks before submitting.');
  if (!validParticipantCode(code)) throw new Error('Use the participant code from your researcher: letters, numbers, dots, hyphens, or underscores.');
  const participantCode = code.trim();
  const preparedAt = new Date().toISOString();
  const exported = researchExport(session, journal);
  const payload = JSON.stringify({ ...exported, participantCode, preparedAt });
  const bytes = new TextEncoder().encode(payload);
  if (splitPayload(payload).length > 400) throw new Error('This study is too large to send here. Download a copy and ask the researcher for help.');
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return {
    sessionId: session.id, participantCode, role: session.role, payload,
    payloadHash: [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join(''),
    bytes: bytes.length, recordCount: exported.research.records.length, preparedAt,
  };
}

export function submissionError(error: unknown): string {
  const code = (error as { code?: string })?.code;
  if (code === 'permission-denied') return 'Firebase has not allowed this upload. Your copy is still here. Ask the researcher to check the study access rules, then try again.';
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation' || code === 'auth/configuration-not-found') return 'Study sign-in is not enabled in Firebase. Ask the researcher to enable Anonymous sign-in, then try again.';
  if (code === 'unavailable' || code === 'auth/network-request-failed' || code === 'deadline-exceeded') return 'We could not reach Firebase. Check your connection and try again. Your copy is still here.';
  return error instanceof Error && !code ? error.message : 'The study was not confirmed as sent. Your copy is still here. Try again or download it for the researcher.';
}
