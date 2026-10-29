/* Tests for server/db.mjs. Runs against a temp-file SQLite so each test
 * run starts from a clean schema. We use dynamic `import()` after setting
 * VH_DB_PATH because ESM hoists `import` statements to the top of the
 * module — by the time the top-level `import '../server/db.mjs'`
 * statement runs, db.mjs has already read the env var and opened the
 * production database, which is the exact opposite of what we want. */

import { test, beforeEach, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const tmp = mkdtempSync(join(tmpdir(), 'vh-db-test-'));
const dbPath = join(tmp, 'test.db');
process.env.VH_DB_PATH = dbPath;
process.env.VH_NO_SEED = '1';

const dbModule = await import('../server/db.mjs');
const { db, queries, pruneAgentLog, canonicalUrlKey, normalizeDeadlineAt, gitRemoteKey } = dbModule;

/* Wipe the tables the prune tests touch so they don't see rows left by
 * earlier tests in the same run. `beforeEach` is per-test in node:test
 * (the `before` top-level hook runs only once before the whole file). */
beforeEach(() => {
  db.prepare('DELETE FROM agent_log').run();
});

after(() => {
  /* Close the DB connection so the WAL files release on Windows (otherwise
   * the temp dir cleanup can race with the open file handle and fail). */
  try { db.close(); } catch {}
  rmSync(tmp, { recursive: true, force: true });
});

test('pruneAgentLog drops rows older than the cutoff', () => {
  db.prepare("INSERT INTO agent_log (ts, lv, text, created_at) VALUES ('00:00:00', 'info', 'old', '2020-01-01 00:00:00')").run();
  db.prepare("INSERT INTO agent_log (ts, lv, text, created_at) VALUES ('00:00:00', 'info', 'new', datetime('now'))").run();
  const removed = queries.pruneAgentLog(30);
  assert.equal(removed, 1);
  const remaining = db.prepare("SELECT text FROM agent_log ORDER BY id").all().map((r) => r.text);
  assert.deepEqual(remaining, ['new']);
});

test('pruneAgentLog(0) is a no-op (opt-out)', () => {
  db.prepare("INSERT INTO agent_log (ts, lv, text, created_at) VALUES ('00:00:00', 'info', 'old', '2020-01-01 00:00:00')").run();
  const removed = queries.pruneAgentLog(0);
  assert.equal(removed, 0);
});

test('pruneAgentLog preserves rows with NULL created_at (pre-migration seed)', () => {
  db.prepare("INSERT INTO agent_log (ts, lv, text, created_at) VALUES ('00:00:00', 'info', 'pre-migration', NULL)").run();
  const removed = queries.pruneAgentLog(30);
  assert.equal(removed, 0);
  const still = db.prepare("SELECT text FROM agent_log WHERE text = 'pre-migration'").get();
  assert.ok(still);
});

test('can create and fetch a hack with derived fields', () => {
  const h = queries.createHack({ name: 'Test Hack', host: 'Tester', prize: '$1,000' });
  assert.ok(h.id);
  assert.equal(h.name, 'Test Hack');
  assert.equal(h.host, 'Tester');
  assert.deepEqual(h.tracks, []);
  assert.equal(h.hidden, false);
  const fetched = queries.allHacks().find((x) => x.id === h.id);
  assert.ok(fetched);
});

test('can create and fetch an entry with derived fields', () => {
  const e = queries.createEntry({ title: 'Submission', hack: 'LFH-044' });
  assert.ok(e.id);
  assert.equal(e.title, 'Submission');
  assert.equal(e.hack, 'LFH-044');
  assert.deepEqual(e.team, ['ila']);
  assert.deepEqual(e.tasks, []);
});

test('createEntry with existing_id upserts the same row (used by CSV import)', () => {
  const original = queries.createEntry({ title: 'First', progress: 10 });
  /* Re-create with the same id and a new title — INSERT OR REPLACE
   * should update the row, not error. */
  const updated = queries.createEntry({ title: 'Renamed', progress: 80, existing_id: original.id });
  assert.equal(updated.id, original.id, 'id should be preserved across upsert');
  assert.equal(updated.title, 'Renamed');
  assert.equal(updated.progress, 80);
  /* And there should be exactly one row, not two. */
  const all = queries.allEntries().filter((e) => e.id === original.id);
  assert.equal(all.length, 1);
});

test('toggleTask flips done flag and recomputes progress', () => {
  const e = queries.createEntry({ title: 'With tasks', tasks: [{ t: 'one', d: false }, { t: 'two', d: false }] });
  queries.toggleTask(e.id, 0);
  const updated = queries.allEntries().find((x) => x.id === e.id);
  assert.equal(updated.tasks[0].d, true);
  assert.equal(updated.progress, 50);
  queries.toggleTask(e.id, 1);
  const allDone = queries.allEntries().find((x) => x.id === e.id);
  assert.equal(allDone.progress, 100);
});

test('toggleTask returns null for out-of-range index', () => {
  const e = queries.createEntry({ title: 'Empty' });
  assert.equal(queries.toggleTask(e.id, 99), null);
});

test('canonicalUrlKey normalizes a URL to host/path/key', () => {
  assert.equal(canonicalUrlKey('https://github.com/Foo/Bar'), 'github.com/Foo/Bar');
  assert.equal(canonicalUrlKey('https://WWW.github.com/Foo/Bar/'), 'github.com/Foo/Bar');
  assert.equal(canonicalUrlKey('HTTPS://github.com/Foo/Bar'), 'github.com/Foo/Bar');
  /* Tracking junk is stripped. */
  assert.equal(canonicalUrlKey('https://x.com/foo?utm_source=tw&id=1'), 'x.com/foo?id=1');
  assert.equal(canonicalUrlKey('https://x.com/foo?b=2&a=1'), 'x.com/foo?a=1&b=2');
  /* Empty / bad input doesn't throw. */
  assert.equal(canonicalUrlKey(''), '');
  assert.equal(canonicalUrlKey(null), '');
});

test('gitRemoteKey normalizes ssh, https, and trailing .git', () => {
  assert.equal(gitRemoteKey('git@github.com:Foo/Bar.git'), 'github.com/Foo/Bar');
  assert.equal(gitRemoteKey('https://github.com/Foo/Bar.git'), 'github.com/Foo/Bar');
  assert.equal(gitRemoteKey('https://github.com/Foo/Bar'), 'github.com/Foo/Bar');
});

test('normalizeDeadlineAt parses common formats to ISO', () => {
  const iso = normalizeDeadlineAt('May 04 23:59 UTC', 2026);
  assert.ok(iso);
  assert.ok(iso.startsWith('2026-05-04T23:59'));
  /* TBA / em-dash / blank are all empty. */
  assert.equal(normalizeDeadlineAt(''), '');
  assert.equal(normalizeDeadlineAt('—'), '');
  assert.equal(normalizeDeadlineAt('TBA'), '');
  /* Tries to add the current year when none is given. */
  const withYear = normalizeDeadlineAt('May 04 23:59');
  assert.ok(withYear);
  const year = new Date().getFullYear();
  assert.ok(withYear.startsWith(String(year)));
});

test('prune keeps rows inside the retention window on the cutoff day', () => {
  db.prepare("INSERT INTO agent_log (ts, lv, text, created_at) VALUES ('00:00:00', 'info', 'inside window', datetime('now', '-30 days', '+60 seconds'))").run();
  db.prepare("INSERT INTO agent_log (ts, lv, text, created_at) VALUES ('00:00:00', 'info', 'outside window', datetime('now', '-30 days', '-60 seconds'))").run();
  const removed = queries.pruneAgentLog(30);
  assert.equal(removed, 1);
  assert.ok(db.prepare("SELECT id FROM agent_log WHERE text = 'inside window'").get());
  assert.ok(!db.prepare("SELECT id FROM agent_log WHERE text = 'outside window'").get());
});

test('a deleted default source is not reseeded on restart', () => {
  db.prepare("DELETE FROM sources WHERE url = 'genai-collective'").run();
  const count = execFileSync(process.execPath, ['--input-type=module', '-e',
    "const {db}=await import('./server/db.mjs'); console.log(db.prepare(\"SELECT count(*) AS n FROM sources WHERE url='genai-collective'\").get().n); db.close();",
  ], { cwd: new URL('..', import.meta.url), env: process.env, encoding: 'utf8', windowsHide: true }).trim();
  assert.equal(count, '0', 'a restart must not resurrect a source the user deleted');
});
