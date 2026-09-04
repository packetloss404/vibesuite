import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'vibesuite-http-auth-'));
process.env.VH_DB_PATH = join(temp, 'test.db');
process.env.VH_NO_SEED = '1';
process.env.VIBESUITE_AUTH_USER = 'review-user';
process.env.VIBESUITE_AUTH_PASSWORD = 'test-only-password';
process.env.VIBESUITE_SESSION_SECRET = 'test-only-secret-'.repeat(4);
const { app } = await import('../server/index.mjs');
const { db } = await import('../server/db.mjs');
test.after(() => { db.close(); rmSync(temp, { recursive: true, force: true }); });

test('anonymous attention/API requests are rejected and browser navigation redirects', async () => {
  for (const path of ['/api/attention', '/api/hacks']) assert.equal((await app.request(path)).status, 401);
  const browser = await app.request('/', { headers: { Accept: 'text/html' } });
  assert.equal(browser.status, 302); assert.equal(browser.headers.get('location'), '/login');
  assert.equal((await app.request('/healthz')).status, 200);
});

test('login issues a protected session, grants API access, rejects tampering, and logout clears it', async () => {
  const login = await app.request('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: 'review-user', password: 'test-only-password' }).toString() });
  assert.equal(login.status, 303);
  const header = login.headers.get('set-cookie');
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(header.includes(attribute));
  const cookie = header.split(';')[0];
  assert.equal((await app.request('/api/attention', { headers: { cookie } })).status, 200);
  assert.equal((await app.request('/api/attention', { headers: { cookie: cookie + 'tampered' } })).status, 401);
  for (const path of ['/server/index.mjs', '/src/app.jsx', '/.env', '/package.json']) assert.equal((await app.request(path, { headers: { cookie } })).status, 404);
  const logout = await app.request('/auth/logout', { method: 'POST', headers: { cookie } });
  assert.equal(logout.status, 303); assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
});
