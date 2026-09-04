/**
 * Devpost hackathon scanner — the biggest gap in the current build.
 *
 * Devpost hosts most corporate-sponsored AI hackathons (Bolt, Vercel, Gemini,
 * Cursor x Anthropic etc.). Server-rendered HTML, plain GET works with a
 * browser UA.
 *
 * Endpoints used:
 *   /api/hackathons?challenge_type[]=online&themes[]=Machine+Learning%2FAI&status[]=upcoming&status[]=open
 *   falls back to HTML parse of /hackathons if the API path changes.
 */
import { canonicalUrlKey, db, normalizeDeadlineAt } from '../db.mjs';
import { log } from '../bus.mjs';
import { currentYear, hasPastYear } from '../lib.mjs';
import { ensureSourceHealthColumns, updateSourceHealth } from '../source-health.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0';

const MAX_PAGES = Math.max(1, Math.min(10, Number(process.env.DEVPOST_MAX_PAGES || 2)));
const REQUEST_DELAY_MS = Math.max(0, Number(process.env.DEVPOST_REQUEST_DELAY_MS || 750));
const CONCURRENCY = Math.max(1, Math.min(8, Number(process.env.DEVPOST_CONCURRENCY || 4)));
const SEARCH_TERMS = (process.env.DEVPOST_SEARCH_TERMS || 'ai,agent,agents,vibe coding')
  .split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8);

const HTML_URL = 'https://devpost.com/hackathons?challenge_type[]=online&themes[]=Machine+Learning%2FAI&status[]=upcoming&status[]=open';

const insStmt = db.prepare(`INSERT OR IGNORE INTO hacks
  (id,code,name,host,starts,ends,prize,tracks,status,registered,teammates,progress,you,due,source,source_url,location,attendance_mode,website,hidden,source_key,source_url_key,starts_at,ends_at,due_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);

const SOURCE_KIND = 'devpost';
const SOURCE_URL = 'https://devpost.com/hackathons';

ensureSourceHealthColumns();

function updateDevpostSourceHealth(args) {
  return updateSourceHealth({ kind: SOURCE_KIND, url: SOURCE_URL, ...args });
}

function fmtDay(v) {
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? '—' : d.toDateString().slice(4, 10);
}

function slugify(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
}

function codeFor(title) {
  const parts = String(title || '').split(/\s+/);
  const initials = parts.map((w) => w[0]).filter(Boolean).join('').toUpperCase().slice(0, 3) || 'EV';
  const hash = Math.abs([...title].reduce((a, c) => ((a << 5) - a) + c.charCodeAt(0), 0)) % 900 + 100;
  return `DP-${initials}-${hash}`;
}

function sleep(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function devpostApiUrls() {
  const baseConfigs = [
    { online: true, theme: true, statuses: ['upcoming', 'open'] },
    { online: true, theme: true, statuses: ['ended'] },
    { online: false, theme: true, statuses: ['upcoming', 'open'] },
    { online: false, theme: true, statuses: ['ended'] },
    { online: false, theme: false, statuses: ['upcoming', 'open'] },
    { online: false, theme: false, statuses: ['ended'] },
  ];
  const urls = [];
  for (const config of baseConfigs) {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = new URL('https://devpost.com/api/hackathons');
      if (config.online) url.searchParams.append('challenge_type[]', 'online');
      if (config.theme) url.searchParams.append('themes[]', 'Machine Learning/AI');
      for (const status of config.statuses) url.searchParams.append('status[]', status);
      url.searchParams.set('page', String(page));
      urls.push(url.toString());
    }
  }
  for (const term of SEARCH_TERMS) {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = new URL('https://devpost.com/api/hackathons');
      url.searchParams.append('status[]', 'upcoming');
      url.searchParams.append('status[]', 'open');
      url.searchParams.set('search', term);
      url.searchParams.set('page', String(page));
      urls.push(url.toString());
    }
  }
  return urls;
}

function isPastEvent(value) {
  return hasPastYear(value, currentYear());
}

function statusFor(row) {
  const text = [row.status, row.state, row.open_state, row.challenge_status].filter(Boolean).join(' ');
  if (/ended|closed|past|finished|complete/i.test(text)) return 'closed';
  if (/\bopen\b/i.test(text)) return 'open';
  if (/\bupcoming\b/i.test(text)) return 'upcoming';
  const end = new Date(row.end_date || row.ends_at || row.deadline || normalizeDeadlineAt(row.submission_period_dates) || NaN);
  if (!Number.isNaN(end.getTime()) && end.getTime() < Date.now()) return 'closed';
  return 'upcoming';
}

function cleanText(value) {
  return String(value || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function normalizeDateLabel(value) {
  return cleanText(value)
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function parseSubmissionPeriod(value) {
  const text = cleanText(value);
  if (!text) return { starts: '—', ends: '—' };
  const [rawStart, rawEnd] = text.split(/\s+-\s+/);
  const year = text.match(/\b\d{4}\b/)?.[0];
  let starts = normalizeDateLabel(rawStart);
  let ends = normalizeDateLabel(rawEnd || rawStart);
  if (/^\d{1,2}(?:,?\s+\d{4})?$/.test(ends)) {
    const month = starts.match(/^[A-Za-z]+/)?.[0];
    if (month) ends = `${month} ${ends}`;
  }
  if (year && !/\b\d{4}\b/.test(starts)) starts += `, ${year}`;
  return { starts, ends };
}

async function tryApi() {
  /* Bounded-concurrency pool: up to CONCURRENCY fetches in flight at once,
   * each waiting REQUEST_DELAY_MS after its own request to stay polite.
   * The serial version took ~20 requests × 750ms = 15s of pure waiting
   * every cycle; with the default cap of 4 it's roughly ceil(20/4) * 750ms
   * ≈ 4s. The `seen` set is single-threaded JS, so concurrent workers
   * can't race on it. */
  const urls = devpostApiUrls();
  const rows = [];
  const seen = new Set();
  let cursor = 0;

  const worker = async () => {
    while (cursor < urls.length) {
      const url = urls[cursor++];
      try {
        const r = await fetch(url, {
          headers: { 'User-Agent': UA, 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (r.ok) {
          const ct = r.headers.get('content-type') || '';
          if (ct.includes('json')) {
            const j = await r.json();
            const items = Array.isArray(j) ? j : (j.hackathons || j.data || []);
            for (const item of items) {
              const key = canonicalUrlKey(item.url || item.hackathon_url || '') || item.id || item.title || item.name;
              if (!key || seen.has(key)) continue;
              seen.add(key);
              rows.push(item);
            }
          }
        }
      } catch {}
      await sleep(REQUEST_DELAY_MS);
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));
  return rows.length > 0 ? { items: rows } : null;
}

async function scrapeHtml() {
  const r = await fetch(HTML_URL, { headers: { 'User-Agent': UA, 'Accept': 'text/html' } });
  if (!r.ok) throw new Error('HTML HTTP ' + r.status);
  const html = await r.text();
  // Each hackathon card: <a href="https://xxx.devpost.com/" class="flex-row ..."> with title/prize elements
  const cardRe = /<a[^>]+href="(https:\/\/[a-z0-9-]+\.devpost\.com\/?)"[\s\S]{0,200}?<h3[^>]*>([^<]+)<\/h3>([\s\S]{0,2000}?)(?=<a[^>]+href="https:\/\/[a-z0-9-]+\.devpost\.com|<\/ul|$)/g;
  const items = [];
  let m;
  while ((m = cardRe.exec(html)) !== null) {
    const [, url, title, chunk] = m;
    const prize = (chunk.match(/\$\s?[\d,]+(?:\.\d+)?/) || ['—'])[0];
    const when = (chunk.match(/([A-Z][a-z]{2}\s+\d{1,2}(?:,\s*\d{4})?)\s*(?:-|–|—|to)\s*([A-Z][a-z]{2}\s+\d{1,2}(?:,\s*\d{4})?)/) || []);
    const starts = when[1] || '—';
    const ends = when[2] || starts;
    items.push({ name: title.trim(), url: url.trim(), prize, starts_txt: starts, ends_txt: ends });
  }
  return items;
}

export async function run() {
  const startedAt = Date.now();
  const enabled = db.prepare("SELECT enabled FROM sources WHERE kind='devpost' AND url=?").get(SOURCE_URL);
  if (enabled && !enabled.enabled) {
    log('info', 'scan.devpost skipped: source disabled');
    return { skipped: true, reason: 'source disabled' };
  }
  log('info', 'scan.devpost fetching AI hackathons');
  try {
    let rows = [];
    const api = await tryApi();
    if (api) {
      log('info', `scan.devpost API returned ${api.items.length} items`);
      for (const h of api.items) {
        const dateText = [h.submission_period_dates, h.start_date, h.starts_at, h.end_date, h.ends_at, h.deadline].filter(Boolean).join(' ');
        if (isPastEvent(dateText)) continue;
        const period = parseSubmissionPeriod(h.submission_period_dates);
        rows.push({
          name: h.title || h.name || 'Untitled',
          url: h.url || h.hackathon_url || (h.id ? `https://${h.id}.devpost.com/` : 'https://devpost.com/hackathons'),
          prize: cleanText(h.prize_amount || h.prize) || '—',
          starts_txt: period.starts !== '—' ? period.starts : fmtDay(h.start_date || h.starts_at),
          ends_txt: period.ends !== '—' ? period.ends : fmtDay(h.end_date || h.ends_at),
          deadline_ts: Math.floor(new Date(h.end_date || h.ends_at || 0).getTime() / 1000) || 0,
          themes: h.themes?.map((t) => t.name || t) || [],
          status: statusFor(h),
        });
      }
    } else {
      const items = await scrapeHtml();
      log('info', `scan.devpost HTML scrape returned ${items.length} items`);
      for (const h of items) {
        if (isPastEvent([h.starts_txt, h.ends_txt].join(' '))) continue;
        rows.push({ ...h, themes: ['AI'], deadline_ts: 0 });
      }
    }

    let added = 0;
    for (const r of rows) {
      const urlKey = canonicalUrlKey(r.url);
      const id = 'dp_' + slugify(urlKey || r.url);
      const tracks = JSON.stringify(['Hackathon', ...(r.themes || []).slice(0, 3)]);
      const info = insStmt.run(
        id, codeFor(r.name), r.name, 'Devpost',
        r.starts_txt || '—', r.ends_txt || '—', r.prize || '—',
        tracks, r.status || 'upcoming', 0, 0, 0, '—',
        r.ends_txt || '—', 'devpost', r.url, '', 'online', 'devpost.com', 0, SOURCE_URL, urlKey,
        normalizeDeadlineAt(r.starts_txt), normalizeDeadlineAt(r.ends_txt), normalizeDeadlineAt(r.ends_txt)
      );
      if (info.changes) added++;
    }
    const durationMs = Date.now() - startedAt;
    updateDevpostSourceHealth({ ok: true, seen: rows.length, added, updated: 0, durationMs });
    if (added > 0) log('ok', `scan.devpost +${added} new hackathons`);
    else log('info', `scan.devpost ${rows.length} seen, none new`);
    return { total: rows.length, added, updated: 0, durationMs, maxPages: MAX_PAGES, searchTerms: SEARCH_TERMS.length };
  } catch (e) {
    updateDevpostSourceHealth({ ok: false, error: e.message, durationMs: Date.now() - startedAt });
    log('bad', `scan.devpost failed: ${e.message}`);
    return { error: e.message };
  }
}

const INTERVAL_MS = Number(process.env.DEVPOST_INTERVAL_MS || 60 * 60_000);
let timer = null;
export function start(runWorker = run) {
  if (timer) return;
  runWorker().catch((e) => log('bad', `scan.devpost crash: ${e.message}`));
  timer = setInterval(() => runWorker().catch((e) => log('bad', `scan.devpost crash: ${e.message}`)), INTERVAL_MS);
  log('info', `scan.devpost started — interval ${Math.round(INTERVAL_MS / 1000)}s`);
}
export function stop() { if (timer) clearInterval(timer), timer = null; }
