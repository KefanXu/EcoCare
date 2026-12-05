// Synthetic browser check. This injects a memory store only into the test handler.
import assert from 'node:assert/strict';
import { scryptSync, randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import express from '../server/node_modules/express/index.js';
import { createResearchHandler } from '../server/src/research/http';
import type { Collection, Reader, ResearchStore, Transaction } from '../server/src/research/store';
import { emptyIntake } from '../server/src/research/model';

class MemoryStore implements ResearchStore {
  data = new Map<string, unknown>();
  queue: Promise<unknown> = Promise.resolve();
  async get<T>(collection: Collection, key: string) { return structuredClone(this.data.get(`${collection}/${key}`) ?? null) as T | null; }
  async list<T>(collection: Collection, limit: number, where?: { field: string; value: string }) { return [...this.data].filter(([key, value]) => key.startsWith(`${collection}/`) && (!where || (value as Record<string, unknown>)[where.field] === where.value)).slice(0, limit).map(([, value]) => structuredClone(value) as T); }
  transaction<T>(run: (tx: Transaction) => Promise<T>): Promise<T> {
    const next = this.queue.then(async () => {
      let wrote = false; const writes = new Map<string, unknown>();
      const result = await run({ get: async <V>(c: Collection, k: string) => { assert.equal(wrote, false, 'Firestore requires reads before writes'); return this.get<V>(c, k); }, set: (c, k, v) => { wrote = true; writes.set(`${c}/${k}`, structuredClone(v)); } });
      for (const [key, value] of writes) this.data.set(key, value);
      return result;
    });
    this.queue = next.catch(() => {}); return next;
  }
}

const password = 'synthetic-browser-test-only';
const salt = randomBytes(16);
const passwordHash = `scrypt$32768$8$1$${salt.toString('hex')}$${scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 67108864 }).toString('hex')}`;
const app = express();
app.use(express.json({ limit: '192kb' }));
let handler: ReturnType<typeof createResearchHandler>;
app.post('/api/research', (req, res) => handler(req, res));
app.use(express.static(resolve('client/dist')));
app.get('*', (_req, res) => res.sendFile(resolve('client/dist/index.html')));
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(done => server.once('listening', done));
const address = server.address();
assert.ok(address && typeof address !== 'string');
const origin = `http://127.0.0.1:${address.port}`;
handler = createResearchHandler({ store: new MemoryStore(), config: { origin, secure: false, secret: randomBytes(32).toString('base64url'), passwordHash }, prepare: async () => ({ suggestions: [], sources: {}, model: 'synthetic-no-network' }) });
const { chromium } = await import(process.env.ECOCARE_PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const out = resolve('/tmp/ecocare-personal-study-check');
await mkdir(out, { recursive: true });
const errors: string[] = [];
try {
  const researcher = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  researcher.setDefaultTimeout(10000);
  const page = await researcher.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}/?study=1`);
  await page.getByLabel('Researcher passcode').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Participants', exact: true }).waitFor();
  await page.getByRole('button', { name: 'New participant' }).click();
  await page.getByLabel('Subject code', { exact: true }).fill('TEST-BROWSER');
  await page.getByRole('button', { name: 'Create invitation' }).click();
  const invitation = await page.getByRole('textbox', { name: 'Questionnaire link', exact: true }).inputValue();
  await page.screenshot({ path: `${out}/dashboard-desktop.png`, fullPage: true });
  const participant = await browser.newContext({ viewport: { width: 390, height: 844 } });
  participant.setDefaultTimeout(10000);
  const intakePage = await participant.newPage();
  intakePage.on('pageerror', error => errors.push(error.message));
  await intakePage.goto(invitation);
  await intakePage.getByRole('heading', { name: 'Welcome', exact: true }).waitFor();
  assert.equal(new URL(intakePage.url()).hash, '', 'Invitation token is removed after exchange');
  await intakePage.screenshot({ path: `${out}/intake-mobile.png`, fullPage: true });
  await intakePage.getByLabel('I allow my answers to be stored for this study and read by the research team.').check();
  await intakePage.getByRole('button', { name: 'Continue', exact: true }).click();
  await intakePage.getByText('Partner', { exact: true }).click();
  await intakePage.getByRole('button', { name: 'Continue', exact: true }).click();
  await intakePage.getByText('Taking medicine', { exact: true }).click();
  await intakePage.screenshot({ path: `${out}/factors-mobile.png`, fullPage: true });
  assert.equal(await intakePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  // Use the same scoped API to complete a synthetic report; then verify submission UI and review gates.
  const entry = await intakePage.evaluate(async () => { const response = await fetch('/api/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'openIntake' }) }); return (await response.json()).entry; });
  const draft = emptyIntake('patient'); draft.consentToStore = true;
  draft.factors = [{ id: 'partner', label: 'Partner', category: 'people', description: 'Helps with appointments.' }, { id: 'medicines', label: 'Medicines', category: 'tools', description: 'My routine supplies.' }];
  draft.connectionDiscussion = true;
  draft.events = draft.events.map((event, index) => ({ ...event, title: index ? 'Work schedule changed' : 'Moved home', description: index ? 'My work hours changed.' : 'I moved closer to support.', timing: index ? 'Next month' : 'Last year', status: index ? 'upcoming' : 'settled', decision: index ? '' : 'I asked my partner for help.', impacts: [{ factorId: 'partner', direction: index ? 'unsure' : 'easier', availability: 'same', note: 'Support changed.' }] })) as typeof draft.events;
  const submitted = await intakePage.evaluate(async ({ entry, draft }) => { const response = await fetch('/api/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'submitIntake', id: entry.id, revision: entry.revision, intake: draft }) }); return { status: response.status, body: await response.json() }; }, { entry, draft });
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  await intakePage.reload();
  await intakePage.getByRole('heading', { name: 'Thank you. Your answers are submitted.' }).waitFor();
  await page.getByTitle('Refresh participant', { exact: true }).click();
  await page.getByLabel("I have reviewed the participant's report and checked details needing clarification.").check();
  await page.getByRole('button', { name: 'Mark reviewed' }).click();
  await page.getByRole('button', { name: 'Approve map version' }).click();
  await page.getByRole('button', { name: 'Create study link' }).click();
  const studyUrl = await page.getByRole('textbox', { name: 'Interview study link', exact: true }).inputValue();
  await page.screenshot({ path: `${out}/review-desktop.png`, fullPage: true });
  const studyPage = await participant.newPage();
  studyPage.on('pageerror', error => errors.push(error.message));
  await studyPage.goto(studyUrl);
  await studyPage.getByRole('heading', { name: 'Your care. Two life changes.' }).waitFor();
  await studyPage.waitForFunction(() => Number(getComputedStyle(document.querySelector('.study-main')!).opacity) === 1);
  await studyPage.screenshot({ path: `${out}/study-mobile.png`, fullPage: true });
  assert.equal(await studyPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await studyPage.getByLabel('My researcher has completed the consent and introduction, and confirmed these two situations.').check();
  await studyPage.getByRole('button', { name: 'Begin study' }).click();
  await studyPage.getByRole('heading', { name: 'About you and your care experience' }).waitFor();
  for (const select of await studyPage.locator('.study-intake select').all()) await select.selectOption({ index: 1 });
  await studyPage.getByLabel('Family or partner', { exact: true }).check();
  await studyPage.getByRole('button', { name: 'Continue to the first situation' }).click();
  await studyPage.getByLabel('What decision did you make about this event, and why?').fill('I asked my partner for help with the move.');
  await studyPage.getByRole('button', { name: 'Keep decision & continue' }).click();
  await studyPage.getByRole('heading', { name: 'How do you feel about your decision?' }).waitFor();
  await studyPage.waitForResponse(async response => response.url().endsWith('/api/research') && response.request().postDataJSON()?.action === 'saveStudy' && response.request().postDataJSON()?.progress?.phase === 'survey1' && response.status() === 200);
  await studyPage.evaluate(() => { for (const key of Object.keys(sessionStorage)) if (key.startsWith('ecocare.personal-study.')) sessionStorage.removeItem(key); });
  await studyPage.reload();
  await studyPage.getByRole('button', { name: 'Resume study' }).click();
  await studyPage.getByRole('heading', { name: 'How do you feel about your decision?' }).waitFor();
  assert.equal(await studyPage.getByText('I asked my partner for help with the move.', { exact: true }).count(), 1);
  const assignment = await studyPage.evaluate(async () => { const response = await fetch('/api/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'openStudy' }) }); return (await response.json()).assignment; });
  await studyPage.setViewportSize({ width: 1280, height: 900 });
  await studyPage.goto(`${origin}/?studyWorkspace=1&personalSession=${assignment.id}&session=${assignment.id}&trial=2&role=patient&event=${assignment.events[1].id}&lang=en&mode=easy`);
  await studyPage.getByText('Work schedule changed', { exact: true }).first().waitFor();
  await studyPage.getByRole('button', { name: 'Pause tour', exact: true }).click();
  await studyPage.getByRole('heading', { name: 'Meet EcoCare', exact: true }).waitFor({ state: 'hidden' });
  await studyPage.screenshot({ path: `${out}/personal-map-desktop.png`, fullPage: true });
  assert.equal(await studyPage.getByText('Jordan', { exact: true }).count(), 0);
  assert.ok(await studyPage.locator('svg [data-research-id="entity:patient"]').count() > 0, 'Personal map has its central care recipient');
  assert.equal(errors.length, 0, errors.join('\n'));
  console.log(`Synthetic browser flow passed. Screenshots: ${out}`);
} finally { await browser.close(); await new Promise<void>(done => server.close(() => done())); }
