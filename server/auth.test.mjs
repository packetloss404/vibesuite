import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionToken, credentialsMatch, loginPage, verifySessionToken } from './auth.mjs';

const auth = { username: 'ian', password: 'correct horse' };
const secret = 'a-session-secret-that-is-long-enough-for-tests';

test('credentials require both exact username and password matches', () => {
  assert.equal(credentialsMatch(auth, auth), true);
  assert.equal(credentialsMatch({ ...auth, password: 'wrong' }, auth), false);
  assert.equal(credentialsMatch({ ...auth, username: 'other' }, auth), false);
});

test('session tokens reject tampering, other users, and expiry', () => {
  const expiresAt = Date.now() + 60_000;
  const token = createSessionToken(auth.username, secret, expiresAt);
  assert.equal(verifySessionToken(token, { username: auth.username, secret }), true);
  assert.equal(verifySessionToken(token + 'x', { username: auth.username, secret }), false);
  assert.equal(verifySessionToken(token, { username: 'other', secret }), false);
  assert.equal(verifySessionToken(token, { username: auth.username, secret, now: expiresAt }), false);
});

test('login page contains a real form and only shows errors when requested', () => {
  assert.match(loginPage(), /<form method="post" action="\/auth\/login">/);
  assert.doesNotMatch(loginPage(), /role="alert"/);
  assert.match(loginPage({ invalid: true }), /role="alert"/);
});
