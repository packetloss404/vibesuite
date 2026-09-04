import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer';
import { serve } from '@hono/node-server';

const temp = mkdtempSync(join(tmpdir(), 'vibesuite-browser-'));
process.env.VH_DB_PATH = join(temp, 'test.db');
process.env.VH_NO_SEED = '1';
process.env.VH_WORKERS = 'off';
process.env.VIBETRACK_SCAN = temp;
process.env.VIBESUITE_AUTH_USER = '';
process.env.VIBESUITE_AUTH_PASSWORD = '';
const { app } = await import('../server/index.mjs');
const { db, queries } = await import('../server/db.mjs');
const { workers } = await import('../server/workers/index.mjs');
let server, browser, page, base;
let navigation = 0;
const errors = [], remoteRequests = [];

test.before(async () => {
  server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const candidates = [process.env.PUPPETEER_EXECUTABLE_PATH, await puppeteer.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium', '/usr/bin/google-chrome'];
  const executablePath = candidates.find((path) => path && existsSync(path));
  if (!executablePath) throw new Error('Install the Puppeteer browser or set PUPPETEER_EXECUTABLE_PATH to run browser tests');
  browser = await puppeteer.launch({ headless: true, executablePath });
  page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    if (request.url().startsWith(base) || request.url().startsWith('data:')) request.continue();
    else { remoteRequests.push(request.url()); request.abort(); }
  });
});
test.beforeEach(async () => {
  errors.length = 0; remoteRequests.length = 0;
  for (const table of ['entries', 'hacks', 'repos', 'sources', 'notifications', 'agent_log']) db.prepare(`DELETE FROM ${table}`).run();
  await page.setViewport({ width: 1440, height: 1000 });
  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
});
test.afterEach(() => { assert.deepEqual(errors, []); assert.deepEqual(remoteRequests, [], 'the application must work without any remote assets'); });
test.after(async () => {
  await browser?.close();
  if (server) { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
  db.close(); rmSync(temp, { recursive: true, force: true });
});

async function open(route = 'today') {
  await page.goto(`${base}/?browser-test=${++navigation}#${route}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.page-title');
}
async function clickText(text, selector = 'button') {
  await page.waitForFunction((text, selector) => [...document.querySelectorAll(selector)].some((el) => el.textContent.trim() === text && el.getClientRects().length), {}, text, selector);
  await page.evaluate((text, selector) => [...document.querySelectorAll(selector)].find((el) => el.textContent.trim() === text && el.getClientRects().length).click(), text, selector);
}
async function expectTitle(title) {
  await page.waitForFunction((title) => document.querySelector('.page-title')?.textContent === title, {}, title);
}

test('local production assets render all routes without CDN or browser compilation', async () => {
  for (const [route, title] of [['today', 'Today'], ['contests', 'Contests'], ['entries', 'Submissions'], ['repos', 'Repos'], ['admin', 'Admin']]) {
    await open(route); await expectTitle(title);
  }
  const scripts = await page.$$eval('script', (els) => els.map((el) => ({ src: el.src, type: el.type })));
  assert.equal(scripts.length, 1); assert.equal(scripts[0].type, 'module');
  assert.match(scripts[0].src, /\/assets\/main-[\w-]+\.js$/);
  assert.equal(await page.evaluate(() => typeof window.Babel), 'undefined');
  for (const path of ['/server/index.mjs', '/src/app.jsx', '/shared/attention.mjs', '/package.json', '/.env', '/backups/test.db']) {
    assert.equal((await fetch(base + path)).status, 404);
  }
});

test('cross-app New submission opens and saves, and New contest works in the other mode', async () => {
  await open('entries');
  await clickText('Vibetrack', '.app-switcher button'); await expectTitle('Repos');
  await clickText('+ New'); await clickText('New submission', '[role=menuitem]');
  await expectTitle('Submissions');
  await page.waitForSelector('.entry-form input[placeholder="Gradient Scout"]');
  await page.type('.entry-form input[placeholder="Gradient Scout"]', 'Created across apps');
  await clickText('create submission');
  await page.waitForFunction(() => !document.querySelector('.entry-form'));
  assert.equal(queries.allEntries()[0].title, 'Created across apps');
  assert.equal(await page.$eval('.app-switcher [aria-pressed=true]', (el) => el.textContent), 'Both');
  await clickText('Vibetrack', '.app-switcher button');
  await clickText('+ New'); await clickText('New contest', '[role=menuitem]');
  await expectTitle('Contests');
  await page.waitForSelector('.vh-modal');
  assert.match(await page.$eval('.vh-modal', (el) => el.innerText), /New hackathon/);
  await clickText('cancel', '.vh-modal button');
  await clickText('Vibehack', '.app-switcher button');
  await clickText('+ New'); await clickText('Scan repos', '[role=menuitem]');
  await expectTitle('Repos');
  await page.waitForFunction(() => document.getElementById('vh-toasts')?.innerText.includes('Scan complete'));
  await clickText('+ New'); await clickText('Add source', '[role=menuitem]');
  await expectTitle('Admin'); await page.waitForSelector('.vh-modal');
});

test('attention includes contest-only deadlines, overdue work, blockers, missing links and failed sources', async () => {
  const due = queries.createEntry({ title: 'Contest tomorrow', contestDeadline: new Date(Date.now() + 24 * 3600000).toISOString() });
  const overdue = queries.createEntry({ title: 'Overdue build', stage: 'Building', deadline: new Date(Date.now() - 3600000).toISOString(), tasks: [{ t: 'Ship', d: false }] });
  queries.scanRepos([{ localPath: '/review/repo', folder: 'Blocked project' }]);
  const repo = queries.allRepos()[0]; queries.updateRepo(repo.id, { status: 'blocked', statusText: 'Waiting on API credentials' });
  const source = queries.addSource({ kind: 'devpost', url: 'https://devpost.com/hackathons', label: 'Failed discovery source' });
  db.prepare('UPDATE sources SET consecutive_failures=1, last_error=? WHERE id=?').run('HTTP 503', source.id);
  await open();
  await page.waitForSelector('[data-attention-id]');
  const content = await page.$eval('.attention', (el) => el.innerText);
  for (const text of ['Contest tomorrow', 'Overdue build', 'Waiting on API credentials', 'Failed discovery source', 'Add repository and demo links']) assert.ok(content.includes(text), text);
  assert.ok((await page.$$eval('section.attention li', (els) => els.map((el) => el.innerText)))[0].includes('Overdue build'));
  await clickText('Blocked 1', '.attention-filters button');
  assert.equal(await page.$$eval('section.attention li', (els) => els.length), 1);
  assert.ok((await page.$eval('.attention', (el) => el.innerText)).includes('Waiting on API credentials'));
  await clickText('All 5', '.attention-filters button');
  assert.equal(await page.$$eval('section.attention li', (els) => els.length), 5);
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.sec')].some((el) => el.textContent.includes('Submissions due in 7 days') && el.textContent.includes('Contest tomorrow'))));
  await page.click('.attention [aria-label="Open submission: Contest tomorrow"]');
  await expectTitle('Submissions');
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'edit'));
  await open();
  await page.click('.attention [aria-label="Review blocker: Blocked project"]'); await expectTitle('Repos');
  await page.waitForFunction(() => document.querySelector('.page')?.innerText.includes('Waiting on API credentials'));
  await open();
  await page.click('.attention [aria-label="Review source: Failed discovery source"]'); await expectTitle('Admin');
  await page.waitForSelector(`[data-admin-id="${source.id}"].attention-target`);
  await open();
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForSelector('[data-attention-id]');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  mkdirSync('test-results', { recursive: true });
  await page.screenshot({ path: 'test-results/attention-mobile.png', fullPage: true });
  await page.setViewport({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/attention-desktop.png', fullPage: true });
  assert.equal(due.stage, 'Idea'); assert.equal(overdue.stage, 'Building');
});

test('worker failure is visible in the run feedback and attention, rather than success', async () => {
  const previous = workers.devpost;
  try {
    workers.devpost = { run: async () => ({ error: 'Simulated scan failure' }) };
    await open('admin'); await clickText('Agents');
    await page.waitForSelector('[data-admin-id="hackathons"] button');
    await page.click('[data-admin-id="hackathons"] button');
    await page.waitForFunction(() => document.getElementById('vh-toasts')?.innerText.includes('Simulated scan failure'));
    await open();
    await page.waitForFunction(() => document.querySelector('.attention')?.innerText.includes('Simulated scan failure'));
  } finally { workers.devpost = previous; }
});
