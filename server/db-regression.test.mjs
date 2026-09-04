import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const tempDir = mkdtempSync(join(tmpdir(), 'vibesuite-host-test-'));
process.env.VH_DB_PATH = join(tempDir, 'test.db');
process.env.VH_NO_SEED = '1';
const { db, queries } = await import('./db.mjs?server-regression');

test.after(() => {
  db.close();
  rmSync(tempDir, { recursive: true, force: true });
});

test('createEntry clamps progress and tolerates non-array collection fields', () => {
  const entry = queries.createEntry({ title: 'Bounded', progress: 900, team: 'nobody', tasks: null });
  assert.equal(entry.progress, 100);
  assert.deepEqual(entry.team, []);
  assert.deepEqual(entry.tasks, []);
});

test('changing an entry link clears a stale hack id when no new hack matches', () => {
  const hack = queries.createHack({ name: 'Linked Hack', sourceUrl: 'https://example.com/hack' });
  const entry = queries.createEntry({ title: 'Linked Entry', hack: hack.code });
  assert.equal(entry.hack_id, hack.id);
  const updated = queries.updateEntry(entry.id, { hack: 'UNKNOWN', contestUrl: '' });
  assert.equal(updated.hack_id, '');
});

test('adding an existing source returns its actual id', () => {
  const first = queries.addSource({ kind: 'luma', url: 'test-calendar' });
  const second = queries.addSource({ kind: 'luma', url: 'test-calendar' });
  assert.equal(second.existed, true);
  assert.equal(second.id, first.id);
});
