import { randomUUID } from 'node:crypto';
import { emptyIntake, type PersonalStudyAssignment, type ResearchEntry } from './model.js';
import type { AssignmentRecord, EntryRecord } from './records.js';
import type { Reader, ResearchStore, Transaction } from './store.js';
import { DAY, HOUR, clearCookie, hash, opaque, readSession, reserveLogin, sessionCookie, verifyPasscode, type Grant, type Scope, type SecurityConfig, type Session } from './security.js';
import { array, choice, id, integer, object, requireStudyReady, requireThat, string, validateIntake } from './validation.js';
import { buildPersonalMaps } from './maps.js';
import { validatePreparation, type PrepareMap } from './ai.js';
import { validateProgress } from './progress.js';

export const ACTION_KEYS: Record<string, readonly string[]> = {
  session: [], login: ['passcode'], logout: [], list: [], create: ['subjectCode', 'role', 'language'], get: ['id'],
  invite: ['id'], revoke: ['id'], openIntake: ['token'], saveIntake: ['id', 'revision', 'intake'], submitIntake: ['id', 'revision', 'intake'],
  review: ['id', 'notes'], reopen: ['id', 'notes'], prepare: ['id'], approve: ['id', 'acceptedSuggestionIds'],
  launch: ['id', 'firstCondition', 'eventOrder', 'orderSource'], openStudy: ['token'], loadStudy: ['id'], saveStudy: ['id', 'progress'],
};

export class ResearchService {
  readonly cookies: string[] = [];
  constructor(private readonly store: ResearchStore, private readonly config: SecurityConfig, private readonly prepareMap: PrepareMap, private readonly now: () => number, private readonly cookie?: string) {}
  private iso() { return new Date(this.now()).toISOString(); }
  private async researcher(reader: Reader) {
    const session = await readSession(reader, this.cookie, 'researcher', this.config, this.now());
    requireThat(session, 401, 'Researcher sign-in required'); return session;
  }
  private async record(reader: Reader, entryId: string) {
    const record = await reader.get<EntryRecord>('entries', entryId); requireThat(record, 404, 'Entry not found'); return record;
  }
  private async participant(reader: Reader, scope: 'intake' | 'study', resourceId?: string) {
    const auth = await readSession(reader, this.cookie, scope, this.config, this.now());
    requireThat(auth?.session.entryId && auth.session.resourceId, 403, 'Participant link or session is invalid or expired');
    requireThat(!resourceId || auth.session.resourceId === resourceId, 403, 'This session cannot access that record');
    const record = await this.record(reader, auth.session.entryId);
    requireThat(auth.session.epoch === (scope === 'intake' ? record.intakeEpoch : record.studyEpoch), 403, 'Participant access has been revoked');
    if (scope === 'intake') requireThat(!record.entry.invitationRevoked && Date.parse(record.entry.invitationExpiresAt ?? '') > this.now(), 403, 'Invitation is invalid or expired');
    return { record, session: auth.session, key: auth.key };
  }
  private participantEntry(entry: ResearchEntry): ResearchEntry {
    const { review, suggestions, approved, ...safe } = entry;
    return safe;
  }
  private audit(tx: Transaction, record: EntryRecord, action: string, actor: string, detail: Record<string, unknown> = {}) {
    tx.set('audit', randomUUID(), { entryId: record.entry.id, revision: record.entry.revision, at: this.iso(), action, actor, ...detail });
  }
  private save(tx: Transaction, record: EntryRecord) {
    record.entry.updatedAt = this.iso(); tx.set('entries', record.entry.id, record);
  }
  private clearCurrent(record: EntryRecord) {
    delete record.entry.review; delete record.entry.suggestions; delete record.entry.approved;
    delete record.preparation; delete record.preparing; record.generation += 1;
  }
  private issueSession(tx: Transaction, scope: Scope, token: string, expiresAt: number, details: Partial<Session> = {}) {
    tx.set<Session>('sessions', hash(token), { ...details, scope, expiresAt, revoked: false });
  }
  private setCookie(scope: Scope, token: string, expiresAt: number) { this.cookies.push(sessionCookie(scope, token, expiresAt, this.now(), this.config)); }
  private url(scope: 'intake' | 'study', token: string) { return `${this.config.origin}/?${scope === 'intake' ? 'intake' : 'personalStudy'}=1#token=${token}`; }

  async execute(action: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (action === 'session') {
      await this.store.get('throttles', 'researcher-login');
      return { authenticated: Boolean(await readSession(this.store, this.cookie, 'researcher', this.config, this.now())), configured: true };
    }
    if (action === 'login') {
      const passcode = string(body.passcode, 256, 1);
      requireThat(await reserveLogin(this.store, this.now()), 429, 'Too many sign-in attempts. Try again in 15 minutes.');
      requireThat(await verifyPasscode(passcode, this.config.passwordHash), 401, 'Invalid credentials');
      const token = opaque(); const expiresAt = this.now() + 8 * HOUR;
      await this.store.transaction(async tx => {
        const previous = await readSession(tx, this.cookie, 'researcher', this.config, this.now());
        if (previous) tx.set('sessions', previous.key, { ...previous.session, revoked: true });
        this.issueSession(tx, 'researcher', token, expiresAt, { credentialVersion: hash(this.config.passwordHash) });
      });
      this.setCookie('researcher', token, expiresAt); return { authenticated: true, configured: true };
    }
    if (action === 'logout') {
      await this.store.transaction(async tx => {
        const sessions = [];
        for (const scope of ['researcher', 'intake', 'study'] as const) sessions.push(await readSession(tx, this.cookie, scope, this.config, this.now()));
        for (const session of sessions) if (session) tx.set('sessions', session.key, { ...session.session, revoked: true });
      });
      for (const scope of ['researcher', 'intake', 'study'] as const) this.cookies.push(clearCookie(scope, this.config));
      return { authenticated: false };
    }
    if (action === 'openIntake' || action === 'openStudy') return this.open(action === 'openIntake' ? 'intake' : 'study', body.token);
    if (action === 'saveIntake' || action === 'submitIntake') return this.writeIntake(body, action === 'submitIntake');
    if (action === 'loadStudy' || action === 'saveStudy') return this.study(body, action === 'saveStudy');
    // Every remaining operation is researcher-only, including prepare, get, and launch.
    await this.researcher(this.store);
    if (action === 'list') {
      const records = await this.store.list<EntryRecord>('entries', 501);
      requireThat(records.length <= 500, 409, 'Entry listing exceeds the supported cohort size');
      return { entries: records.map(r => r.entry).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
    }
    if (action === 'create') return this.create(body);
    const entryId = id(body.id);
    if (action === 'get') {
      const record = await this.record(this.store, entryId);
      const studies = await this.store.list<AssignmentRecord>('assignments', 50, { field: 'entryId', value: entryId });
      return { entry: record.entry, studies: studies.map(s => s.assignment).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
    }
    if (action === 'prepare') return this.prepare(entryId);
    if (action === 'launch') return this.launch(entryId, body);
    const token = opaque();
    const result = await this.store.transaction(async tx => {
      const actor = await this.researcher(tx); const record = await this.record(tx, entryId); const entry = record.entry;
      if (action === 'invite') {
        record.intakeEpoch += 1; record.invitationHash = hash(token);
        entry.invitationExpiresAt = new Date(this.now() + 7 * DAY).toISOString(); entry.invitationRevoked = false;
        tx.set<Grant>('grants', record.invitationHash, { scope: 'intake', entryId, resourceId: entryId, epoch: record.intakeEpoch, expiresAt: Date.parse(entry.invitationExpiresAt) });
      } else if (action === 'revoke') {
        record.intakeEpoch += 1; record.studyEpoch += 1; entry.invitationRevoked = true;
      } else if (action === 'reopen') {
        const notes = string(body.notes, 4000);
        requireThat(entry.submittedAt, 409, 'Only submitted intake can be reopened');
        this.clearCurrent(record); delete entry.submittedAt; entry.status = 'in-progress';
        this.audit(tx, record, 'reopen', actor.key, { notes });
      } else if (action === 'review') {
        const notes = string(body.notes, 4000);
        requireThat(entry.submittedAt && ['submitted', 'reviewed', 'ready'].includes(entry.status), 409, 'Submit the current intake before review');
        this.clearCurrent(record);
        entry.review = { notes, reviewedAt: this.iso(), revision: entry.revision }; entry.status = 'reviewed';
      } else if (action === 'approve') {
        this.reviewed(record); requireStudyReady(entry.intake);
        requireThat(!record.preparing, 409, 'Wait for map preparation to finish');
        requireThat(!entry.approved, 409, 'This revision already has a frozen approval');
        const acceptedIds = array(body.acceptedSuggestionIds, 20, id);
        requireThat(entry.intake.consentToAI || acceptedIds.length === 0, 403, 'AI permission is required for AI suggestions');
        const maps = buildPersonalMaps(entry.intake, entry.revision, entry.suggestions ?? [], acceptedIds);
        entry.approved = { version: randomUUID(), revision: entry.revision, approvedAt: this.iso(), maps, acceptedSuggestionIds: acceptedIds }; entry.status = 'ready';
        tx.set('approvals', entry.approved.version, { entryId, ...entry.approved, review: entry.review, proposal: record.preparation ?? null, reportedIntake: entry.intake, rejectedSuggestionIds: (entry.suggestions ?? []).filter(s => !acceptedIds.includes(s.id)).map(s => s.id), actor: actor.key });
      } else requireThat(false, 400, 'Unknown action');
      this.audit(tx, record, action, actor.key, action === 'review' ? { review: entry.review } : {}); this.save(tx, record);
      return { entry, ...(action === 'invite' ? { url: this.url('intake', token) } : {}) };
    });
    return result;
  }

  private async create(body: Record<string, unknown>) {
    const subjectCode = string(body.subjectCode, 64, 1).trim(); requireThat(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(subjectCode));
    const role = choice(body.role, ['patient', 'caregiver']); const language = choice(body.language, ['en', 'zh']);
    const token = opaque(); const entryId = randomUUID(); const at = this.iso(); const expiresAt = this.now() + 7 * DAY;
    const entry: ResearchEntry = { id: entryId, subjectCode, role, language, status: 'invited', createdAt: at, updatedAt: at, revision: 0, intake: emptyIntake(role, language), invitationExpiresAt: new Date(expiresAt).toISOString(), invitationRevoked: false };
    await this.store.transaction(async tx => {
      const actor = await this.researcher(tx); const subjectKey = hash(subjectCode.toLowerCase());
      requireThat(!await tx.get('subjects', subjectKey), 409, 'Subject code already exists');
      const record: EntryRecord = { entry, intakeEpoch: 0, studyEpoch: 0, invitationHash: hash(token), studyCount: 0, generation: 0 };
      tx.set('subjects', subjectKey, { entryId }); tx.set('entries', entryId, record);
      tx.set<Grant>('grants', hash(token), { scope: 'intake', resourceId: entryId, entryId, epoch: 0, expiresAt });
      this.audit(tx, record, 'create', actor.key);
    });
    return { entry, url: this.url('intake', token) };
  }

  private async open(scope: 'intake' | 'study', provided: unknown) {
    const newToken = opaque();
    const result = await this.store.transaction(async tx => {
      if (provided === undefined) {
        const { record, session } = await this.participant(tx, scope);
        if (scope === 'intake') return { body: { entry: this.participantEntry(record.entry) } };
        const study = await tx.get<AssignmentRecord>('assignments', session.resourceId!);
        requireThat(study && study.expiresAt > this.now() && study.epoch === record.studyEpoch, 403, 'Study session is invalid or expired');
        return { body: { assignment: study.assignment } };
      }
      const token = string(provided, 43, 43); requireThat(/^[A-Za-z0-9_-]{43}$/.test(token), 403, 'Invalid participant token');
      const key = hash(token); const grant = await tx.get<Grant>('grants', key);
      requireThat(grant && grant.scope === scope && grant.expiresAt > this.now(), 403, 'Participant link is invalid or expired');
      const record = await this.record(tx, grant.entryId);
      requireThat(grant.epoch === (scope === 'intake' ? record.intakeEpoch : record.studyEpoch), 403, 'Participant link has been revoked');
      if (scope === 'intake') requireThat(record.invitationHash === key && !record.entry.invitationRevoked, 403, 'Invitation has been revoked');
      const previous = await readSession(tx, this.cookie, scope, this.config, this.now());
      if (grant.usedAt !== undefined) {
        // A retried exchange may resume only the same already-authorized browser.
        requireThat(previous && previous.session.resourceId === grant.resourceId && previous.session.entryId === grant.entryId && previous.session.epoch === grant.epoch, 403, 'This link was already exchanged. Request a new link.');
      }
      const study = scope === 'study' ? await tx.get<AssignmentRecord>('assignments', grant.resourceId) : null;
      if (scope === 'study') requireThat(study && study.entryId === grant.entryId && study.epoch === record.studyEpoch && study.expiresAt > this.now(), 403, 'Study session is invalid or expired');
      const expiresAt = Math.min(grant.expiresAt, this.now() + (scope === 'study' ? DAY : 7 * DAY));
      if (previous) tx.set('sessions', previous.key, { ...previous.session, revoked: true });
      tx.set('grants', key, { ...grant, usedAt: grant.usedAt ?? this.now() });
      this.issueSession(tx, scope, newToken, expiresAt, { entryId: grant.entryId, resourceId: grant.resourceId, epoch: grant.epoch });
      return { body: scope === 'intake' ? { entry: this.participantEntry(record.entry) } : { assignment: study!.assignment }, expiresAt };
    });
    if (result.expiresAt) this.setCookie(scope, newToken, result.expiresAt);
    return result.body;
  }

  private async writeIntake(body: Record<string, unknown>, submit: boolean) {
    const entryId = id(body.id); const revision = integer(body.revision); const intake = validateIntake(body.intake, submit);
    return this.store.transaction(async tx => {
      const { record, key } = await this.participant(tx, 'intake', entryId); const entry = record.entry;
      requireThat(entry.revision === revision, 409, 'Intake changed. Reload before saving.');
      requireThat(['invited', 'in-progress'].includes(entry.status) && !entry.submittedAt, 409, 'Ask the researcher to reopen this intake for corrections');
      this.clearCurrent(record); entry.revision += 1; entry.intake = intake; entry.role = intake.role; entry.language = intake.language;
      entry.status = submit ? 'submitted' : 'in-progress';
      if (submit) {
        entry.submittedAt = this.iso();
        tx.set('revisions', `${entryId}_${entry.revision}`, { entryId, revision: entry.revision, intake, submittedAt: entry.submittedAt, actor: key });
      }
      this.audit(tx, record, submit ? 'submitIntake' : 'saveIntake', key); this.save(tx, record);
      return { entry: this.participantEntry(entry) };
    });
  }

  private reviewed(record: EntryRecord) {
    requireThat(record.entry.submittedAt && record.entry.review?.revision === record.entry.revision && ['reviewed', 'ready'].includes(record.entry.status), 409, 'The current submitted revision needs researcher review');
  }
  private async prepare(entryId: string) {
    const operation = randomUUID();
    const captured = await this.store.transaction(async tx => {
      const actor = await this.researcher(tx); const record = await this.record(tx, entryId); this.reviewed(record);
      requireThat(record.entry.intake.consentToAI, 403, 'Participant permission for AI processing is required');
      requireThat(!record.entry.approved, 409, 'Re-review before replacing an approved preparation');
      requireThat(!record.preparing || this.now() - record.preparing.at > 60000, 409, 'Map preparation is already running');
      record.preparing = { id: operation, at: this.now() }; this.save(tx, record); this.audit(tx, record, 'prepare-start', actor.key);
      return { intake: structuredClone(record.entry.intake), revision: record.entry.revision, generation: record.generation, reviewedAt: record.entry.review!.reviewedAt };
    });
    try {
      const proposal = validatePreparation(await this.prepareMap(captured.intake), captured.intake);
      return await this.store.transaction(async tx => {
        const actor = await this.researcher(tx); const record = await this.record(tx, entryId); this.reviewed(record);
        requireThat(record.entry.intake.consentToAI && record.entry.revision === captured.revision && record.generation === captured.generation && record.preparing?.id === operation, 409, 'Intake or review changed during preparation. Review and prepare again.');
        record.preparation = { ...proposal, revision: captured.revision, reviewedAt: captured.reviewedAt, preparedAt: this.iso() };
        record.entry.suggestions = proposal.suggestions; delete record.preparing;
        this.audit(tx, record, 'prepare-complete', actor.key, { proposal: record.preparation }); this.save(tx, record);
        return { entry: record.entry };
      });
    } finally {
      // Never let an older operation clear a newer preparation or correction.
      await this.store.transaction(async tx => {
        const record = await tx.get<EntryRecord>('entries', entryId);
        if (record?.preparing?.id === operation) { delete record.preparing; tx.set('entries', entryId, record); }
      });
    }
  }

  private async launch(entryId: string, body: Record<string, unknown>) {
    const firstCondition = choice(body.firstCondition, ['text-description', 'EcoCare']); const orderSource = choice(body.orderSource, ['researcher', 'random']);
    const order = array(body.eventOrder, 2, item => integer(item, 1)); requireThat(order.length === 2 && order[0] !== order[1]);
    const token = opaque(); const assignmentId = randomUUID(); const expiresAt = this.now() + DAY;
    const assignment = await this.store.transaction(async tx => {
      const actor = await this.researcher(tx); const record = await this.record(tx, entryId); const entry = record.entry; this.reviewed(record);
      requireThat(entry.approved && entry.approved.revision === entry.revision, 409, 'Approve the current map before launch'); requireStudyReady(entry.intake);
      requireThat(record.studyCount < 50, 409, 'This entry has reached the 50-session limit');
      const assignment: PersonalStudyAssignment = {
        id: assignmentId, entryId, subjectCode: entry.subjectCode, role: entry.role, language: entry.language, firstCondition, orderSource,
        mapVersion: entry.approved.version, intakeRevision: entry.approved.revision, aiAllowed: entry.intake.consentToAI,
        maps: [entry.approved.maps[order[0]], entry.approved.maps[order[1]]], events: [entry.intake.events[order[0]], entry.intake.events[order[1]]], createdAt: this.iso(),
      };
      tx.set<AssignmentRecord>('assignments', assignmentId, { entryId, assignment, eventOrder: order as [0, 1] | [1, 0], epoch: record.studyEpoch, expiresAt });
      tx.set<Grant>('grants', hash(token), { scope: 'study', entryId, resourceId: assignmentId, epoch: record.studyEpoch, expiresAt });
      record.studyCount += 1; this.save(tx, record); this.audit(tx, record, 'launch', actor.key, { assignmentId, mapVersion: assignment.mapVersion, eventOrder: order, firstCondition, orderSource });
      return assignment;
    });
    return { assignment, url: this.url('study', token) };
  }

  private async study(body: Record<string, unknown>, save: boolean) {
    const assignmentId = id(body.id);
    return this.store.transaction(async tx => {
      const { record, session, key } = await this.participant(tx, 'study', assignmentId);
      const stored = await tx.get<AssignmentRecord>('assignments', assignmentId);
      requireThat(stored && stored.entryId === session.entryId && stored.epoch === record.studyEpoch && stored.expiresAt > this.now(), 403, 'Study session is invalid or expired');
      if (!save) return { assignment: stored.assignment };
      const progress = validateProgress(body.progress, stored.assignment);
      const previous = stored.assignment.progress as Record<string, unknown> | undefined;
      requireThat(!previous || previous.startedAt === progress.startedAt, 409, 'The study start time cannot change');
      requireThat(previous?.phase !== 'complete' || JSON.stringify(previous) === JSON.stringify(progress), 409, 'Completed progress cannot be replaced');
      stored.assignment.progress = progress; stored.progressUpdatedAt = this.iso();
      tx.set('assignments', assignmentId, stored);
      // Progress snapshots preserve edits for audit without accepting arbitrary research logs.
      this.audit(tx, record, 'saveStudy', key, { assignmentId, progress });
      return { ok: true };
    });
  }
}
