import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { logger } from 'hono/logger';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { execFile } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { canonicalUrlKey, db, queries } from './db.mjs';
import { bus, log } from './bus.mjs';
import { startAll, stopAll, runOne, status as workerStatus } from './workers/index.mjs';
import * as notifications from './notifications.mjs';
import { entriesToCsv, csvToEntries } from './csv.mjs';
import { fetchPublicText, parsePublicHttpUrl } from './url-fetch.mjs';
import { createSessionToken, credentialsMatch, loginPage, verifySessionToken } from './auth.mjs';
import { buildAttention } from '../shared/attention.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const STATIC_ROOT = resolve(PROJECT_ROOT, 'dist');
// Directories to scan for local git repos (comma-separated). Default: parent of vibesuite.
const SCAN_DIRS = (process.env.VIBETRACK_SCAN || dirname(PROJECT_ROOT))
  .split(',').map((s) => s.trim()).filter(Boolean);

function git(cwd, args) {
  return new Promise((res) => {
    execFile('git', ['-C', cwd, ...args], { timeout: 4000, windowsHide: true },
      (err, stdout) => res(err ? '' : String(stdout).trim()));
  });
}

async function scanGitRepos() {
  const found = [];
  for (const dir of SCAN_DIRS) {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); }
    catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const full = join(dir, e.name);
      if (!existsSync(join(full, '.git'))) continue;
      const [branch, last, remote] = await Promise.all([
        git(full, ['rev-parse', '--abbrev-ref', 'HEAD']),
        git(full, ['log', '-1', '--format=%H%x09%ct%x09%s']),
        git(full, ['config', '--get', 'remote.origin.url']),
      ]);
      const [hash, ts, ...rest] = last.split('\t');
      found.push({
        localPath: full,
        folder: e.name,
        branch,
        lastHash: hash || '',
        lastTime: ts ? +ts * 1000 : 0,
        lastMsg: rest.join('\t') || '',
        remote,
      });
    }
  }
  return found;
}

function parseHtmlTitle(html = '') {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
  return (og || title || '').replace(/\s+/g, ' ').trim();
}

function hostnameFromUrl(url = '') {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function canonicalUrl(url = '') {
  try {
    const parsed = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    parsed.hash = '';
    parsed.username = '';
    parsed.password = '';
    parsed.protocol = 'https:';
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|mc_|igshid$|ref$)/i.test(key)) parsed.searchParams.delete(key);
    }
    parsed.searchParams.sort();
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return String(url || '').trim();
  }
}

function resolveHackLink({ hack = '', hackId = '', contestUrl = '' } = {}) {
  const urlKey = canonicalUrlKey(contestUrl);
  const needle = hackId || hack;
  const matchedHack = needle || urlKey
    ? queries.allHacks().find((h) => (
      h.id === needle
      || h.code === needle
      || (urlKey && h.source_url_key === urlKey)
      || (contestUrl && canonicalUrlKey(h.source_url || h.website) === urlKey)
    ))
    : null;
  return {
    hack: hack || matchedHack?.code || matchedHack?.id || '',
    hackId: hackId || matchedHack?.id || '',
    contestUrlKey: urlKey,
    matchedHack: matchedHack || null,
  };
}

function duplicateMetadata(duplicates = []) {
  return {
    duplicate: duplicates.length > 0,
    duplicates,
    existingDuplicate: duplicates[0] || null,
  };
}

export const app = new Hono();

app.use('*', logger());

const authUsername = String(process.env.VIBESUITE_AUTH_USER || '').trim();
const authPassword = String(process.env.VIBESUITE_AUTH_PASSWORD || '');
const authSessionSecret = String(process.env.VIBESUITE_SESSION_SECRET || '');
const authSessionTtlSeconds = Math.max(900, Number(process.env.VIBESUITE_SESSION_TTL_SECONDS) || 43_200);
if (Boolean(authUsername) !== Boolean(authPassword)) {
  throw new Error('VIBESUITE_AUTH_USER and VIBESUITE_AUTH_PASSWORD must be set together');
}
if (authUsername && authSessionSecret.length < 32) {
  throw new Error('VIBESUITE_SESSION_SECRET must be at least 32 characters when authentication is enabled');
}
const authEnabled = Boolean(authUsername && authPassword);
const publicAuthPaths = new Set(['/healthz', '/login', '/auth/login', '/favicon.svg']);
app.use('*', async (c, next) => {
  if (!authEnabled || publicAuthPaths.has(c.req.path)) return next();
  const authenticated = verifySessionToken(getCookie(c, 'vibesuite_session'), {
    username: authUsername,
    secret: authSessionSecret,
  });
  if (authenticated) return next();
  if (c.req.path.startsWith('/api/') || !c.req.header('Accept')?.includes('text/html')) {
    return c.json({ error: 'authentication required' }, 401);
  }
  return c.redirect('/login');
});

function loginHeaders(c) {
  c.header('Cache-Control', 'no-store');
  c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  c.header('Referrer-Policy', 'no-referrer');
  c.header('X-Frame-Options', 'DENY');
}

app.get('/login', (c) => {
  if (!authEnabled) return c.redirect('/');
  loginHeaders(c);
  return c.html(loginPage());
});

app.use('/auth/login', bodyLimit({
  maxSize: 16 * 1024,
  onError: (c) => c.text('request too large', 413),
}));

app.post('/auth/login', async (c) => {
  if (!authEnabled) return c.redirect('/');
  const body = await c.req.parseBody().catch(() => ({}));
  const valid = credentialsMatch({
    username: String(body.username || ''),
    password: String(body.password || ''),
  }, { username: authUsername, password: authPassword });
  loginHeaders(c);
  if (!valid) return c.html(loginPage({ invalid: true }), 401);
  const expiresAt = Date.now() + authSessionTtlSeconds * 1000;
  setCookie(c, 'vibesuite_session', createSessionToken(authUsername, authSessionSecret, expiresAt), {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: authSessionTtlSeconds,
  });
  return c.redirect('/', 303);
});

app.post('/auth/logout', (c) => {
  deleteCookie(c, 'vibesuite_session', { path: '/', secure: true });
  return c.redirect('/login', 303);
});

// Cap request bodies at 5MB (parity with vibetrack's `if (body.length > 5e6) req.destroy()`).
app.use('/api/*', bodyLimit({
  maxSize: 5 * 1024 * 1024,
  onError: (c) => c.json({ error: 'payload too large' }, 413),
}));

app.get('/healthz', (c) => c.json({ ok: true }));

// Reads
app.get('/api/hacks',    (c) => c.json(queries.allHacks()));
app.get('/api/entries',  (c) => c.json(queries.allEntries()));
app.get('/api/log',      (c) => {
  const limit = Math.max(1, Math.min(1000, Number(c.req.query('limit')) || 200));
  return c.json(queries.recentLog(limit));
});
app.get('/api/calendar', (c) => c.json(queries.calendar()));
app.get('/api/attention', (c) => c.json(buildAttention({
  entries: queries.allEntries(), repos: queries.allRepos(),
  sources: queries.allSources(), workers: workerStatus(),
})));

// SSE stream of agent log events (keeps connection open; pushes new lines)
app.get('/api/log/stream', (c) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Accel-Buffering', 'no');
  return streamSSE(c, async (stream) => {
    for (const row of queries.recentLog(20)) {
      await stream.writeSSE({ data: JSON.stringify(row), event: 'log' });
    }
    let alive = true;
    const handler = (row) => {
      if (!alive) return;
      stream.writeSSE({ data: JSON.stringify(row), event: 'log' }).catch(() => {});
    };
    bus.on('log', handler);
    stream.onAbort(() => { alive = false; bus.off('log', handler); });
    while (alive) {
      await stream.sleep(20_000);
      if (alive) await stream.writeSSE({ data: 'ping', event: 'ping' }).catch(() => {});
    }
  });
});

/* Notifications */
app.get('/api/notifications', (c) => {
  /* Default to the full history (read + unread), matching the bell and the
   * documented contract. `?includeRead=0` is the unread-only view. */
  const includeRead = c.req.query('includeRead') !== '0';
  const limit = Math.max(1, Math.min(200, Number(c.req.query('limit')) || 50));
  return c.json({
    items: queries.allNotifications({ includeRead, limit }),
    unread: queries.unreadNotificationCount(),
  });
});
app.post('/api/notifications/read-all', (c) => c.json(queries.markAllNotificationsRead()));
app.post('/api/notifications/:id/read', (c) => c.json(queries.markNotificationRead(c.req.param('id'))));
app.delete('/api/notifications/:id', (c) => c.json(queries.deleteNotification(c.req.param('id'))));

// Mutations — hacks
app.patch('/api/hacks/:id/registration', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const patch = {
    registered: body.registered,
    registrationStatus: body.registrationStatus ?? body.registration_status,
    registrationUrl: body.registrationUrl ?? body.registration_url,
    registrationNotes: body.registrationNotes ?? body.registration_notes,
    registeredAt: body.registeredAt ?? body.registered_at,
  };
  for (const key of Object.keys(patch)) if (patch[key] === undefined) delete patch[key];
  if (patch.registered !== undefined && patch.registrationStatus === undefined) {
    patch.registrationStatus = patch.registered ? 'registered' : 'candidate';
  }
  if (patch.registered === undefined && patch.registrationStatus !== undefined) {
    patch.registered = patch.registrationStatus === 'registered';
  }
  if (patch.registered && patch.registeredAt === undefined) patch.registeredAt = new Date().toISOString();
  if (patch.registered === false && patch.registeredAt === undefined) patch.registeredAt = '';
  const r = queries.updateHack(c.req.param('id'), patch);
  if (!r) return c.json({ error: 'not found' }, 404);
  log('info', `hack registration updated: ${r.name}`);
  return c.json({
    id: r.id,
    registered: r.registered,
    registration_status: r.registration_status,
    registration_url: r.registration_url,
    registration_notes: r.registration_notes,
    registered_at: r.registered_at,
  });
});
app.post('/api/hacks', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!body.name) return c.json({ error: 'name required' }, 400);
  const r = queries.createHack(body);
  log('ok', `hackathon added manually: ${r.name}`);
  return c.json(r);
});
app.patch('/api/hacks/visibility', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!body.field || body.value == null) return c.json({ error: 'field and value required' }, 400);
  const r = queries.setHackVisibilityBy(body);
  log('info', `hack visibility ${body.hidden ? 'hidden' : 'shown'}: ${body.field}=${body.value}`);
  return c.json(r);
});
app.patch('/api/hacks/:id', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = queries.updateHack(c.req.param('id'), body);
  if (!r) return c.json({ error: 'not found' }, 404);
  log('ok', `hackathon updated: ${r.name}`);
  return c.json(r);
});
app.delete('/api/hacks/:id', (c) => c.json(queries.deleteHack(c.req.param('id'))));

// Mutations — entries
app.post('/api/entries', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!body.title) return c.json({ error: 'title required' }, 400);
  const link = resolveHackLink({ hack: body.hack, hackId: body.hackId ?? body.hack_id, contestUrl: body.contestUrl ?? body.contest_url });
  const duplicates = queries.findActiveDuplicateEntries({ hackId: link.hackId, contestUrlKey: link.contestUrlKey });
  if (!body.allowDuplicate && duplicates.length) {
    return c.json({ error: 'duplicate entry', ...duplicateMetadata(duplicates) }, 409);
  }
  const entry = queries.createEntry({
    ...body,
    hack: link.hack || body.hack || body.hackId || body.hack_id,
    contestUrl: body.contestUrl ?? body.contest_url ?? '',
  });
  notifications.checkSoonRules();
  return c.json({ ...entry, ...duplicateMetadata([]) });
});
app.patch('/api/entries/:id', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = queries.updateEntry(c.req.param('id'), body);
  if (r) notifications.checkSoonRules();
  return r ? c.json(r) : c.json({ error: 'not found' }, 404);
});
app.patch('/api/entries/:id/tasks/:idx', (c) => {
  const r = queries.toggleTask(c.req.param('id'), Number(c.req.param('idx')));
  return r ? c.json(r) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/entries/:id', (c) => c.json(queries.deleteEntry(c.req.param('id'))));

/* CSV export — a flat RFC 4180 file with the entry columns. Use
 * `?includeSubmitted=0` to drop the archive. */
app.get('/api/entries/export.csv', (c) => {
  const includeSubmitted = c.req.query('includeSubmitted') !== '0';
  const all = queries.allEntries();
  const rows = includeSubmitted ? all : all.filter((e) => e.stage !== 'Submitted');
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="vibesuite-entries-${new Date().toISOString().slice(0, 10)}.csv"`);
  return c.body(entriesToCsv(rows));
});

/* CSV import — POST a CSV body. Returns a summary of what was inserted
 * and any per-row warnings. Existing entries (matched by `id` in the
 * CSV) are updated via createEntry's allowDuplicate flow; rows with
 * no id create new entries. */
app.post('/api/entries/import', async (c) => {
  const text = await c.req.text();
  const { entries, warnings } = csvToEntries(text);
  const existing = new Map(queries.allEntries().map((e) => [e.id, e]));
  let created = 0, updated = 0, failed = 0;
  const createdIds = [];
  for (const incoming of entries) {
    try {
      /* If the row carries an `id` and we already have a row with that
       * id, this is an upsert. Pass the id through as `existing_id` so
       * createEntry uses INSERT OR REPLACE; otherwise let createEntry
       * mint a fresh id. */
      const dup = incoming.id && existing.has(incoming.id);
      const row = queries.createEntry({
        ...incoming,
        existing_id: dup ? incoming.id : '',
        allowDuplicate: true,
      });
      if (dup) updated++; else created++;
      createdIds.push(row.id);
    } catch (e) {
      failed++;
      warnings.push(`row "${incoming.title}": ${e.message}`);
    }
  }
  log('ok', `csv import — ${created} new, ${updated} updated, ${failed} failed`);
  notifications.checkSoonRules();
  return c.json({ created, updated, failed, warnings, ids: createdIds });
});

app.post('/api/import-url', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const rawUrl = String(body.url || '').trim();
  if (!rawUrl) return c.json({ error: 'url required' }, 400);
  let url = rawUrl;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    url = parsePublicHttpUrl(url).toString();
  } catch (e) {
    return c.json({ error: e.message }, 400);
  }
  const initialCanonical = canonicalUrl(url);
  const initialUrlKey = canonicalUrlKey(url);

  const matchedHack = queries.findHackByUrl(url);
  const initialDuplicates = queries.findActiveDuplicateEntries({
    hackId: matchedHack?.id || '',
    contestUrlKey: initialUrlKey,
  });
  if (matchedHack) {
    return c.json({
      url,
      canonical: initialCanonical,
      urlKey: initialUrlKey,
      title: matchedHack.name,
      host: matchedHack.host,
      website: matchedHack.website,
      matchedHack,
      matchedEntry: initialDuplicates[0] || null,
      ...duplicateMetadata(initialDuplicates),
      contestDeadline: matchedHack.due || matchedHack.ends || '',
      contestPrize: matchedHack.prize || '',
      hackCode: matchedHack.code || '',
    });
  }

  try {
    const response = await fetchPublicText(url);
    const html = response.text;
    const finalUrl = response.url;
    const finalUrlKey = canonicalUrlKey(finalUrl);
    const fetchedMatchedHack = queries.findHackByUrl(finalUrl);
    const duplicates = queries.findActiveDuplicateEntries({
      hackId: fetchedMatchedHack?.id || '',
      contestUrlKey: finalUrlKey,
    });
    return c.json({
      url: finalUrl,
      canonical: canonicalUrl(finalUrl),
      urlKey: finalUrlKey,
      title: fetchedMatchedHack?.name || parseHtmlTitle(html),
      host: fetchedMatchedHack?.host || hostnameFromUrl(finalUrl),
      website: fetchedMatchedHack?.website || hostnameFromUrl(finalUrl),
      matchedHack: fetchedMatchedHack || null,
      matchedEntry: duplicates[0] || null,
      ...duplicateMetadata(duplicates),
      contestDeadline: fetchedMatchedHack?.due || fetchedMatchedHack?.ends || '',
      contestPrize: fetchedMatchedHack?.prize || '',
      hackCode: fetchedMatchedHack?.code || '',
    });
  } catch (e) {
    const duplicates = queries.findActiveDuplicateEntries({ contestUrlKey: initialUrlKey });
    return c.json({
      url,
      canonical: initialCanonical,
      urlKey: initialUrlKey,
      title: '',
      host: hostnameFromUrl(url),
      website: hostnameFromUrl(url),
      matchedHack: null,
      matchedEntry: duplicates[0] || null,
      ...duplicateMetadata(duplicates),
      warning: e.message,
    });
  }
});

// Contest sources
app.get('/api/sources', (c) => c.json(queries.allSources()));
app.post('/api/sources', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!body.url) return c.json({ error: 'url required' }, 400);
  const r = queries.addSource(body);
  log(r.existed ? 'info' : 'ok', `source ${r.existed ? 'exists' : 'added'}: ${r.url}`);
  return c.json(r);
});
app.patch('/api/sources/:id', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = queries.updateSource(Number(c.req.param('id')), body);
  if (!r) return c.json({ error: 'not found' }, 404);
  log('info', `source updated: ${r.url}`);
  return c.json(r);
});
app.delete('/api/sources/:id', (c) => c.json(queries.deleteSource(Number(c.req.param('id')))));

// Repos (git repo tracker — from vibetrack)
app.get('/api/repos', (c) => c.json(queries.allRepos()));
app.post('/api/repos/scan', async (c) => {
  try {
    const found = await scanGitRepos();
    const result = queries.scanRepos(found);
    log('ok', `repo scan — ${result.scanned} repos, +${result.added} new, ${result.updated} updated`);
    return c.json({ ok: true, ...result, dirs: SCAN_DIRS });
  } catch (e) {
    log('bad', `repo scan failed: ${e.message}`);
    return c.json({ ok: false, error: e.message }, 500);
  }
});
app.patch('/api/repos/:id', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = queries.updateRepo(c.req.param('id'), body);
  return r ? c.json(r) : c.json({ error: 'not found' }, 404);
});
app.patch('/api/repos/:id/todos/:idx', (c) => {
  const r = queries.toggleRepoTodo(c.req.param('id'), Number(c.req.param('idx')));
  return r ? c.json(r) : c.json({ error: 'not found' }, 404);
});
app.delete('/api/repos/:id', (c) => c.json(queries.deleteRepo(c.req.param('id'))));

app.get('/api/workers/status', (c) => c.json(workerStatus()));
app.post('/api/workers/:name/run', async (c) => {
  try {
    const r = await runOne(c.req.param('name'));
    return c.json({ ok: true, result: r });
  } catch (e) {
    return c.json({ ok: false, error: e.message }, 400);
  }
});

// Serve only the compiled browser shell and assets, never the project directory.
function isPublicStatic(path) {
  if (path === '/' || path === '/index.html' || path === '/favicon.svg') return true;
  if (!path.startsWith('/assets/')) return false;
  return path.slice('/assets/'.length).split('/').every((segment) => (
    segment && segment !== '.' && segment !== '..' && /^[a-z0-9._-]+$/i.test(segment)
  ));
}
app.use('/*', async (c, next) => {
  let path = c.req.path;
  try { path = decodeURIComponent(path); } catch {}
  if (!isPublicStatic(path)) return c.notFound();
  c.header('Cache-Control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  return next();
});

app.use('/*', serveStatic({ root: STATIC_ROOT }));
app.get('/', serveStatic({ root: STATIC_ROOT, path: 'index.html' }));

export function startServer() {
if (!existsSync(resolve(STATIC_ROOT, 'index.html'))) throw new Error('Frontend missing: run npm run build before starting the server');
const port = Number(process.env.PORT || 9080);
const hostname = process.env.HOST || process.env.VH_HOST || '127.0.0.1';

/* Prune old agent_log rows on boot. Opt-out by setting
 * VH_LOG_RETENTION_DAYS=0 (keeps everything; useful for debugging). */
const logRetentionDays = Number(process.env.VH_LOG_RETENTION_DAYS || 30);
try {
  const pruned = queries.pruneAgentLog(logRetentionDays);
  if (pruned > 0) console.log(`[db] pruned ${pruned} log rows older than ${logRetentionDays} days`);
} catch (e) {
  console.warn('[db] log prune skipped:', e.message);
}

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`vibesuite listening on http://${hostname}:${info.port}`);
  log('ok', `server started on :${info.port}`);
  if (process.env.VH_WORKERS !== 'off') startAll();
  notifications.start();
});

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`[server] ${signal} received, shutting down`);
  notifications.stop();
  await stopAll();
  server.close((error) => {
    if (error) {
      console.error('[server] shutdown failed:', error.message);
      process.exitCode = 1;
    }
    try { db.close(); }
    catch (dbError) { console.error('[db] close failed:', dbError.message); }
  });
  server.closeAllConnections?.();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startServer();
