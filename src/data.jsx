/* ------------------------------------------------------------------
 * API bootstrap and browser-side mutation helpers
 * ------------------------------------------------------------------ */

function emptyCalendar() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  return {
    month: {
      name: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      dayOffset: new Date(year, month, 1).getDay(),
      days: new Date(year, month + 1, 0).getDate(),
      today: now.getDate(),
    },
    events: {},
  };
}

const EMPTY_DATA = {
  '/api/hacks': [],
  '/api/entries': [],
  '/api/log': [],
  '/api/sources': [],
  '/api/repos': [],
};

let lastLoadErrorSignature = '';

window.__vh_bootstrap = async function () {
  const failures = [];
  const tryFetch = async (path, fallback) => {
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      failures.push({ path, message: error.message });
      return fallback;
    }
  };

  const calendarFallback = emptyCalendar();
  const [hacks, entries, log, calendar, sources, repos] = await Promise.all([
    tryFetch('/api/hacks', EMPTY_DATA['/api/hacks']),
    tryFetch('/api/entries', EMPTY_DATA['/api/entries']),
    tryFetch('/api/log', EMPTY_DATA['/api/log']),
    tryFetch('/api/calendar', calendarFallback),
    tryFetch('/api/sources', EMPTY_DATA['/api/sources']),
    tryFetch('/api/repos', EMPTY_DATA['/api/repos']),
  ]);

  Object.assign(window, {
    HACKS: Array.isArray(hacks) ? hacks : [],
    ENTRIES: Array.isArray(entries) ? entries : [],
    AGENT_LOG: Array.isArray(log) ? log : [],
    MONTH: calendar?.month || calendarFallback.month,
    CAL_EVENTS: calendar?.events || {},
    SOURCES: Array.isArray(sources) ? sources : [],
    REPOS: Array.isArray(repos) ? repos : [],
    VH_LOAD_ERRORS: failures,
  });

  const signature = failures.map(({ path, message }) => `${path}:${message}`).join('|');
  if (signature && signature !== lastLoadErrorSignature) {
    const label = failures.length === 1 ? 'endpoint' : 'endpoints';
    window.__vh_toast?.(`Could not load ${failures.length} ${label}. Empty states are shown instead of sample data.`, 'bad');
  }
  lastLoadErrorSignature = signature;
};

window.__vh_refresh = async function () {
  await window.__vh_bootstrap();
  window.dispatchEvent(new CustomEvent('vh:refresh'));
};

window.__vh_mut = async function (url, opts = {}) {
  const body = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
  const response = await fetch(url, {
    method: opts.method || 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body,
  });
  if (response.ok) {
    await window.__vh_refresh();
    return response.json().catch(() => ({}));
  }

  let message = `HTTP ${response.status}`;
  try {
    const data = await response.clone().json();
    if (typeof data?.error === 'string' && data.error) message = data.error;
  } catch {}
  window.__vh_toast?.(message, 'bad');
  throw new Error(message);
};

window.__vh_toast = function (message, tone = 'info') {
  let host = document.getElementById('vh-toasts');
  if (!host) {
    host = document.createElement('div');
    host.id = 'vh-toasts';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', tone === 'bad' ? 'assertive' : 'polite');
    host.setAttribute('aria-atomic', 'false');
    Object.assign(host.style, {
      position: 'fixed', right: '18px', top: '60px', zIndex: 1000,
      display: 'flex', flexDirection: 'column', gap: '8px',
      pointerEvents: 'none', fontFamily: 'var(--mono)',
    });
    document.body.appendChild(host);
  }
  host.setAttribute('aria-live', tone === 'bad' ? 'assertive' : 'polite');

  const el = document.createElement('div');
  const border = tone === 'ok' ? 'var(--ok)' : tone === 'bad' ? 'var(--bad)' : tone === 'warn' ? 'var(--warn)' : 'var(--accent)';
  Object.assign(el.style, {
    padding: '8px 12px', background: 'var(--bg)', color: 'var(--fg)',
    border: '1px solid var(--border-2)', borderLeft: `3px solid ${border}`,
    borderRadius: '6px', fontSize: '12px',
    boxShadow: '0 8px 24px -8px oklch(0% 0 0 / 0.15)',
    transition: 'opacity 200ms, transform 200ms',
    opacity: '0', transform: 'translateY(-4px)',
    minWidth: '240px', maxWidth: '420px',
  });
  el.textContent = message;
  host.appendChild(el);
  requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translateY(0)'; });
  setTimeout(() => {
    el.style.opacity = '0'; el.style.transform = 'translateY(-4px)';
    setTimeout(() => el.remove(), 220);
  }, 3600);
};
