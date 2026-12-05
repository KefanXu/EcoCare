import type { CareCategory, CareConnection, CareEvent, CareFactor, PersonalIntake, ResearchEntry } from '../../../../server/src/research/model';

export type Language = PersonalIntake['language'];
export const careCategories: { id: CareCategory; en: string; zh: string; tags: [string, string, string][] }[] = [
  { id: 'people', en: 'People who help', zh: '提供帮助的人', tags: [
    ['partner', 'Partner', '伴侣'], ['family', 'Family member', '家人'], ['friend', 'Friend', '朋友'], ['doctor', 'Doctor', '医生'], ['nurse', 'Diabetes nurse', '糖尿病护士'], ['pharmacist', 'Pharmacist', '药剂师'], ['dietitian', 'Dietitian', '营养师'],
  ] },
  { id: 'routines', en: 'Daily care', zh: '日常照护', tags: [
    ['medicine', 'Taking medicine', '服药'], ['glucose-check', 'Checking glucose', '测量血糖'], ['meals', 'Meals', '饮食'], ['activity', 'Physical activity', '身体活动'], ['appointments', 'Appointments', '就诊'], ['foot-care', 'Foot care', '足部护理'],
  ] },
  { id: 'tools', en: 'Tools and supplies', zh: '工具和用品', tags: [
    ['medicines', 'Medicines', '药物'], ['insulin', 'Insulin', '胰岛素'], ['meter', 'Glucose meter', '血糖仪'], ['sensor', 'Glucose sensor', '血糖传感器'], ['pump', 'Insulin pump', '胰岛素泵'], ['supplies', 'Care supplies', '照护用品'], ['phone', 'Phone', '手机'],
  ] },
  { id: 'information', en: 'Information', zh: '信息', tags: [
    ['plan', 'Care plan', '照护计划'], ['readings', 'Glucose readings', '血糖读数'], ['prescriptions', 'Prescriptions', '处方'], ['notes', 'Appointment notes', '就诊记录'], ['reminders', 'Reminders', '提醒'],
  ] },
  { id: 'services', en: 'Services and access', zh: '服务和获取途径', tags: [
    ['clinic', 'Clinic', '诊所'], ['pharmacy', 'Pharmacy', '药房'], ['coverage', 'Insurance or coverage', '保险或医疗保障'], ['transport', 'Transport', '交通'], ['costs', 'Costs', '费用'],
  ] },
  { id: 'circumstances', en: 'Everyday life', zh: '日常生活', tags: [
    ['work', 'Work or study', '工作或学习'], ['housing', 'Housing', '住房'], ['food', 'Food access', '食物获取'], ['language', 'Language', '语言'], ['culture', 'Cultural or religious practices', '文化或宗教习惯'],
  ] },
];

const normalized = (text: string) => text.trim().normalize('NFKC').toLocaleLowerCase();
export function addFactor(intake: PersonalIntake, factor: CareFactor): PersonalIntake {
  if (!factor.label.trim() || factor.label.length > 120 || factor.description.length > 600 || intake.factors.length >= 48 || intake.factors.some(f => f.id === factor.id || normalized(f.label) === normalized(factor.label))) return intake;
  return { ...intake, factors: [...intake.factors, { ...factor, label: factor.label.trim() }] };
}
export function renameFactor(intake: PersonalIntake, id: string, label: string): PersonalIntake {
  if (!label.trim() || label.length > 120 || intake.factors.some(f => f.id !== id && normalized(f.label) === normalized(label))) return intake;
  return { ...intake, factors: intake.factors.map(f => f.id === id ? { ...f, label: label.trim() } : f) };
}
export function removeConnection(intake: PersonalIntake, id: string): PersonalIntake {
  return { ...intake, connections: intake.connections.filter(c => c.id !== id), events: intake.events.map(event => ({ ...event, connectionChanges: event.connectionChanges.filter(c => c.connectionId !== id) })) as PersonalIntake['events'] };
}
export function removeFactor(intake: PersonalIntake, id: string): PersonalIntake {
  const connections = intake.connections.filter(c => c.source !== id && c.target !== id);
  const ids = new Set(connections.map(c => c.id));
  return { ...intake, factors: intake.factors.filter(f => f.id !== id), connections,
    events: intake.events.map(event => ({ ...event, absentBeforeIds: event.absentBeforeIds.filter(f => f !== id), impacts: event.impacts.filter(i => i.factorId !== id), connectionChanges: event.connectionChanges.filter(c => ids.has(c.connectionId)) })) as PersonalIntake['events'] };
}
export function addConnection(intake: PersonalIntake, connection: CareConnection): PersonalIntake {
  const ids = new Set(intake.factors.map(f => f.id));
  if (!ids.has(connection.source) || !ids.has(connection.target) || connection.source === connection.target || !connection.description.trim() || connection.description.length > 600 || intake.connections.length >= 80) return intake;
  if (intake.connections.some(c => c.id === connection.id || (c.source === connection.source && c.target === connection.target && normalized(c.description) === normalized(connection.description)))) return intake;
  return { ...intake, connections: [...intake.connections, connection] };
}

export function setBeforeAbsence(intake: PersonalIntake, index: 0 | 1, factorId: string, absent: boolean): PersonalIntake {
  const event = intake.events[index];
  const absentBeforeIds = absent ? [...new Set([...event.absentBeforeIds, factorId])] : event.absentBeforeIds.filter(id => id !== factorId);
  const next: CareEvent = { ...event, absentBeforeIds,
    impacts: event.impacts.map(impact => impact.factorId === factorId && ((absent && impact.availability === 'unavailable') || (!absent && impact.availability === 'new')) ? { ...impact, availability: 'unsure' } : impact),
    connectionChanges: event.connectionChanges.map(change => {
      const connection = intake.connections.find(c => c.id === change.connectionId);
      return change.change === 'stopped' && connection && (absentBeforeIds.includes(connection.source) || absentBeforeIds.includes(connection.target)) ? { ...change, change: 'unsure' } : change;
    }),
  };
  return { ...intake, events: intake.events.map((e, i) => i === index ? next : e) as PersonalIntake['events'] };
}
export function setImpactAvailability(intake: PersonalIntake, index: 0 | 1, factorId: string, availability: CareEvent['impacts'][number]['availability']): PersonalIntake {
  const next = availability === 'new' || availability === 'unavailable' ? setBeforeAbsence(intake, index, factorId, availability === 'new') : intake;
  return { ...next, events: next.events.map((event, i) => i === index ? { ...event, impacts: event.impacts.map(impact => impact.factorId === factorId ? { ...impact, availability } : impact) } : event) as PersonalIntake['events'] };
}
export function validDraft(intake: PersonalIntake): boolean {
  if (intake.relationship.length > 120 || intake.factors.length > 48 || intake.connections.length > 80) return false;
  if (intake.factors.some(f => !f.label.trim() || f.label.length > 120 || f.description.length > 600)) return false;
  if (intake.connections.some(c => !c.description.trim() || c.description.length > 600)) return false;
  return intake.events.every(e => e.title.length <= 160 && e.description.length <= 1000 && e.timing.length <= 120 && e.decision.length <= 1000 && e.beforeNotes.length <= 1000
    && e.impacts.every(i => i.note.length <= 600 && (i.availability !== 'new' || e.absentBeforeIds.includes(i.factorId)) && (i.availability !== 'unavailable' || !e.absentBeforeIds.includes(i.factorId)))
    && e.connectionChanges.every(change => { const c = intake.connections.find(c => c.id === change.connectionId); return change.note.length <= 600 && (change.change !== 'stopped' || Boolean(c && !e.absentBeforeIds.includes(c.source) && !e.absentBeforeIds.includes(c.target))); }));
}
export function submissionProblems(intake: PersonalIntake): { step: number; field: 'permission' | 'relationship' | 'factors' | 'event' | 'connection' }[] {
  const problems: ReturnType<typeof submissionProblems> = [];
  if (!intake.consentToStore) problems.push({ step: 0, field: 'permission' });
  if (intake.role === 'caregiver' && !intake.relationship.trim()) problems.push({ step: 0, field: 'relationship' });
  if (!intake.factors.length) problems.push({ step: 1, field: 'factors' });
  if (intake.connections.some(c => !c.description.trim())) problems.push({ step: 2, field: 'connection' });
  intake.events.forEach((event, index) => { if (!event.discussAtInterview && (!event.title.trim() || !event.description.trim() || !event.timing.trim() || !event.status)) problems.push({ step: 3 + index, field: 'event' }); });
  return problems;
}
export function isIntakeLocked(entry: ResearchEntry): boolean {
  return Boolean(entry.submittedAt) || ['submitted', 'reviewed', 'ready'].includes(entry.status);
}
export function isRevisionConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { status?: number; statusCode?: number; code?: string; message?: string };
  return candidate.status === 409 || candidate.statusCode === 409 || /conflict|revision|409/i.test(`${candidate.code ?? ''} ${candidate.message ?? ''}`);
}

export type IntakeRequest = <T>(action: string, payload?: Record<string, unknown>) => Promise<T>;
export interface DraftSnapshot {
  entry: ResearchEntry; draft: PersonalIntake; dirty: boolean; saving: boolean;
  submitting: boolean; error: 'network' | 'conflict' | 'validation' | null; locked: boolean;
}

/** One writer owns the revision. Acknowledging an older draft never replaces newer edits. */
export class IntakeDraftQueue {
  private entry: ResearchEntry;
  private draft: PersonalIntake;
  private saved: PersonalIntake;
  private error: DraftSnapshot['error'] = null;
  private submitting = false;
  private locked: boolean;
  private saving = false;
  private flight: Promise<boolean> | null = null;
  private listeners = new Set<(state: DraftSnapshot) => void>();

  constructor(entry: ResearchEntry, private request: IntakeRequest) {
    this.entry = entry; this.draft = entry.intake; this.saved = entry.intake; this.locked = isIntakeLocked(entry);
  }
  snapshot(): DraftSnapshot {
    return { entry: this.entry, draft: this.draft, dirty: this.draft !== this.saved, saving: this.saving, submitting: this.submitting, error: this.error, locked: this.locked };
  }
  subscribe(listener: (state: DraftSnapshot) => void): () => void {
    this.listeners.add(listener); listener(this.snapshot());
    return () => { this.listeners.delete(listener); };
  }
  private emit() { this.listeners.forEach(listener => listener(this.snapshot())); }
  update(next: PersonalIntake) {
    if (this.locked || this.submitting || next === this.draft) return;
    this.draft = next;
    if (this.error === 'validation' && validDraft(next)) this.error = null;
    this.emit();
  }
  async flush(): Promise<boolean> {
    if (this.flight) return this.flight;
    if (this.error || this.locked || !this.draft.consentToStore) return false;
    const flight = this.drain();
    this.flight = flight;
    try { return await flight; } finally { if (this.flight === flight) this.flight = null; }
  }
  private async drain(): Promise<boolean> {
    while (this.draft !== this.saved && this.draft.consentToStore && !this.locked) {
      if (!validDraft(this.draft)) { this.error = 'validation'; this.emit(); return false; }
      const sent = this.draft;
      this.saving = true; this.emit();
      try {
        const { entry } = await this.request<{ entry: ResearchEntry }>('saveIntake', { id: this.entry.id, revision: this.entry.revision, intake: sent });
        this.entry = entry; this.saved = sent; this.locked = isIntakeLocked(entry);
        if (this.draft === sent || this.locked) this.draft = this.saved = entry.intake;
      } catch (error) {
        this.error = isRevisionConflict(error) ? 'conflict' : 'network';
        return false;
      } finally { this.saving = false; this.emit(); }
    }
    return this.draft === this.saved && this.draft.consentToStore;
  }
  async retry(): Promise<boolean> {
    if (this.error === 'conflict') return false;
    this.error = null; this.emit();
    return this.flush();
  }
  async submit(): Promise<boolean> {
    if (this.submitting || this.locked || this.error || !this.draft.consentToStore) return false;
    this.submitting = true; this.emit();
    try {
      if (!await this.flush() || this.locked) return false;
      const { entry } = await this.request<{ entry: ResearchEntry }>('submitIntake', { id: this.entry.id, revision: this.entry.revision, intake: this.draft });
      // Only a server-confirmed submitted state can show the receipt.
      if (!isIntakeLocked(entry)) throw new Error('Submission not acknowledged');
      this.entry = entry; this.draft = this.saved = entry.intake; this.locked = true;
      return true;
    } catch (error) {
      this.error = isRevisionConflict(error) ? 'conflict' : 'network';
      return false;
    } finally { this.submitting = false; this.emit(); }
  }
}
