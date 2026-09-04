import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupDatabase, restoreDatabase, verifyDatabase } from '../server/storage.mjs';
import Database from 'better-sqlite3';

const temp = mkdtempSync(join(tmpdir(), 'vibesuite-recovery-'));
process.env.VH_DB_PATH = join(temp, 'live.db');
process.env.VH_NO_SEED = '1';
const { db, queries } = await import('../server/db.mjs');
test.after(() => { db.close(); rmSync(temp, { recursive: true, force: true }); });

test('live WAL backup restores all tables and linked records into a verified fresh database', async () => {
  db.pragma('wal_autocheckpoint = 0');
  const hack = queries.createHack({ name: 'Back me up' });
  queries.createEntry({ title: 'Linked entry', hack: hack.code, repoUrl: 'https://github.com/owner/repo', notes: 'Precious notes' });
  queries.scanRepos([{ localPath: '/example/repo', folder: 'repo', remote: 'https://github.com/owner/repo' }]);
  assert.ok(existsSync(`${process.env.VH_DB_PATH}-wal`));
  const backup = await backupDatabase(process.env.VH_DB_PATH, { directory: join(temp, 'backups') });
  const portable = new Database(backup.path, { readonly: true });
  try { assert.equal(portable.pragma('journal_mode', { simple: true }), 'delete'); } finally { portable.close(); }
  assert.equal(existsSync(`${backup.path}-wal`), false);
  assert.equal(existsSync(`${backup.path}-shm`), false);
  queries.createEntry({ title: 'After backup' });
  const restored = await restoreDatabase(backup.path, join(temp, 'restored.db'));
  assert.deepEqual(restored.tables, backup.tables);
  assert.equal(restored.integrity, 'ok');
  const copy = new Database(restored.path, { readonly: true });
  try {
    const entry = copy.prepare('SELECT * FROM entries').get();
    assert.equal(entry.hack_id, hack.id); assert.equal(entry.notes, 'Precious notes');
    assert.equal(entry.repo_url, 'https://github.com/owner/repo');
    assert.equal(copy.prepare('SELECT count(*) AS n FROM entries').get().n, 1);
  } finally { copy.close(); }
  await assert.rejects(restoreDatabase(backup.path, restored.path), /already exists/);
  await assert.rejects(restoreDatabase(backup.path, process.env.VH_DB_PATH), /already exists/);
  assert.equal(verifyDatabase(process.env.VH_DB_PATH).tables.entries, 2);
});

test('corrupt backups and checksum mismatches never publish a restored file', async () => {
  const invalid = join(temp, 'invalid.db'); writeFileSync(invalid, 'not sqlite');
  const destination = join(temp, 'not-created.db');
  await assert.rejects(restoreDatabase(invalid, destination));
  assert.equal(existsSync(destination), false);
  const backup = await backupDatabase(process.env.VH_DB_PATH, { directory: join(temp, 'checksums') });
  const manifest = JSON.parse(readFileSync(`${backup.path}.json`)); manifest.sha256 = 'invalid';
  writeFileSync(`${backup.path}.json`, JSON.stringify(manifest));
  await assert.rejects(restoreDatabase(backup.path, destination), /checksum/);
  assert.equal(existsSync(destination), false);
});

test('explicit retention removes only managed snapshots for the same source', async () => {
  const directory = join(temp, 'retention');
  const first = await backupDatabase(process.env.VH_DB_PATH, { directory });
  const unrelated = join(directory, 'manual.db'); writeFileSync(unrelated, 'keep me');
  const latest = await backupDatabase(process.env.VH_DB_PATH, { directory, keep: 1 });
  assert.equal(existsSync(first.path), false);
  assert.equal(existsSync(latest.path), true);
  assert.equal(existsSync(unrelated), true);
});
