import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const temp = mkdtempSync(join(tmpdir(), 'vibesuite-workflows-'));
process.env.VH_DB_PATH = join(temp, 'test.db');
process.env.VH_NO_SEED = '1';
process.env.VH_WORKERS = 'off';
process.env.DEVPOST_REQUEST_DELAY_MS = '0';
process.env.DEVPOST_MAX_PAGES = '1';
process.env.VIBESUITE_AUTH_USER = '';
process.env.VIBESUITE_AUTH_PASSWORD = '';
const { app } = await import('../server/index.mjs');
const { db, queries } = await import('../server/db.mjs');
const { runOne, status, workers } = await import('../server/workers/index.mjs');
const { checkSoonRules } = await import('../server/notifications.mjs');
const originalFetch = globalThis.fetch;
test.beforeEach(() => {
  globalThis.fetch = originalFetch;
  for (const table of ['entries', 'hacks', 'sources', 'repos', 'notifications', 'agent_log']) db.prepare(`DELETE FROM ${table}`).run();
});
test.after(() => { globalThis.fetch = originalFetch; db.close(); rmSync(temp, { recursive: true, force: true }); });
const jsonRequest = async (path, method, body) => {
  const response = await app.request(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.ok(response.ok, await response.clone().text());
  return response.json();
};

test('HTTP export/import preserves every entry field, links, tasks, dates, and identity', async () => {
  const hack = queries.createHack({ name: 'Round trip', sourceUrl: 'https://example.com/contest' });
  const created = await jsonRequest('/api/entries', 'POST', {
    title: 'Complete specimen', hack: hack.code, hackId: hack.id, project: 'specimen', tagline: 'A useful entry',
    contestName: 'Round trip', contestHost: 'Host', contestUrl: 'https://example.com/contest',
    contestDeadline: '2030-09-06T18:30:00.000Z', contestPrize: '$50,000',
    repoUrl: 'https://github.com/test/project', demoUrl: 'https://example.com/demo',
    stage: 'Building', progress: 50, deadline: '2030-09-05T10:15:00.000Z', risk: 'high',
    team: ['Alice', 'Bob'], tasks: [{ t: 'Build', d: true }, { t: 'Ship', d: false }], notes: 'Keep all metadata',
  });
  const before = queries.allEntries()[0];
  const csv = await (await app.request('/api/entries/export.csv')).text();
  for (let repeat = 0; repeat < 2; repeat++) {
    const response = await app.request('/api/entries/import', { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: csv });
    const result = await response.json();
    assert.equal(result.updated, 1); assert.equal(result.created, 0); assert.equal(result.failed, 0);
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(queries.allEntries(), [before]);
  }
  assert.equal(before.id, created.id);
  // A fresh import must also retain the exported metadata and relation.
  queries.deleteEntry(created.id);
  await app.request('/api/entries/import', { method: 'POST', body: csv });
  const fresh = queries.allEntries()[0];
  assert.deepEqual({ ...fresh, id: before.id }, before);
  // Older exports without canonical link/date columns still resolve their contest.
  const legacyCsv = `title,hack,contest_url,contest_deadline\r\nLegacy entry,${hack.code},https://example.com/contest,2030-09-06T18:30:00.000Z\r\n`;
  await app.request('/api/entries/import', { method: 'POST', body: legacyCsv });
  const legacy = queries.allEntries().find((entry) => entry.title === 'Legacy entry');
  assert.equal(legacy.hack_id, hack.id);
  assert.equal(legacy.contest_deadline_at, '2030-09-06T18:30:00.000Z');
});

test('precise timestamps survive registration, unchanged form saves, and process restart', async () => {
  const hack = queries.createHack({ name: 'Exact times', starts: 'Sep 04', ends: 'Sep 05', due: 'Sep 05' });
  const exact = ['2025-09-04T10:30:00.000Z', '2025-09-05T13:45:00.000Z', '2025-09-05T12:15:00.000Z'];
  db.prepare('UPDATE hacks SET starts_at=?, ends_at=?, due_at=? WHERE id=?').run(...exact, hack.id);
  await jsonRequest(`/api/hacks/${hack.id}/registration`, 'PATCH', { registrationStatus: 'registered' });
  await jsonRequest(`/api/hacks/${hack.id}`, 'PATCH', { starts: hack.starts, ends: hack.ends, due: hack.due, name: 'Renamed' });
  execFileSync(process.execPath, ['--input-type=module', '-e', "const {db}=await import('./server/db.mjs'); db.close();"], { cwd: new URL('..', import.meta.url), env: process.env, windowsHide: true });
  const row = queries.allHacks()[0];
  assert.deepEqual([row.starts_at, row.ends_at, row.due_at], exact);
  const edited = await jsonRequest(`/api/hacks/${hack.id}`, 'PATCH', { starts: '2031-02-02T09:00:00Z' });
  assert.equal(edited.starts_at, '2031-02-02T09:00:00.000Z');
  assert.equal(edited.ends_at, exact[1]);
});

test('contest-only deadlines flow from submission creation into attention and reminders', async () => {
  const due = new Date(Date.now() + 24 * 3600000).toISOString();
  const created = await jsonRequest('/api/entries', 'POST', { title: 'Contest only', contestDeadline: due });
  let attention = await (await app.request('/api/attention')).json();
  assert.ok(attention.items.some((i) => i.recordId === created.id && i.dueAt === due));
  assert.equal(queries.allNotifications().filter((n) => n.kind === 'submission_soon').length, 1);
  checkSoonRules();
  assert.equal(queries.allNotifications().filter((n) => n.kind === 'submission_soon').length, 1);
  const revised = new Date(Date.now() + 36 * 3600000).toISOString();
  await jsonRequest(`/api/entries/${created.id}`, 'PATCH', { contestDeadline: revised, deadline: revised });
  assert.equal(queries.allNotifications().filter((n) => n.kind === 'submission_soon').length, 2, 'same instant is deduped; rescheduling has its own reminder');
  await jsonRequest(`/api/entries/${created.id}`, 'PATCH', { stage: 'Submitted' });
  attention = await (await app.request('/api/attention')).json();
  assert.equal(attention.items.filter((i) => i.recordId === created.id).length, 0);
});

test('Devpost imports open period-only contests, reports failures, and recovers', async () => {
  const upstream = () => Promise.resolve(new Response(JSON.stringify({ hackathons: [{ title: 'Future Hack', url: 'https://future.devpost.com', open_state: 'open', submission_period_dates: 'Sep 05 - 07, 2030' }] }), { headers: { 'content-type': 'application/json' } }));
  globalThis.fetch = upstream;
  await runOne('hackathons');
  const hack = queries.allHacks()[0];
  assert.equal(hack.status, 'open');
  assert.match(hack.ends_at, /^2030-09-0[78]T/);
  globalThis.fetch = async () => { throw new Error('simulated upstream offline'); };
  const failure = await app.request('/api/workers/hackathons/run', { method: 'POST' });
  assert.equal(failure.ok, false);
  assert.equal((await failure.json()).ok, false);
  assert.equal(status().find((s) => s.name === 'hackathons').state, 'error');
  assert.match(status().find((s) => s.name === 'hackathons').lastError, /offline/);
  globalThis.fetch = upstream;
  await runOne('hackathons');
  assert.equal(status().find((s) => s.name === 'hackathons').state, 'idle');
  assert.equal(status().find((s) => s.name === 'hackathons').lastError, null);
});

test('Luma repeated scans retain description-based classification and manual visibility', async () => {
  queries.addSource({ kind: 'luma', url: 'test-calendar' });
  const events = [
    { api_id: 'evt-description', name: 'Build Together', description: 'An online hackathon' },
    { api_id: 'evt-manual', name: 'AI Hackathon', description: 'An online hackathon' },
  ].map((e) => ({ ...e, start_at: '2030-09-04T10:30:00Z', end_at: '2030-09-05T18:30:00Z' }));
  globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes('/url?')
    ? { kind: 'calendar', data: { calendar: { api_id: 'cal-test', name: 'Test' } } }
    : { entries: events.map((event) => ({ event })) }), { headers: { 'content-type': 'application/json' } });
  await runOne('luma');
  const manual = queries.allHacks().find((h) => h.name === 'AI Hackathon');
  await jsonRequest(`/api/hacks/${manual.id}`, 'PATCH', { hidden: true });
  await runOne('luma'); await runOne('luma');
  assert.equal(queries.allHacks().find((h) => h.name === 'Build Together').hidden, false);
  assert.equal(queries.allHacks().find((h) => h.id === manual.id).hidden, true);
  await jsonRequest(`/api/hacks/${manual.id}`, 'PATCH', { hidden: false });
  await runOne('luma');
  assert.equal(queries.allHacks().find((h) => h.id === manual.id).hidden, false);
});

test('Luma survives partner events without provider ids and external URLs', async () => {
  queries.addSource({ kind: 'luma', url: 'external-calendar' });
  const entries = [
    { api_id: 'entry-normal', event: { api_id: 'evt-normal', name: 'Normal AI Hackathon', description: 'An online hackathon', start_at: '2030-09-04T10:30:00Z', end_at: '2030-09-05T18:30:00Z', url: 'normal-event' } },
    { api_id: 'entry-external', event: { name: 'External Buildathon', description: 'An online hackathon', start_at: '2030-09-06T10:30:00Z', end_at: '2030-09-07T18:30:00Z', url: 'https://partiful.com/e/abc' } },
    { api_id: 'entry-unknown', event: { name: 'Unknown Source Buildathon', description: 'An online hackathon', start_at: '2030-09-08T10:30:00Z', end_at: '2030-09-09T18:30:00Z', url: 'unknown-event' } },
    { api_id: '', event: { name: 'No Id Hackathon', description: 'An online hackathon', start_at: '2030-09-10T10:30:00Z', end_at: '2030-09-11T18:30:00Z', url: 'no-id' } },
  ];
  globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes('/url?')
    ? { kind: 'calendar', data: { calendar: { api_id: 'cal-external', name: 'External' } } }
    : { entries }), { headers: { 'content-type': 'application/json' } });
  const result = await runOne('luma');
  const hacks = queries.allHacks();
  assert.equal(result.failures, 0, 'partner metadata must not fail the source');
  assert.equal(result.skipped, 1, 'an event with no id at either level is skipped');
  assert.ok(hacks.some((h) => h.name === 'Normal AI Hackathon'));
  assert.equal(hacks.find((h) => h.name === 'External Buildathon').source_url, 'https://partiful.com/e/abc');
  assert.ok(hacks.some((h) => h.name === 'Unknown Source Buildathon'));
  assert.ok(!hacks.some((h) => h.name === 'No Id Hackathon'));
  const source = queries.allSources().find((row) => row.url === 'external-calendar');
  assert.equal(source.consecutive_failures, 0);
  assert.equal(source.last_error, '');
});

test('worker coordinator rejects nested and counted failures and prevents overlap', async () => {
  const previous = workers.headless;
  try {
    workers.headless = { run: async () => ({ lablab: { error: 'provider unavailable' } }) };
    await assert.rejects(runOne('headless'), /provider unavailable/);
    workers.headless = { run: async () => ({ failures: 2 }) };
    await assert.rejects(runOne('headless'), /2 source scan/);
    let finish;
    workers.headless = { run: () => new Promise((r) => { finish = r; }) };
    const first = runOne('headless');
    await Promise.resolve();
    assert.equal((await runOne('headless')).skipped, true);
    finish({ added: 1 }); await first;
  } finally { workers.headless = previous; }
});

test('notification listing defaults to read + unread and honours includeRead=0', async () => {
  const due = new Date(Date.now() + 3600e3).toISOString();
  const entry = await jsonRequest('/api/entries', 'POST', { title: 'Notify me', deadline: due });
  const note = queries.allNotifications().find((n) => n.kind === 'submission_soon');
  assert.ok(note, 'creating a submission inside 48h fires a reminder');
  assert.equal(note.link, `#entries/${encodeURIComponent(entry.id)}`);
  await jsonRequest(`/api/notifications/${note.id}/read`, 'POST');
  const all = await (await app.request('/api/notifications')).json();
  assert.ok(all.items.some((n) => n.id === note.id), 'read items stay in the default list');
  assert.equal(all.unread, 0);
  const unreadOnly = await (await app.request('/api/notifications?includeRead=0')).json();
  assert.ok(!unreadOnly.items.some((n) => n.id === note.id), 'includeRead=0 is the unread-only view');
});

test('contest teammates survive create and edit', async () => {
  const created = await jsonRequest('/api/hacks', 'POST', { name: 'Team event', teammates: 4 });
  assert.equal(created.teammates, 4);
  const edited = await jsonRequest(`/api/hacks/${created.id}`, 'PATCH', { teammates: 6 });
  assert.equal(edited.teammates, 6);
});

test('an empty hackId on edit keeps a code-derived contest link', async () => {
  const hack = queries.createHack({ name: 'Relink target' });
  const entry = await jsonRequest('/api/entries', 'POST', { title: 'Relink entry', hack: hack.code });
  assert.equal(entry.hack_id, hack.id);
  const renamed = await jsonRequest(`/api/entries/${entry.id}`, 'PATCH', { title: 'Relink entry 2', hack: hack.code, hackId: '' });
  assert.equal(renamed.hack_id, hack.id, 'an empty form field must not unlink a resolvable contest code');
  const unlinked = await jsonRequest(`/api/entries/${entry.id}`, 'PATCH', { hack: '', hackId: '' });
  assert.equal(unlinked.hack_id, '', 'clearing the contest code still unlinks the entry');
});
