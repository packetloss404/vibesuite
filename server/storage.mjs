import Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, linkSync, unlinkSync, chmodSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const requiredTables = ['hacks', 'entries', 'repos', 'sources', 'agent_log', 'notifications'];
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

export function verifyDatabase(path) {
  const database = new Database(path, { readonly: true, fileMustExist: true });
  try {
    const integrity = database.pragma('integrity_check').map((r) => r.integrity_check);
    if (integrity.length !== 1 || integrity[0] !== 'ok') throw new Error(`Integrity check failed: ${integrity.join('; ')}`);
    if (database.pragma('foreign_key_check').length) throw new Error('Foreign key check failed');
    const tables = Object.fromEntries(requiredTables.map((table) => [table, database.prepare(`SELECT count(*) AS n FROM ${table}`).get().n]));
    return { integrity: 'ok', tables };
  } finally { database.close(); }
}

async function snapshot(source, destination) {
  source = resolve(source); destination = resolve(destination);
  if (source === destination) throw new Error('Source and destination must differ');
  if ([destination, `${destination}-wal`, `${destination}-shm`, `${destination}-journal`].some(existsSync)) {
    throw new Error('Destination or SQLite sidecar already exists; restore to a new path');
  }
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = join(dirname(destination), `.snapshot-${randomUUID()}.db`);
  const database = new Database(source, { readonly: true, fileMustExist: true });
  try {
    // SQLite's online backup includes committed WAL pages, unlike copying a .db file.
    const started = Date.now();
    await database.backup(temporary, { progress: () => {
      if (Date.now() - started > 60000) throw new Error('Snapshot timed out; check source locks and filesystem access');
    } });
    // Publish a standalone rollback-journal database: WAL snapshots otherwise
    // require writable shared-memory sidecars when opened on another platform.
    const portable = new Database(temporary, { fileMustExist: true });
    try { portable.pragma('journal_mode = DELETE'); } finally { portable.close(); }
    const verified = verifyDatabase(temporary);
    chmodSync(temporary, 0o600);
    // Atomic publication that refuses to replace an existing destination.
    linkSync(temporary, destination);
    return verified;
  } finally {
    database.close();
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const path = temporary + suffix;
      if (existsSync(path)) unlinkSync(path);
    }
  }
}

export async function backupDatabase(source, { directory = 'backups', keep } = {}) {
  if (keep !== undefined && (!Number.isInteger(keep) || keep < 1)) throw new Error('keep must be a positive integer');
  source = resolve(source); directory = resolve(directory);
  const name = `vibesuite-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}.db`;
  const destination = join(directory, name);
  const verified = await snapshot(source, destination);
  const manifest = { version: 1, createdAt: new Date().toISOString(), source, sha256: digest(destination), ...verified };
  writeFileSync(`${destination}.json`, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  if (keep !== undefined) {
    const managed = readdirSync(directory).filter((file) => /^vibesuite-[\dT-Z-]+-[a-f0-9-]{36}\.db$/.test(file))
      .map((file) => {
        try {
          const metadata = JSON.parse(readFileSync(join(directory, `${file}.json`), 'utf8'));
          return metadata.version === 1 && metadata.source === source ? { file, createdAt: metadata.createdAt } : null;
        } catch { return null; }
      }).filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const { file } of managed.slice(keep)) {
      unlinkSync(join(directory, file));
      unlinkSync(join(directory, `${file}.json`));
    }
  }
  return { path: destination, ...manifest };
}

export async function restoreDatabase(source, destination) {
  source = resolve(source); destination = resolve(destination);
  if (existsSync(`${source}.json`)) {
    const manifest = JSON.parse(readFileSync(`${source}.json`, 'utf8'));
    if (manifest.version !== 1 || manifest.sha256 !== digest(source)) throw new Error('Backup checksum does not match its manifest');
  }
  const verified = await snapshot(source, destination);
  return { path: destination, restoredFrom: basename(source), ...verified };
}
