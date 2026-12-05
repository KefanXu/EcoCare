import type { CareConnection, CareEvent, CareFactor, MapSuggestion, PersonalIntake } from './model.js';

export class ResearchError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
export function requireThat(condition: unknown, status = 400, message = 'Invalid request'): asserts condition {
  if (!condition) throw new ResearchError(status, message);
}
export function object(value: unknown, keys?: readonly string[]): Record<string, unknown> {
  requireThat(value !== null && typeof value === 'object' && !Array.isArray(value));
  const result = value as Record<string, unknown>;
  requireThat(Object.getPrototypeOf(result) === Object.prototype || Object.getPrototypeOf(result) === null);
  requireThat(Object.keys(result).every(key => !['__proto__', 'constructor', 'prototype'].includes(key) && (!keys || keys.includes(key))));
  return result;
}
export function string(value: unknown, max = 1000, min = 0): string {
  requireThat(typeof value === 'string' && value.length <= max && value.trim().length >= min && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value));
  return value;
}
export function id(value: unknown): string {
  const result = string(value, 64, 1);
  requireThat(/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(result) && !['__proto__', 'constructor', 'prototype'].includes(result));
  return result;
}
export function choice<T extends string>(value: unknown, options: readonly T[]): T {
  requireThat(typeof value === 'string' && options.includes(value as T)); return value as T;
}
export function boolean(value: unknown): boolean { requireThat(typeof value === 'boolean'); return value; }
export function integer(value: unknown, max = 1000000): number {
  requireThat(Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= max); return Number(value);
}
export function array<T>(value: unknown, max: number, parse: (v: unknown) => T): T[] {
  requireThat(Array.isArray(value) && value.length <= max); return value.map(parse);
}
export function unique(values: string[]): void { requireThat(new Set(values).size === values.length, 400, 'Duplicate references'); }
export function boundedJson(value: unknown, bytes = 192000): void {
  let nodes = 0;
  function visit(item: unknown, depth: number): void {
    requireThat(++nodes <= 16000 && depth <= 16, 413, 'Request is too large');
    if (Array.isArray(item)) { requireThat(item.length <= 1000); item.forEach(v => visit(v, depth + 1)); }
    else if (item !== null && typeof item === 'object') Object.values(object(item)).forEach(v => visit(v, depth + 1));
    else requireThat(item === null || typeof item === 'string' || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item)));
  }
  visit(value, 0);
  requireThat(Buffer.byteLength(JSON.stringify(value), 'utf8') <= bytes, 413, 'Request is too large');
}
export function factor(value: unknown): CareFactor {
  const v = object(value, ['id', 'label', 'category', 'description']);
  requireThat(v.id !== 'patient', 400, 'The central person identifier is reserved');
  return { id: id(v.id), label: string(v.label, 120, 1), category: choice(v.category, ['people', 'routines', 'tools', 'information', 'services', 'circumstances']), description: string(v.description, 600) };
}
export function connection(value: unknown): CareConnection {
  const v = object(value, ['id', 'source', 'target', 'description']);
  const result = { id: id(v.id), source: id(v.source), target: id(v.target), description: string(v.description, 600, 1) };
  requireThat(result.source !== result.target); return result;
}
export function impact(value: unknown): CareEvent['impacts'][number] {
  const v = object(value, ['factorId', 'direction', 'availability', 'note']);
  return { factorId: id(v.factorId), direction: choice(v.direction, ['harder', 'easier', 'both', 'unsure']), availability: choice(v.availability, ['same', 'new', 'unavailable', 'unsure']), note: string(v.note, 600) };
}
function event(value: unknown): CareEvent {
  const v = object(value, ['id', 'title', 'description', 'timing', 'status', 'decision', 'discussAtInterview', 'beforeNotes', 'absentBeforeIds', 'impacts', 'connectionChanges']);
  return {
    id: id(v.id), title: string(v.title, 160), description: string(v.description), timing: string(v.timing, 120),
    status: choice(v.status, ['', 'settled', 'ongoing', 'happening', 'upcoming', 'unsure']), decision: string(v.decision),
    discussAtInterview: boolean(v.discussAtInterview), beforeNotes: string(v.beforeNotes),
    absentBeforeIds: array(v.absentBeforeIds, 48, id), impacts: array(v.impacts, 48, impact),
    connectionChanges: array(v.connectionChanges, 80, item => {
      const c = object(item, ['connectionId', 'change', 'note']);
      return { connectionId: id(c.connectionId), change: choice(c.change, ['changed', 'stopped', 'unsure']), note: string(c.note, 600) };
    }),
  };
}
export function validateIntake(value: unknown, submitted = false): PersonalIntake {
  boundedJson(value, 120000);
  const v = object(value, ['version', 'role', 'language', 'relationship', 'consentToStore', 'consentToAI', 'factors', 'connections', 'events', 'connectionDiscussion']);
  requireThat(v.version === 1);
  const events = array(v.events, 2, event); requireThat(events.length === 2);
  const result: PersonalIntake = {
    version: 1, role: choice(v.role, ['patient', 'caregiver']), language: choice(v.language, ['en', 'zh']), relationship: string(v.relationship, 120),
    consentToStore: boolean(v.consentToStore), consentToAI: boolean(v.consentToAI),
    factors: array(v.factors, 48, factor), connections: array(v.connections, 80, connection),
    events: events as [CareEvent, CareEvent], connectionDiscussion: boolean(v.connectionDiscussion),
  };
  requireThat(result.consentToStore, 403, 'Permission to store this intake is required');
  unique(result.factors.map(f => f.id)); unique(result.connections.map(c => c.id)); unique(events.map(e => e.id));
  const factors = new Set(result.factors.map(f => f.id));
  const connections = new Set(result.connections.map(c => c.id));
  result.connections.forEach(c => requireThat(factors.has(c.source) && factors.has(c.target), 400, 'Unknown connection endpoint'));
  for (const e of events) {
    unique(e.absentBeforeIds); unique(e.impacts.map(i => i.factorId)); unique(e.connectionChanges.map(c => c.connectionId));
    requireThat(e.absentBeforeIds.every(i => factors.has(i)) && e.impacts.every(i => factors.has(i.factorId)) && e.connectionChanges.every(c => connections.has(c.connectionId)), 400, 'Unknown event reference');
    requireThat(e.impacts.every(i => i.availability !== 'new' || e.absentBeforeIds.includes(i.factorId)), 400, 'New resources must be absent from this event baseline');
    requireThat(e.impacts.every(i => i.availability !== 'unavailable' || !e.absentBeforeIds.includes(i.factorId)), 400, 'Unavailable resources must exist in this event baseline');
    requireThat(e.connectionChanges.every(change => {
      const c = result.connections.find(c => c.id === change.connectionId)!;
      return change.change !== 'stopped' || (!e.absentBeforeIds.includes(c.source) && !e.absentBeforeIds.includes(c.target));
    }), 400, 'Stopped connections must exist in this event baseline');
    if (submitted && !e.discussAtInterview) requireThat(e.title.trim() && e.description.trim() && e.timing.trim() && e.status, 400, 'Describe the event or mark it for interview discussion');
  }
  if (submitted) requireThat(result.factors.length > 0 && (result.role !== 'caregiver' || result.relationship.trim()), 400, 'Complete the care information');
  return result;
}
export function requireStudyReady(intake: PersonalIntake): void {
  requireThat(intake.events.every(e => !e.discussAtInterview && e.title.trim() && e.description.trim() && e.timing.trim() && e.status && (!['settled', 'ongoing'].includes(e.status) || e.decision.trim())), 409, 'Clarify both events and record the decision for past events before approval');
  requireThat(intake.events[0].title.trim().toLowerCase() !== intake.events[1].title.trim().toLowerCase(), 409, 'Two distinct events are required');
  requireThat(intake.events.every(e => intake.factors.some(f => !e.absentBeforeIds.includes(f.id))), 409, 'Each event needs a nonempty baseline');
}

export function validateSuggestions(value: unknown, intake: PersonalIntake): MapSuggestion[] {
  boundedJson(value, 40000);
  const suggestions = array<MapSuggestion>(value, 20, item => {
    const v = object(item, ['id', 'kind', 'explanation', 'factor', 'connection', 'eventId', 'impact']);
    const base = { id: id(v.id), kind: choice(v.kind, ['factor', 'connection', 'impact']), explanation: string(v.explanation, 1000, 1) };
    if (base.kind === 'factor') { requireThat(v.connection === undefined && v.eventId === undefined && v.impact === undefined); return { ...base, factor: factor(v.factor) }; }
    if (base.kind === 'connection') { requireThat(v.factor === undefined && v.eventId === undefined && v.impact === undefined); return { ...base, connection: connection(v.connection) }; }
    requireThat(v.factor === undefined && v.connection === undefined);
    return { ...base, eventId: id(v.eventId), impact: impact(v.impact) };
  });
  unique(suggestions.map(s => s.id));
  const factorIds = [...intake.factors.map(f => f.id), ...suggestions.flatMap(s => s.factor ? [s.factor.id] : [])]; unique(factorIds);
  unique([...intake.connections.map(c => c.id), ...suggestions.flatMap(s => s.connection ? [s.connection.id] : [])]);
  const impactKeys = intake.events.flatMap(e => e.impacts.map(i => `${e.id}:${i.factorId}`));
  for (const s of suggestions) {
    if (s.connection) requireThat(factorIds.includes(s.connection.source) && factorIds.includes(s.connection.target), 400, 'Unknown suggestion endpoint');
    if (s.impact) {
      const e = intake.events.find(e => e.id === s.eventId);
      requireThat(e && factorIds.includes(s.impact.factorId), 400, 'Unknown suggestion reference');
      impactKeys.push(`${e.id}:${s.impact.factorId}`);
    }
  }
  unique(impactKeys);
  return suggestions;
}
