import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createResearchHandler, type ResearchRequest, type ResearchResponse } from '../server/src/research/http';
import { hashPasscode } from '../server/src/research/generate-credentials';
import { DAY, HOUR, hash, readSecurityConfig, type SecurityConfig } from '../server/src/research/security';
import type { Collection, ResearchStore, Transaction } from '../server/src/research/store';
import type { PrepareMap } from '../server/src/research/ai';
import type { PersonalStudyAssignment, ResearchEntry } from '../server/src/research/model';
import { syntheticIntake } from './personal-study-fixtures.test';

/** The only memory implementation is test-local; transactions roll back and serialize. */
class TestStore implements ResearchStore {
  records = new Map<string, unknown>();
  private tail = Promise.resolve();
  async get<T>(collection: Collection, key: string): Promise<T | null> { return structuredClone(this.records.get(`${collection}/${key}`) as T ?? null); }
  async list<T>(collection: Collection, limit: number, where?: { field: string; value: string }): Promise<T[]> {
    return [...this.records].filter(([key, v]) => key.startsWith(`${collection}/`) && (!where || (v as Record<string, unknown>)[where.field] === where.value)).slice(0, limit).map(([, v]) => structuredClone(v as T));
  }
  async transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T> {
    const before = this.tail; let release!: () => void; this.tail = new Promise<void>(r => { release = r; }); await before;
    const working = structuredClone(this.records); let wrote = false;
    try {
      const result = await run({
        get: async <V>(collection: Collection, key: string) => { assert.equal(wrote, false, 'Firestore requires all reads before writes'); return structuredClone(working.get(`${collection}/${key}`) as V ?? null); },
        set: (collection, key, value) => { wrote = true; assert.ok(Buffer.byteLength(JSON.stringify(value)) <= 750000); working.set(`${collection}/${key}`, structuredClone(value)); },
      });
      this.records = working; return structuredClone(result);
    } finally { release(); }
  }
}
const passcode = randomBytes(20).toString('base64url');
const config: SecurityConfig = { origin: 'https://ecocare.example.test', secret: randomBytes(32).toString('base64url'), passwordHash: hashPasscode(passcode), secure: true };
type Body = { entry?: ResearchEntry; url?: string; assignment?: PersonalStudyAssignment; studies?: PersonalStudyAssignment[]; error?: string; [key: string]: unknown };
function harness(options: { store?: TestStore; prepare?: PrepareMap; config?: SecurityConfig | null } = {}) {
  const store = options.store ?? new TestStore(); let now = Date.parse('2026-12-05T12:00:00Z'); let calls = 0;
  const prepare: PrepareMap = options.prepare ?? (async () => { calls += 1; return { suggestions: [], sources: {}, model: 'test-only' }; });
  const handler = createResearchHandler({ store, config: options.config === undefined ? config : options.config, prepare, now: () => now });
  async function request(action: string, payload: Record<string, unknown> = {}, cookie?: string, overrides: Partial<ResearchRequest> = {}) {
    let status = 200; let body: Body = {}; const headers: Record<string, string | string[]> = {};
    const res: ResearchResponse = { setHeader: (key, value) => { headers[key] = value; }, status: code => { status = code; return res; }, json: value => { body = value as Body; } };
    await handler({ method: 'POST', body: { action, ...payload }, headers: { origin: config.origin, 'content-type': 'application/json', cookie }, ...overrides }, res);
    const cookies = headers['Set-Cookie']; const received = (Array.isArray(cookies) ? cookies : cookies ? [cookies] : []).map(c => c.split(';')[0]).join('; ');
    return { status, body, headers, cookie: received };
  }
  return { store, request, calls: () => calls, advance: (ms: number) => { now += ms; }, login: async () => { const r = await request('login', { passcode }); assert.equal(r.status, 200, r.body.error); return r.cookie; } };
}
function token(url: string) { return new URLSearchParams(new URL(url).hash.slice(1)).get('token')!; }
async function participant(h: ReturnType<typeof harness>, researcher: string, code: string) {
  const created = await h.request('create', { subjectCode: code, role: 'patient', language: 'en' }, researcher); assert.equal(created.status, 200, created.body.error);
  const opened = await h.request('openIntake', { token: token(created.body.url!) }); assert.equal(opened.status, 200, opened.body.error);
  return { entry: created.body.entry!, url: created.body.url!, cookie: opened.cookie };
}
async function approved(h: ReturnType<typeof harness>, ai = true) {
  const researcher = await h.login(); const p = await participant(h, researcher, 'P001');
  const submitted = await h.request('submitIntake', { id: p.entry.id, revision: 0, intake: syntheticIntake(ai) }, p.cookie); assert.equal(submitted.status, 200, submitted.body.error);
  assert.equal((await h.request('review', { id: p.entry.id, notes: 'Reviewed synthetic report' }, researcher)).status, 200);
  const approval = await h.request('approve', { id: p.entry.id, acceptedSuggestionIds: [] }, researcher); assert.equal(approval.status, 200, approval.body.error);
  const launched = await h.request('launch', { id: p.entry.id, firstCondition: 'text-description', eventOrder: [1, 0], orderSource: 'random' }, researcher); assert.equal(launched.status, 200, launched.body.error);
  const opened = await h.request('openStudy', { token: token(launched.body.url!) }); assert.equal(opened.status, 200, opened.body.error);
  return { researcher, p, assignment: launched.body.assignment!, studyCookie: opened.cookie, studyUrl: launched.body.url! };
}
function progress(a: PersonalStudyAssignment) {
  return { version: 1, id: a.id, role: a.role, baseline: a.events[0].id, event: a.events[1].id, language: a.language, phase: 'intake', firstCondition: a.firstCondition, readingCondition: 'text-description', orderSource: a.orderSource, intake: {}, decisions: ['', ''], answers: [{}, {}], page: 0, startedAt: a.createdAt, researchNoticeAcceptedAt: a.createdAt, transitions: [{ phase: 'intake', at: a.createdAt }], personalAssignment: { id: a.id, entryId: a.entryId, mapVersion: a.mapVersion, intakeRevision: a.intakeRevision } };
}

test('missing configuration returns session status but every other action fails closed', async () => {
  const h = harness({ config: null });
  assert.deepEqual((await h.request('session')).body, { authenticated: false, configured: false });
  assert.equal((await h.request('login', { passcode })).status, 503);
  assert.equal(readSecurityConfig({}), null);
  assert.ok(readSecurityConfig({ ECOCARE_PUBLIC_ORIGIN: config.origin, ECOCARE_RESEARCH_SESSION_SECRET: config.secret, ECOCARE_RESEARCHER_PASSWORD_HASH: config.passwordHash }));
  assert.equal(readSecurityConfig({ ECOCARE_PUBLIC_ORIGIN: 'http://evil.test', ECOCARE_RESEARCH_SESSION_SECRET: config.secret, ECOCARE_RESEARCHER_PASSWORD_HASH: config.passwordHash }), null);
});

test('credential helper accepts ten-character and eleven-character passphrases without a default', () => {
  for (const length of [10, 11]) assert.match(hashPasscode(randomBytes(20).toString('base64url').slice(0, length)), /^scrypt\$32768\$8\$1\$/);
  assert.throws(() => hashPasscode(randomBytes(5).toString('hex').slice(0, 9)));
});

test('research actions require researcher auth, exact Origin and JSON; malformed input is bounded', async () => {
  const h = harness();
  assert.deepEqual((await h.request('session')).body, { authenticated: false, configured: true });
  for (const action of ['list', 'get', 'create', 'review', 'reopen', 'prepare', 'approve', 'launch', 'invite', 'revoke']) assert.equal((await h.request(action, action === 'list' || action === 'create' ? {} : { id: 'x' })).status, 401);
  assert.equal((await h.request('login', { passcode }, undefined, { headers: { origin: 'https://evil.test', 'content-type': 'application/json' } })).status, 403);
  assert.equal((await h.request('login', { passcode }, undefined, { headers: { 'content-type': 'application/json' } })).status, 403);
  assert.equal((await h.request('session', {}, undefined, { headers: { origin: config.origin, 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await h.request('session', {}, undefined, { method: 'GET' })).status, 405);
  assert.equal((await h.request('session', {}, undefined, { body: '{bad json' })).status, 400);
  assert.equal((await h.request('session', {}, undefined, { body: 'x'.repeat(200000) })).status, 413);
  assert.equal((await h.request('session', { token: 'unwanted' })).status, 400);
});

test('signed HttpOnly sessions expire, reject tampering, and logout revokes captured cookies', async () => {
  const h = harness(); const login = await h.request('login', { passcode });
  assert.equal(login.status, 200);
  const cookie = (login.headers['Set-Cookie'] as string[])[0];
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /Secure/); assert.match(cookie, /^__Host-/);
  assert.equal(login.headers['Cache-Control'], 'no-store, private');
  assert.equal((await h.request('session', {}, login.cookie)).body.authenticated, true);
  assert.equal((await h.request('list', {}, login.cookie.slice(0, -2) + 'xx')).status, 401);
  assert.equal((await h.request('logout', {}, login.cookie)).status, 200);
  assert.equal((await h.request('list', {}, login.cookie)).status, 401);
  const next = await h.login(); h.advance(8 * HOUR);
  assert.equal((await h.request('list', {}, next)).status, 401);
});

test('persistent throttling survives handler recreation and cannot be bypassed with forwarded headers', async () => {
  const h = harness();
  for (let i = 0; i < 20; i++) assert.equal((await h.request('login', { passcode: 'incorrect-test-input' })).status, 401);
  const other = harness({ store: h.store });
  const limited = await other.request('login', { passcode }, undefined, { headers: { origin: config.origin, 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.1' } });
  assert.equal(limited.status, 429); assert.equal(limited.headers['Retry-After'], '900');
  other.advance(15 * 60000); assert.equal((await other.request('login', { passcode })).status, 200);
});

test('invitations are fragment-only, hash-only, one-time scoped exchanges with cross-participant isolation', async () => {
  const h = harness(); const researcher = await h.login(); const a = await participant(h, researcher, 'A'); const b = await participant(h, researcher, 'B');
  assert.equal(new URL(a.url).search, '?intake=1'); assert.ok(!new URL(a.url).searchParams.has('token'));
  assert.ok(!JSON.stringify([...h.store.records]).includes(token(a.url)));
  assert.ok(h.store.records.has(`grants/${hash(token(a.url))}`));
  assert.equal((await h.request('openIntake', { token: token(a.url) })).status, 403);
  assert.equal((await h.request('openIntake', {}, a.cookie)).body.entry?.id, a.entry.id);
  assert.equal((await h.request('saveIntake', { id: b.entry.id, revision: 0, intake: syntheticIntake() }, a.cookie)).status, 403);
  assert.equal((await h.request('get', { id: a.entry.id }, a.cookie)).status, 401);
  assert.equal((await h.request('openStudy', { token: token(b.url) })).status, 403);
  assert.equal((await h.request('create', { subjectCode: 'a', role: 'patient', language: 'en' }, researcher)).status, 409);
  assert.equal((await h.request('openIntake', { token: 'A'.repeat(43) })).status, 403);
});

test('revocation and reissue invalidate previous cookies; expiry is checked server-side', async () => {
  const h = harness(); const researcher = await h.login(); const p = await participant(h, researcher, 'P');
  assert.equal((await h.request('revoke', { id: p.entry.id }, researcher)).status, 200);
  assert.equal((await h.request('openIntake', {}, p.cookie)).status, 403);
  assert.equal((await h.request('openIntake', { token: token(p.url) })).status, 403);
  const invite = await h.request('invite', { id: p.entry.id }, researcher); assert.equal(invite.status, 200);
  const renewed = await h.request('openIntake', { token: token(invite.body.url!) }); assert.equal(renewed.status, 200);
  assert.equal((await h.request('openIntake', {}, p.cookie)).status, 403);
  h.advance(7 * DAY);
  assert.equal((await h.request('openIntake', {}, renewed.cookie)).status, 403);
  assert.equal((await h.request('openIntake', { token: token(invite.body.url!) })).status, 403);
});

test('stale revisions cannot overwrite; submit never invokes AI and submitted reports are locked', async () => {
  const h = harness(); const researcher = await h.login(); const p = await participant(h, researcher, 'P'); const intake = syntheticIntake();
  assert.equal((await h.request('prepare', { id: p.entry.id }, researcher)).status, 409);
  const saved = await h.request('saveIntake', { id: p.entry.id, revision: 0, intake }, p.cookie); assert.equal(saved.body.entry?.revision, 1);
  assert.equal((await h.request('saveIntake', { id: p.entry.id, revision: 0, intake }, p.cookie)).status, 409);
  assert.equal((await h.request('submitIntake', { id: p.entry.id, revision: 1, intake }, p.cookie)).status, 200);
  assert.equal(h.calls(), 0);
  assert.equal((await h.request('saveIntake', { id: p.entry.id, revision: 2, intake }, p.cookie)).status, 409);
  assert.equal((await h.request('prepare', { id: p.entry.id }, researcher)).status, 409);
  assert.equal((await h.request('approve', { id: p.entry.id, acceptedSuggestionIds: [] }, researcher)).status, 409);
  assert.equal((await h.request('launch', { id: p.entry.id, firstCondition: 'EcoCare', eventOrder: [0, 1], orderSource: 'researcher' }, researcher)).status, 409);
  assert.equal((await h.request('review', { id: p.entry.id, notes: 'Internal-only review note' }, researcher)).status, 200);
  const prepared = await h.request('prepare', { id: p.entry.id }, researcher); assert.equal(prepared.status, 200, prepared.body.error); assert.equal(h.calls(), 1);
  const view = await h.request('openIntake', {}, p.cookie); assert.equal(view.body.entry?.review, undefined); assert.equal(view.body.entry?.suggestions, undefined);
  assert.equal((await h.store.list('revisions', 10)).length, 1);
});

test('AI opt-out permits report-only approval and freezes aiAllowed=false', async () => {
  const h = harness(); const { researcher, p, assignment } = await approved(h, false);
  assert.equal(assignment.aiAllowed, false); assert.equal(h.calls(), 0);
  assert.equal((await h.request('review', { id: p.entry.id, notes: '' }, researcher)).status, 200);
  assert.equal((await h.request('prepare', { id: p.entry.id }, researcher)).status, 403);
  assert.equal(h.calls(), 0);
});

test('reopen invalidates current approval/review/proposal but preserves reports, assignments, history, and invitation resume', async () => {
  const h = harness(); const { researcher, p, assignment, studyCookie } = await approved(h);
  assert.equal(assignment.aiAllowed, true); assert.equal(assignment.events[0].id, syntheticIntake().events[1].id);
  const reopened = await h.request('reopen', { id: p.entry.id, notes: 'Please correct timing' }, researcher);
  assert.equal(reopened.status, 200); assert.equal(reopened.body.entry?.status, 'in-progress');
  assert.equal(reopened.body.entry?.approved, undefined); assert.equal(reopened.body.entry?.review, undefined); assert.equal(reopened.body.entry?.suggestions, undefined);
  assert.equal((await h.request('openIntake', {}, p.cookie)).status, 200);
  const changed = syntheticIntake(); changed.events[0].description = 'Corrected report';
  assert.equal((await h.request('submitIntake', { id: p.entry.id, revision: 1, intake: changed }, p.cookie)).status, 200);
  assert.equal((await h.request('prepare', { id: p.entry.id }, researcher)).status, 409);
  assert.deepEqual((await h.request('loadStudy', { id: assignment.id }, studyCookie)).body.assignment, assignment);
  const detail = await h.request('get', { id: p.entry.id }, researcher); assert.deepEqual(detail.body.studies, [assignment]);
  assert.equal((await h.store.list('revisions', 10)).length, 2); assert.equal((await h.store.list('approvals', 10)).length, 1);
});

test('corrections during an in-flight preparation cannot publish stale proposals', async () => {
  let resolve!: (v: Awaited<ReturnType<PrepareMap>>) => void; let started!: () => void;
  const ready = new Promise<void>(r => { started = r; });
  const h = harness({ prepare: async () => { started(); return new Promise(r => { resolve = r; }); } });
  const researcher = await h.login(); const p = await participant(h, researcher, 'P');
  await h.request('submitIntake', { id: p.entry.id, revision: 0, intake: syntheticIntake() }, p.cookie);
  await h.request('review', { id: p.entry.id, notes: '' }, researcher);
  const pending = h.request('prepare', { id: p.entry.id }, researcher); await ready;
  assert.equal((await h.request('prepare', { id: p.entry.id }, researcher)).status, 409);
  await h.request('reopen', { id: p.entry.id, notes: 'Correction' }, researcher);
  resolve({ suggestions: [], sources: {}, model: 'test' });
  assert.equal((await pending).status, 409);
  const entry = (await h.request('get', { id: p.entry.id }, researcher)).body.entry!; assert.equal(entry.suggestions, undefined); assert.equal(entry.status, 'in-progress');
});

test('study progress is bounded and assignment-bound; exact frozen maps load without AI', async () => {
  const h = harness(); const { researcher, p, assignment, studyCookie } = await approved(h); const draft = progress(assignment);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: draft }, studyCookie)).status, 200);
  const loaded = await h.request('loadStudy', { id: assignment.id }, studyCookie); assert.deepEqual(loaded.body.assignment?.maps, assignment.maps); assert.deepEqual(loaded.body.assignment?.progress, draft);
  assert.equal((await h.request('get', { id: p.entry.id }, researcher)).body.studies?.[0].progress !== undefined, true);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: { ...draft, id: 'foreign' } }, studyCookie)).status, 400);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: { ...draft, personalAssignment: { ...draft.personalAssignment, mapVersion: 'foreign' } } }, studyCookie)).status, 400);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: { ...draft, maps: [] } }, studyCookie)).status, 400);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: { ...draft, decisions: ['x'.repeat(6001), ''] } }, studyCookie)).status, 400);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: { ...draft, answers: [{ 17: 3 }, {}] } }, studyCookie)).status, 400);
  assert.equal((await h.request('loadStudy', { id: 'foreign' }, studyCookie)).status, 403);
  assert.equal((await h.request('loadStudy', { id: assignment.id }, p.cookie)).status, 403);
  assert.equal(h.calls(), 0);
  assert.equal((await h.request('revoke', { id: p.entry.id }, researcher)).status, 200);
  assert.equal((await h.request('loadStudy', { id: assignment.id }, studyCookie)).status, 403);
});

test('study grants expire and cannot be exchanged for intake access', async () => {
  const h = harness(); const { assignment, studyCookie, studyUrl } = await approved(h);
  assert.equal(new URL(studyUrl).search, '?personalStudy=1');
  assert.equal((await h.request('openIntake', { token: token(studyUrl) })).status, 403);
  h.advance(DAY);
  assert.equal((await h.request('openStudy', { token: token(studyUrl) })).status, 403);
  assert.equal((await h.request('loadStudy', { id: assignment.id }, studyCookie)).status, 403);
});

test('simultaneous revision saves and first token exchanges have only one winner', async () => {
  const h = harness(); const researcher = await h.login();
  const created = await h.request('create', { subjectCode: 'RACE', role: 'patient', language: 'en' }, researcher);
  const exchanges = await Promise.all([h.request('openIntake', { token: token(created.body.url!) }), h.request('openIntake', { token: token(created.body.url!) })]);
  assert.deepEqual(exchanges.map(r => r.status).sort(), [200, 403]);
  const cookie = exchanges.find(r => r.status === 200)!.cookie;
  const payload = { id: created.body.entry!.id, revision: 0, intake: syntheticIntake() };
  const saves = await Promise.all([h.request('saveIntake', payload, cookie), h.request('saveIntake', payload, cookie)]);
  assert.deepEqual(saves.map(r => r.status).sort(), [200, 409]);
});

test('AI approval records accepted and rejected provenance separately from the participant report', async () => {
  const h = harness({ prepare: async () => ({
    model: 'synthetic-provider', sources: { nurse: ['factors/friend'], planning: ['factors/meals'] },
    suggestions: [
      { id: 'nurse', kind: 'factor', explanation: 'Optional inference to confirm', factor: { id: 'new-nurse', label: 'Nurse', description: 'Possible support', category: 'people' } },
      { id: 'planning', kind: 'factor', explanation: 'Optional planning tool', factor: { id: 'new-tool', label: 'Planning tool', description: 'Possible tool', category: 'tools' } },
    ],
  }) });
  const researcher = await h.login(); const p = await participant(h, researcher, 'AI');
  await h.request('submitIntake', { id: p.entry.id, revision: 0, intake: syntheticIntake() }, p.cookie);
  await h.request('review', { id: p.entry.id, notes: '' }, researcher);
  assert.equal((await h.request('prepare', { id: p.entry.id }, researcher)).status, 200);
  assert.equal((await h.request('approve', { id: p.entry.id, acceptedSuggestionIds: ['missing'] }, researcher)).status, 400);
  const result = await h.request('approve', { id: p.entry.id, acceptedSuggestionIds: ['nurse'] }, researcher); assert.equal(result.status, 200, result.body.error);
  assert.deepEqual(result.body.entry!.intake, syntheticIntake());
  const map = result.body.entry!.approved!.maps[0];
  assert.ok(map.entities.some(e => e.id === 'new-nurse')); assert.ok(!map.entities.some(e => e.id === 'new-tool'));
  const snapshot = (await h.store.list<{ rejectedSuggestionIds: string[]; reportedIntake: unknown }>('approvals', 1))[0];
  assert.deepEqual(snapshot.rejectedSuggestionIds, ['planning']); assert.deepEqual(snapshot.reportedIntake, syntheticIntake());
  assert.equal((await h.request('approve', { id: p.entry.id, acceptedSuggestionIds: [] }, researcher)).status, 409);
});

test('progress supports complete studies and bounded background details, but cannot rewrite completed results', async () => {
  const h = harness(); const { assignment, studyCookie } = await approved(h); const draft = progress(assignment);
  const withIdea = { ...draft, selectedIdea: { id: 'idea', title: 'My idea', rationale: 'x'.repeat(12000), steps: ['One action'] }, intake: { gender: { choices: ['I use another description'], detail: 'x'.repeat(120) } } };
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: withIdea }, studyCookie)).status, 200);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: { ...withIdea, intake: { gender: { choices: ['I use another description'], detail: 'x'.repeat(121) } } } }, studyCookie)).status, 400);
  const answers = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, 3]));
  const complete = { ...draft, phase: 'complete', decisions: ['First choice', 'Second choice'], answers: [answers, answers], transitions: ['intake', 'case', 'survey1', 'explore', 'decision2', 'survey2', 'complete'].map(phase => ({ phase, at: assignment.createdAt })) };
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: complete }, studyCookie)).status, 200);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: complete }, studyCookie)).status, 200);
  assert.equal((await h.request('saveStudy', { id: assignment.id, progress: draft }, studyCookie)).status, 409);
});

test('private store failure is generic, including gateway configuration status', async () => {
  const store = new TestStore(); const h = harness({ store }); const researcher = await h.login();
  store.get = async () => { throw new Error('private credential or record must not escape'); };
  assert.deepEqual((await h.request('session')).body, { authenticated: false, configured: false });
  const failed = await h.request('list', {}, researcher); assert.equal(failed.status, 503); assert.ok(!JSON.stringify(failed.body).includes('credential'));
});
