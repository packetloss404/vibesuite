import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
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
async function reload() {
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.page-title');
}
async function clickContaining(text, selector = 'button') {
  await page.waitForFunction((text, selector) => [...document.querySelectorAll(selector)]
    .some((el) => el.textContent.includes(text) && el.getClientRects().length), {}, text, selector);
  await page.evaluate((text, selector) => [...document.querySelectorAll(selector)]
    .find((el) => el.textContent.includes(text) && el.getClientRects().length).click(), text, selector);
}
async function clickInRow(rowText, buttonText) {
  await page.waitForFunction((rowText, buttonText) => [...document.querySelectorAll('tbody tr')]
    .some((tr) => tr.innerText.includes(rowText) && [...tr.querySelectorAll('button')]
      .some((b) => b.textContent.trim() === buttonText)), {}, rowText, buttonText);
  await page.evaluate((rowText, buttonText) => {
    const tr = [...document.querySelectorAll('tbody tr')].find((row) => row.innerText.includes(rowText)
      && [...row.querySelectorAll('button')].some((b) => b.textContent.trim() === buttonText));
    [...tr.querySelectorAll('button')].find((b) => b.textContent.trim() === buttonText).click();
  }, rowText, buttonText);
}
async function setValue(selector, value) {
  await page.waitForSelector(selector);
  await page.click(selector, { clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.type(selector, value);
}
async function waitModalGone() {
  await page.waitForFunction(() => !document.querySelector('.vh-modal'));
}
async function g(key) {
  await page.keyboard.press('g');
  await page.keyboard.press(key);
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

test('app switcher and keyboard shortcuts filter, reroute, and persist', async () => {
  await open('today');
  await g('c'); await expectTitle('Contests');
  await g('3'); await expectTitle('Repos');
  assert.equal(await page.$eval('.app-switcher [aria-pressed=true]', (el) => el.textContent), 'Vibetrack');

  await reload();
  assert.equal(await page.$eval('.app-switcher [aria-pressed=true]', (el) => el.textContent), 'Vibetrack');
  const labels = await page.$$eval('.sb-nav .sb-item', (els) => els.map((el) => el.textContent));
  assert.ok(labels.some((label) => label.includes('Repos')));
  assert.ok(!labels.some((label) => label.includes('Contests')), 'Vibetrack mode hides Vibehack modules');

  await g('2');
  assert.equal(await page.$eval('.app-switcher [aria-pressed=true]', (el) => el.textContent), 'Both');
  await g('t'); await expectTitle('Today');
  await g('e'); await expectTitle('Submissions');

  /* Shortcuts must never fire while the user is typing in a form control. */
  await clickText('+ new submission');
  await page.waitForSelector('.entry-form input[placeholder="Gradient Scout"]');
  await page.type('.entry-form input[placeholder="Gradient Scout"]', 'g c g t');
  await expectTitle('Submissions');
  assert.ok(await page.$('.entry-form'));
  await clickText('cancel', '.vh-modal button');
  await waitModalGone();
});

test('display settings persist theme, accent, and density across reloads', async () => {
  await open('today');
  await page.click('button.profile');
  await page.waitForSelector('#tweaks[data-open="true"]');
  await page.click('#tweaks [data-tw="theme"] .tw-opt[data-v="dark"]');
  await page.click('#tweaks [data-tw="accent"] .tw-opt[data-v="amber"]');
  await page.click('#tweaks [data-tw="density"] .tw-opt[data-v="compact"]');
  await page.click('#tw-close');
  const attrs = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    accent: document.documentElement.getAttribute('data-accent'),
    density: document.documentElement.getAttribute('data-density'),
  }));
  assert.deepEqual(attrs, { theme: 'dark', accent: 'amber', density: 'compact' });
  await reload();
  const persisted = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    accent: document.documentElement.getAttribute('data-accent'),
    density: document.documentElement.getAttribute('data-density'),
  }));
  assert.deepEqual(persisted, attrs);
  await page.evaluate(() => localStorage.removeItem('vh:tweaks'));
  await reload();
});

test('notification bell lists read and unread items, marks them read, and deletes', async () => {
  queries.appendNotification({ kind: 'submission_soon', title: 'Bell item one', body: 'first', link: '#entries', source_id: 'browser-1' });
  queries.appendNotification({ kind: 'worker_error', title: 'Bell item two', body: 'second', link: '#admin', source_id: 'browser-2' });
  await open('today');
  assert.match(await page.$eval('button[aria-label="Notifications"]', (el) => el.textContent), /2/);
  await page.click('button[aria-label="Notifications"]');
  await page.waitForSelector('[role="dialog"][aria-label="Notifications"]');
  await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.innerText.includes('Bell item one'));
  assert.ok((await page.$eval('[role="dialog"]', (el) => el.innerText)).includes('Bell item two'));

  await clickContaining('Bell item one', '[role="dialog"] button');
  await expectTitle('Submissions');
  await page.click('button[aria-label="Notifications"]');
  await page.waitForSelector('[role="dialog"][aria-label="Notifications"]');
  await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.innerText.includes('Bell item one'));
  /* A read item must stay in the bell: the default list is read + unread. */
  assert.ok((await page.$eval('[role="dialog"]', (el) => el.innerText)).includes('Bell item two'));
  assert.match(await page.$eval('button[aria-label="Notifications"]', (el) => el.textContent), /1/);

  await clickText('mark all read', '[role="dialog"] button');
  await page.waitForFunction(() => ![...document.querySelectorAll('[role="dialog"] button')].some((b) => b.textContent.includes('mark all read')));
  assert.equal(await page.$$eval('[role="dialog"] button[aria-label="Delete notification"]', (els) => els.length), 2);
  assert.doesNotMatch(await page.$eval('button[aria-label="Notifications"]', (el) => el.textContent), /\d/);

  await page.click('[role="dialog"] button[aria-label="Delete notification"]');
  await page.waitForFunction(() => document.querySelectorAll('[role="dialog"] button[aria-label="Delete notification"]').length === 1);
});

test('contest create/edit persists teammates and registration, then deletes', async () => {
  await open('contests');
  await clickText('+ new hackathon');
  await page.waitForSelector('.vh-modal');
  await page.type('.vh-modal input[placeholder="Hackathon name"]', 'Browser Contest');
  await page.type('.vh-modal input[type="number"]', '3');
  await clickText('create event', '.vh-modal button');
  await waitModalGone();
  let hack = queries.allHacks().find((h) => h.name === 'Browser Contest');
  assert.ok(hack);
  assert.equal(hack.teammates, 3);

  await clickInRow('Browser Contest', 'edit');
  await page.waitForSelector('.vh-modal');
  await setValue('.vh-modal input[type="number"]', '5');
  await clickText('save changes', '.vh-modal button');
  await waitModalGone();
  hack = queries.allHacks().find((h) => h.name === 'Browser Contest');
  assert.equal(hack.teammates, 5, 'the edit form persists teammates');

  await page.select('select[aria-label="Registration status for Browser Contest"]', 'registered');
  await page.waitForFunction(() => window.HACKS?.find((h) => h.name === 'Browser Contest')?.registration_status === 'registered');
  assert.equal(queries.allHacks().find((h) => h.name === 'Browser Contest').registered, true);

  await clickInRow('Browser Contest', '×');
  await page.waitForSelector('.vh-modal');
  await clickText('delete', '.vh-modal button');
  await waitModalGone();
  assert.ok(!queries.allHacks().some((h) => h.name === 'Browser Contest'));
});

test('submission create, task toggle, duplicate guard, repo link, and CSV work', async () => {
  queries.scanRepos([{
    localPath: '/tmp/browser-demo', folder: 'demo', branch: 'main',
    lastHash: 'abc123', lastTime: Date.now(), lastMsg: 'seed', remote: 'https://github.com/acme/demo',
  }]);
  const hack = queries.createHack({ name: 'Duplicate Contest' });

  await open('entries');
  await clickText('+ new submission');
  await page.waitForSelector('.entry-form input[placeholder="Gradient Scout"]');
  await page.type('.entry-form input[placeholder="Gradient Scout"]', 'Browser Entry');
  await setValue('.entry-form input[placeholder="https://github.com/..."]', 'https://github.com/acme/demo');
  await page.type('.entry-form textarea[placeholder*="Pick track"]', 'one\ntwo');
  await page.type('.entry-form input[placeholder="ila, m.lin, d.okon"]', 'ana, bo');
  await clickText('create submission');
  await waitModalGone();
  let entry = queries.allEntries().find((e) => e.title === 'Browser Entry');
  assert.ok(entry);
  assert.equal(entry.repo_url, 'https://github.com/acme/demo');
  assert.deepEqual(entry.team, ['ana', 'bo']);
  assert.equal(entry.tasks.length, 2);

  await open('entries');
  await clickContaining('acme/demo', 'button');
  await expectTitle('Repos');
  await page.waitForFunction(() => document.querySelector('.page')?.innerText.includes('acme/demo')
    && document.querySelector('.page')?.innerText.includes('Browser Entry'));

  await open('entries');
  await clickInRow('Browser Entry', 'open · 0/2');
  await page.waitForSelector('.page input[type="checkbox"]');
  await page.click('.page input[type="checkbox"]');
  await page.waitForFunction(() => window.ENTRIES?.find((e) => e.title === 'Browser Entry')?.progress === 50);
  assert.equal(queries.allEntries().find((e) => e.title === 'Browser Entry').progress, 50);

  /* Duplicate contest link: the composer opens the existing submission. */
  await clickText('+ new submission');
  await page.waitForSelector('.entry-form input[placeholder="Gradient Scout"]');
  await page.type('.entry-form input[placeholder="Gradient Scout"]', 'First linked');
  await setValue('.entry-form input[placeholder="LFH-044"]', hack.code);
  await clickText('create submission');
  await waitModalGone();
  await clickText('+ new submission');
  await page.waitForSelector('.entry-form input[placeholder="Gradient Scout"]');
  await page.type('.entry-form input[placeholder="Gradient Scout"]', 'Second duplicate');
  await setValue('.entry-form input[placeholder="LFH-044"]', hack.code);
  await clickText('create submission');
  await waitModalGone();
  assert.equal(queries.allEntries().filter((e) => e.hack === hack.code).length, 1);
  assert.ok(!queries.allEntries().some((e) => e.title === 'Second duplicate'));

  const csvPath = join(temp, 'import.csv');
  writeFileSync(csvPath, 'title,project,stage,progress,team,tasks\r\nBrowser CSV,browser-csv,Building,10,ana|bo,[x] one|two\r\n');
  const fileInput = await page.$('input[type="file"]');
  await fileInput.uploadFile(csvPath);
  await page.waitForFunction(() => document.getElementById('vh-toasts')?.innerText.includes('CSV import'));
  const imported = queries.allEntries().find((e) => e.title === 'Browser CSV');
  assert.ok(imported);
  assert.deepEqual(imported.team, ['ana', 'bo']);
  assert.equal(imported.tasks[0].d, true);

  const exportRequest = page.waitForRequest((request) => request.url().includes('/api/entries/export.csv'));
  await clickText('export CSV');
  assert.match((await exportRequest).url(), /includeSubmitted=1/);
});

test('repo scan, tracking fields, checklist, removal, and rescan work', async () => {
  const repoPath = join(temp, 'browser-repo');
  mkdirSync(repoPath, { recursive: true });
  writeFileSync(join(repoPath, 'README.md'), '# browser repo\n');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repoPath });
  execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=T', 'add', '.'], { cwd: repoPath });
  execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=T', 'commit', '-q', '-m', 'initial'], { cwd: repoPath });

  await open('repos');
  await clickText('scan now');
  await page.waitForFunction((path) => window.REPOS?.some((repo) => repo.local_path === path), {}, repoPath);
  const repo = queries.allRepos().find((row) => row.local_path === repoPath);
  assert.ok(repo);

  await clickInRow('browser-repo', 'open · 0/0');
  await clickText('edit', '.page button');
  await page.waitForSelector('.vh-modal');
  await page.select('.vh-modal select', 'blocked');
  await setValue('.vh-modal input[placeholder="e.g. waiting on review"]', 'blocked in browser');
  await page.type('.vh-modal textarea[placeholder*="Wire up API"]', 'one\ntwo');
  await clickText('save repo', '.vh-modal button');
  await waitModalGone();
  const saved = queries.allRepos().find((row) => row.id === repo.id);
  assert.equal(saved.status, 'blocked');
  assert.equal(saved.status_text, 'blocked in browser');
  assert.equal(saved.todos.length, 2);

  /* The row stays expanded after saving, so its checklist is already visible. */
  await page.click('.page input[type="checkbox"]');
  await page.waitForFunction(() => window.REPOS?.find((repo) => repo.name === 'browser-repo')?.progress === 50);

  await clickInRow('browser-repo', 'remove');
  await page.waitForSelector('.vh-modal');
  await clickText('remove', '.vh-modal button');
  await waitModalGone();
  assert.ok(!queries.allRepos().some((row) => row.id === repo.id));

  await clickText('scan now');
  await page.waitForFunction((path) => window.REPOS?.some((repo) => repo.local_path === path), {}, repoPath);
});

test('admin source rules, hide-meetups, agents, and log tabs work', async () => {
  queries.createHack({ name: 'Noisy Meetup', host: 'AI Tinkerers SF' });
  queries.appendLog({ lv: 'info', text: 'browser admin log line' });
  await open('admin');
  await expectTitle('Admin');

  await clickText('+ add source');
  await page.waitForSelector('.vh-modal');
  await setValue('.vh-modal input[placeholder*="genai-collective"]', 'browser-source');
  await setValue('.vh-modal input[placeholder="Friendly name"]', 'Browser Source');
  await clickText('add rule', '.vh-modal button');
  await waitModalGone();
  assert.ok(queries.allSources().some((source) => source.url === 'browser-source'));

  await clickInRow('Browser Source', 'bots ignore');
  await page.waitForFunction(() => window.SOURCES?.find((source) => source.url === 'browser-source')?.enabled === false);
  assert.equal(queries.allSources().find((source) => source.url === 'browser-source').enabled, false);

  await clickInRow('Browser Source', '×');
  await page.waitForSelector('.vh-modal');
  await clickText('delete', '.vh-modal button');
  await waitModalGone();
  assert.ok(!queries.allSources().some((source) => source.url === 'browser-source'));

  await clickText('hide all meetups');
  await page.waitForFunction(() => window.HACKS?.find((hack) => hack.name === 'Noisy Meetup')?.hidden === true);
  assert.equal(queries.allHacks().find((hack) => hack.name === 'Noisy Meetup').hidden, true);

  await clickText('Agents');
  await page.waitForSelector('[data-admin-id="hackathons"]');
  await clickText('Admin log');
  await page.waitForFunction(() => document.querySelector('.log')?.innerText.includes('browser admin log line'));
});

test('search, the New menu, and mobile layouts work on every screen', async () => {
  queries.createHack({ name: 'Searchable Summit', host: 'Search Host' });
  await open('contests');
  await page.click('.hd-search');
  await page.waitForSelector('[role="dialog"][aria-label="Search submissions and contests"]');
  await page.type('input[aria-label="Search submissions and contests"]', 'Searchable');
  await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.innerText.includes('Searchable Summit'));
  await clickContaining('Searchable Summit', '[role="dialog"] button');
  await expectTitle('Contests');

  await clickText('+ New');
  await clickText('Import URL', '[role="menuitem"]');
  await expectTitle('Submissions');
  await page.waitForSelector('.entry-form');
  await clickText('cancel', '.vh-modal button');
  await waitModalGone();

  await page.setViewport({ width: 390, height: 844 });
  for (const [route, title] of [['today', 'Today'], ['contests', 'Contests'], ['entries', 'Submissions'], ['repos', 'Repos'], ['admin', 'Admin']]) {
    await open(route); await expectTitle(title);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${route} overflows at 390px`);
  }
  await page.setViewport({ width: 1440, height: 1000 });
});
