/**
 * Shared "source health" tracking for scanner workers.
 *
 * Every worker run writes a handful of columns to the matching `sources`
 * row: `last_checked_at`, `last_run_at`, `last_seen_count`,
 * `last_added_count`, `last_updated_count`, `last_duration_ms`, plus a
 * pair of last-error / consecutive-failures columns for the unhealthy
 * path. Before Vibesuite had this module, the same ~60 lines of code
 * were copy-pasted into every worker.
 *
 * Usage:
 *   import { ensureSourceHealthColumns, updateSourceHealth } from '../source-health.mjs';
 *   ensureSourceHealthColumns();               // once at module load
 *   updateSourceHealth({ kind: 'luma', url, ok: true, seen, added, durationMs });
 *
 * The set of columns is exported as `SOURCE_HEALTH_COLUMNS` so tests
 * and any new worker can stay in sync without editing the function body.
 */
import { db } from './db.mjs';
import { log } from './bus.mjs';

export const SOURCE_HEALTH_COLUMNS = [
  ['last_run_at', "TEXT DEFAULT ''"],
  ['last_error_at', "TEXT DEFAULT ''"],
  ['consecutive_failures', 'INTEGER DEFAULT 0'],
  ['last_seen_count', 'INTEGER DEFAULT 0'],
  ['last_added_count', 'INTEGER DEFAULT 0'],
  ['last_updated_count', 'INTEGER DEFAULT 0'],
  ['last_duration_ms', 'INTEGER DEFAULT 0'],
];

/* Idempotent — only ALTERs the columns that don't exist yet. Safe to
 * call on every worker boot, every server start, every test run. */
export function ensureSourceHealthColumns() {
  try {
    const existing = new Set(db.prepare('PRAGMA table_info(sources)').all().map((row) => row.name));
    for (const [name, definition] of SOURCE_HEALTH_COLUMNS) {
      if (!existing.has(name)) db.exec(`ALTER TABLE sources ADD COLUMN ${name} ${definition}`);
    }
  } catch (e) {
    log('bad', `source.health schema skipped: ${e.message}`);
  }
}

/* Read once per write — column existence is stable within a process. */
function getSourceColumnSet() {
  try { return new Set(db.prepare('PRAGMA table_info(sources)').all().map((row) => row.name)); }
  catch { return new Set(); }
}

/* Write the health columns for the row identified by (kind, url).
 * Columns that don't exist (pre-migration DB, or test that mocked the
 * table) are silently skipped — the existing per-column gating already
 * handles that. The `consecutive_failures` column is the only one with
 * arithmetic (`+1`); it's gated the same way. */
export function updateSourceHealth({ kind, url, ok, error = '', seen = 0, added = 0, updated = 0, durationMs = 0 }) {
  if (!kind || !url) return;
  const columns = getSourceColumnSet();
  const now = new Date().toISOString();
  const sets = [];
  const values = [];
  const put = (column, value) => {
    if (columns.has(column)) { sets.push(`${column}=?`); values.push(value); }
  };
  put('last_checked_at', now);
  put('last_run_at', now);
  put('last_seen_count', seen);
  put('last_added_count', added);
  put('last_updated_count', updated);
  put('last_duration_ms', durationMs);
  if (ok) {
    put('last_success_at', now);
    put('last_error', '');
    put('consecutive_failures', 0);
  } else {
    put('last_error_at', now);
    put('last_error', String(error || '').slice(0, 500));
    if (columns.has('consecutive_failures')) sets.push('consecutive_failures=COALESCE(consecutive_failures,0)+1');
  }
  if (sets.length === 0) return;
  values.push(kind, url);
  db.prepare(`UPDATE sources SET ${sets.join(', ')} WHERE kind=? AND url=?`).run(...values);
}
