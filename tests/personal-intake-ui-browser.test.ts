import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { emptyIntake } from '../server/src/research/model';
import type { ResearchEntry } from '../server/src/research/model';
import { validateIntake } from '../server/src/research/validation';

// Optional browser suite: set PERSONAL_INTAKE_PLAYWRIGHT to an installed Playwright module.
const playwrightModule = process.env.PERSONAL_INTAKE_PLAYWRIGHT;
const clientRoot = fileURLToPath(new URL('../client', import.meta.url));
const initial = (): ResearchEntry => ({ id: 'synthetic-entry', subjectCode: 'SYNTHETIC', role: 'caregiver', language: 'en', status: 'invited', createdAt: '', updatedAt: '', revision: 0, intake: emptyIntake('caregiver') });

test('participant questionnaire browser flows', { skip: !playwrightModule }, async t => {
  const { chromium } = await import(playwrightModule!);
  const browser = await chromium.launch({ headless: true, channel: process.env.PERSONAL_INTAKE_BROWSER_CHANNEL });
  t.after(() => browser.close());
  const bundle = await build({
    stdin: { contents: "import React from 'react'; import {createRoot} from 'react-dom/client'; import {PersonalIntake} from './src/components/Research/PersonalIntake'; createRoot(document.getElementById('root')).render(<React.StrictMode><PersonalIntake /></React.StrictMode>);", resolveDir: clientRoot, loader: 'tsx' },
    bundle: true, write: false, outfile: 'intake.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' },
  });
  const js = bundle.outputFiles.find(file => file.path.endsWith('.js'))!.text;
  const css = bundle.outputFiles.find(file => file.path.endsWith('.css'))!.text;
  async function fixture(options: { entry?: ResearchEntry; failOpen?: boolean; failSave?: number; delaySubmit?: boolean } = {}) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(10000);
    let entry = options.entry ?? initial();
    const requests: any[] = [];
    const errors: string[] = [];
    let releaseSubmit: (() => void) | undefined;
    page.on('pageerror', (error: Error) => errors.push(error.message));
    await page.route('http://localhost:4199/**', async (route: any) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/research') {
        const body = route.request().postDataJSON(); requests.push(body);
        if (body.action === 'openIntake') {
          if (options.failOpen) return route.fulfill({ status: 403, json: { error: 'Invitation expired' } });
          return route.fulfill({ json: { entry } });
        }
        if (body.action === 'saveIntake' && options.failSave) return route.fulfill({ status: options.failSave, json: { error: options.failSave === 409 ? 'Revision conflict' : 'Unavailable' } });
        assert.equal(body.id, entry.id);
        assert.equal(body.revision, entry.revision);
        const intake = validateIntake(body.intake, body.action === 'submitIntake');
        if (body.action === 'submitIntake' && options.delaySubmit) await new Promise<void>(resolve => { releaseSubmit = resolve; });
        entry = { ...entry, intake, revision: entry.revision + 1, status: body.action === 'submitIntake' ? 'submitted' : 'in-progress' };
        return route.fulfill({ json: { entry } });
      }
      if (url.pathname === '/intake.js') return route.fulfill({ contentType: 'text/javascript', body: js });
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}${css}</style></head><body><div id="root"></div><script src="/intake.js"></script></body></html>` });
    });
    return { page, requests, errors, entry: () => entry, options, releaseSubmit: () => releaseSubmit?.() };
  }
  let screenshotCount = 0;
  async function fits(page: any) {
    const layout = await page.evaluate(() => ({ width: window.innerWidth, scroll: document.documentElement.scrollWidth, overflowing: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > window.innerWidth + 1).map(el => `${el.tagName}.${el.className}: ${el.getBoundingClientRect().right}`).slice(0, 12) }));
    assert.ok(layout.scroll <= layout.width, `no horizontal overflow: ${JSON.stringify(layout)}`);
    const path = process.env.PERSONAL_INTAKE_SCREENSHOTS ? `${process.env.PERSONAL_INTAKE_SCREENSHOTS}/personal-intake-${++screenshotCount}.png` : undefined;
    assert.ok((await page.screenshot({ path })).byteLength > 5000, 'rendered screenshot is not empty');
  }

  await t.test('six stages, caregiver wording, event effects, and server-acknowledged submission', async () => {
    const f = await fixture({ delaySubmit: true }); const p = f.page;
    await p.goto('http://localhost:4199/?intake=1#token=synthetic');
    await p.getByRole('heading', { name: 'Welcome', exact: true }).waitFor();
    assert.equal(f.requests.filter(r => r.action === 'openIntake').length, 1);
    assert.equal(new URL(p.url()).hash, '');
    assert.equal(await p.getByRole('radio', { name: 'Care for someone I support' }).isChecked(), true);
    await p.waitForTimeout(750);
    assert.equal(f.requests.length, 1, 'no save before permission');
    await fits(p);
    await p.getByLabel('Your relationship to the person you support').selectOption('Friend');
    await p.getByRole('checkbox', { name: 'I allow my answers to be stored' }).check();
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByRole('checkbox', { name: 'Partner', exact: true }).check();
    await p.getByLabel('What does this person help with? (Optional)').fill('Meals and appointments');
    await p.getByLabel('Care category').selectOption('1');
    await p.getByRole('checkbox', { name: 'Meals', exact: true }).check();
    await p.getByLabel('Care category').selectOption('5');
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    assert.equal(await p.locator('h1').innerText(), 'Connections');
    await p.getByLabel('From', { exact: true }).selectOption('tag-partner');
    await p.getByLabel('To', { exact: true }).selectOption('tag-meals');
    await p.getByRole('button', { name: 'Confirm connection' }).click();
    await fits(p);
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByLabel('A short name for this change', { exact: true }).fill('Changed work hours');
    await p.getByLabel('What changed, or what do you expect to change?').fill('Started an earlier shift.');
    await p.getByLabel('When did this happen').fill('Last spring');
    await p.getByLabel('What is its status?').selectOption('settled');
    await p.getByLabel('What decision did you make at the time? (Optional)').fill('I asked for help with meals.');
    assert.equal(await p.getByLabel('When did this happen').getAttribute('maxlength'), '120');
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByRole('checkbox', { name: 'Partner', exact: true }).check();
    await p.getByLabel('Did this make care…').selectOption('easier');
    await p.getByLabel('Availability after the change').selectOption('new');
    assert.equal(await p.getByLabel('Connection after this change').locator('option[value="stopped"]').count(), 0);
    await p.getByLabel('What changed? (Optional)').fill('New help with meals');
    await fits(p);
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByRole('checkbox', { name: 'Discuss another change at the interview instead.' }).check();
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.setViewportSize({ width: 1280, height: 900 }); await fits(p);
    await p.setViewportSize({ width: 320, height: 740 }); await fits(p);
    await p.getByRole('button', { name: 'Submit to researcher' }).click();
    await p.getByRole('button', { name: 'Submitting…', exact: true }).waitFor();
    assert.equal(await p.getByRole('heading', { name: 'Thank you. Your answers are submitted.' }).count(), 0);
    assert.equal(await p.getByRole('button', { name: 'Submitting…', exact: true }).isDisabled(), true);
    await p.waitForTimeout(50); f.releaseSubmit();
    await p.getByRole('heading', { name: 'Thank you. Your answers are submitted.' }).waitFor();
    assert.equal(await p.locator('textarea,input').count(), 0, 'submitted report cannot be edited');
    assert.deepEqual(f.entry().intake.events[0].absentBeforeIds, ['tag-partner']);
    assert.equal(f.entry().intake.events[0].impacts[0].direction, 'easier');
    assert.equal(f.entry().intake.consentToAI, false);
    assert.equal(f.entry().intake.events[1].discussAtInterview, true);
    assert.ok(f.requests.every(r => ['openIntake', 'saveIntake', 'submitIntake'].includes(r.action)));
    await p.getByText('View your submitted answers', { exact: true }).click(); await fits(p);
    await p.getByLabel('Language', { exact: true }).selectOption('zh'); await fits(p);
    assert.deepEqual(f.errors, []);
    await p.close();
  });

  await t.test('failed token exchange retains hash, retry removes only token, and resume sends no token', async () => {
    const f = await fixture({ failOpen: true });
    await f.page.goto('http://localhost:4199/?intake=1#token=synthetic&view=keep');
    await f.page.getByRole('heading', { name: 'We could not open your questionnaire' }).waitFor();
    assert.equal(new URL(f.page.url()).hash, '#token=synthetic&view=keep');
    f.options.failOpen = false;
    await f.page.getByRole('button', { name: 'Try again' }).click();
    await f.page.getByRole('heading', { name: 'Welcome', exact: true }).waitFor();
    assert.equal(new URL(f.page.url()).hash, '#view=keep');
    await f.page.reload();
    await f.page.getByRole('heading', { name: 'Welcome', exact: true }).waitFor();
    assert.equal(f.requests.at(-1).token, undefined);
    assert.deepEqual(f.errors, []);
    await f.page.close();
  });

  await t.test('conflict stops writes and keeps local answers visible', async () => {
    const f = await fixture({ failSave: 409 });
    await f.page.goto('http://localhost:4199/?intake=1');
    await f.page.getByRole('heading', { name: 'Welcome', exact: true }).waitFor();
    await f.page.getByRole('checkbox', { name: 'I allow my answers to be stored' }).check();
    await f.page.getByRole('heading', { name: 'Your saved answers changed elsewhere' }).waitFor();
    const count = f.requests.length;
    await f.page.getByLabel('Your relationship to the person you support').selectOption('Friend');
    await f.page.waitForTimeout(800);
    assert.equal(f.requests.length, count);
    assert.equal(await f.page.getByLabel('Your relationship to the person you support').inputValue(), 'Friend');
    assert.equal(await f.page.getByRole('button', { name: 'Reload saved version' }).count(), 1);
    await f.page.close();
  });

  await t.test('missing answers produce plain-language submission checks; Chinese layout fits', async () => {
    const entry = initial(); entry.intake.consentToStore = true;
    const f = await fixture({ entry }); const p = f.page;
    await p.goto('http://localhost:4199/?intake=1');
    await p.getByRole('heading', { name: 'Welcome', exact: true }).waitFor();
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByLabel('Care category').selectOption('5');
    await p.getByRole('button', { name: 'Nothing to add', exact: true }).click();
    for (let i = 0; i < 5; i++) await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByRole('button', { name: 'Submit to researcher' }).click();
    await p.getByRole('heading', { name: 'A few answers need attention' }).waitFor();
    assert.ok(!f.requests.some(r => r.action === 'submitIntake'));
    assert.equal(await p.getByRole('button', { name: /Add your relationship/ }).count(), 1);
    await p.getByRole('button', { name: /Add your relationship/ }).click();
    await p.getByLabel('Language', { exact: true }).selectOption('zh');
    await p.setViewportSize({ width: 320, height: 740 }); await fits(p);
    assert.match(await p.locator('h1').innerText(), /欢迎/);
    assert.deepEqual(f.errors, []);
    await p.close();
  });
});
