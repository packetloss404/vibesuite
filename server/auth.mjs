import { createHmac, timingSafeEqual } from 'node:crypto';

function constantTimeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  const size = Math.max(leftBuffer.length, rightBuffer.length, 1);
  const leftPadded = Buffer.alloc(size);
  const rightPadded = Buffer.alloc(size);
  leftBuffer.copy(leftPadded);
  rightBuffer.copy(rightPadded);
  return timingSafeEqual(leftPadded, rightPadded) && leftBuffer.length === rightBuffer.length;
}

function signature(value, secret) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

export function credentialsMatch({ username, password }, expected) {
  return constantTimeEqual(username, expected.username)
    && constantTimeEqual(password, expected.password);
}

export function createSessionToken(username, secret, expiresAt) {
  const payload = Buffer.from(JSON.stringify({ username, expiresAt })).toString('base64url');
  return `${payload}.${signature(payload, secret)}`;
}

export function verifySessionToken(token, { username, secret, now = Date.now() }) {
  const [payload, suppliedSignature, extra] = String(token || '').split('.');
  if (!payload || !suppliedSignature || extra) return false;
  if (!constantTimeEqual(suppliedSignature, signature(payload, secret))) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed.username === username
      && Number.isFinite(parsed.expiresAt)
      && parsed.expiresAt > now;
  } catch {
    return false;
  }
}

export function loginPage({ invalid = false } = {}) {
  const error = invalid
    ? '<p class="error" role="alert">That username or password was not accepted.</p>'
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sign in · Vibesuite</title>
  <style>
    :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, sans-serif; background: #0a0b0f; color: #f4f5f7; }
    * { box-sizing: border-box; }
    body { min-height: 100vh; margin: 0; display: grid; place-items: center; padding: 24px; background: radial-gradient(circle at 50% 0%, #202439 0, #0a0b0f 48%); }
    main { width: min(100%, 390px); padding: 32px; border: 1px solid #303344; border-radius: 18px; background: #13151dcc; box-shadow: 0 24px 80px #0008; }
    .mark { display: inline-grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: #d9ff67; color: #111; font-weight: 900; }
    h1 { margin: 22px 0 8px; font-size: 26px; letter-spacing: -.03em; }
    .sub { margin: 0 0 24px; color: #a8acb8; line-height: 1.5; }
    label { display: grid; gap: 8px; margin-top: 16px; color: #d9dbe2; font-size: 14px; font-weight: 650; }
    input { width: 100%; border: 1px solid #3b3e4e; border-radius: 10px; padding: 12px 13px; background: #0c0e14; color: #fff; font: inherit; outline: none; }
    input:focus { border-color: #d9ff67; box-shadow: 0 0 0 3px #d9ff6722; }
    button { width: 100%; margin-top: 24px; border: 0; border-radius: 10px; padding: 12px; background: #d9ff67; color: #111; font: inherit; font-weight: 800; cursor: pointer; }
    button:hover { background: #e5ff91; }
    .error { margin: 0 0 12px; padding: 10px 12px; border-radius: 9px; background: #ff5b6920; color: #ff9ba3; font-size: 14px; }
  </style>
</head>
<body>
  <main>
    <span class="mark" aria-hidden="true">V</span>
    <h1>Sign in to Vibesuite</h1>
    <p class="sub">Your private workspace for contests, submissions, and repositories.</p>
    ${error}
    <form method="post" action="/auth/login">
      <label>Username<input name="username" autocomplete="username" required autofocus></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
      <button type="submit">Sign in</button>
    </form>
  </main>
</body>
</html>`;
}
