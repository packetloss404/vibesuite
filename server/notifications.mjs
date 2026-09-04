/**
 * In-app notification system.
 *
 * The bus already broadcasts every agent log event. The notification
 * engine subscribes to that stream and inserts `notifications` rows for
 * the four rules that the user actually wants to know about:
 *
 *   - event_new         — a new contest/hackathon was added by a worker
 *   - worker_error      — a worker hit an error (level 'bad')
 *   - event_soon        — a tracked contest starts within the next 24h
 *   - submission_soon   — a tracked submission's deadline is within 48h
 *
 * Dedupe is done at insert time in `appendNotification`: we never create
 * two notifications with the same (kind, source_id). That's how
 * `event_soon` and `submission_soon` stay quiet after the first fire.
 *
 * The "soon" rules are checked at boot and on a periodic timer. The
 * "new" and "error" rules are event-driven (subscribe to the bus).
 */

import { bus, log } from './bus.mjs';
import { queries, db } from './db.mjs';
import { entryDeadlines } from '../shared/deadlines.mjs';

const INTERVAL_MS = 30 * 60_000; // 30 min — re-check "soon" rules this often

let timer = null;

function hoursFromNow(iso) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return (t - Date.now()) / 3_600_000;
}

function ruleEventNew(row) {
  if (!row || !row.lv || row.lv === 'bad') return;
  const text = String(row.text || '');
  if (!/^scan\.(luma|devpost|headless)\b|^hackathon added/i.test(text)) return;
  const countMatch = text.match(/\b(\d+)\s+new\b/i);
  if (!countMatch && !/^hackathon added/i.test(text)) return;
  /* The text usually includes the contest name. Try to extract it for
   * a friendlier title. */
  const m = text.match(/\+\d+\s*new(?:\s+hackathons?)?[:\s—–-]+(.+)$/i)
        || text.match(/^hackathon added[:\s—–-]+(.+)$/i);
  const count = Number(countMatch?.[1] || 0);
  if (countMatch && count === 0) return;
  const title = m
    ? `New contest: ${m[1].trim()}`
    : count > 1 ? `${count} new contests tracked` : 'New contest tracked';
  queries.appendNotification({
    kind: 'event_new',
    title,
    body: text,
    link: '#contests',
    source_id: `log:${row.id}`,
  });
}

function ruleWorkerError(row) {
  if (!row || row.lv !== 'bad') return;
  queries.appendNotification({
    kind: 'worker_error',
    title: 'Worker error',
    body: String(row.text || '').slice(0, 200),
    link: '#admin',
    source_id: `err:${row.id}`,
  });
}

function ruleEventSoon() {
  const rows = db.prepare("SELECT id, name, starts_at FROM hacks WHERE hidden = 0 AND starts_at != ''").all();
  for (const h of rows) {
    const h2 = hoursFromNow(h.starts_at);
    if (h2 == null) continue;
    if (h2 < 0 || h2 > 24) continue;
    queries.appendNotification({
      kind: 'event_soon',
      title: `Starts within 24h: ${h.name}`,
      body: `Starts at ${h.starts_at}.`,
      link: '#contests',
      source_id: `h:${h.id}:${h.starts_at}`,
    });
  }
}

function ruleSubmissionSoon() {
  const rows = queries.allEntries();
  for (const e of rows) {
    for (const deadline of entryDeadlines(e)) {
    const h2 = hoursFromNow(deadline.at);
    if (h2 == null) continue;
    if (h2 < 0 || h2 > 48) continue;
    queries.appendNotification({
      kind: 'submission_soon',
      title: `Deadline in <48h: ${e.title}`,
      body: `${deadline.kind} due at ${deadline.at}.`,
      link: `#entries/${encodeURIComponent(e.id)}`,
      source_id: `e:${e.id}:${deadline.at}`,
    });
    }
  }
}

export function checkSoonRules() {
  try {
    ruleEventSoon();
    ruleSubmissionSoon();
    /* Piggyback the prune on the soon-check interval (every 30 min).
     * The notifications table is small and the lookup is keyed on
     * `created_at`, so it's cheap. One timer, one cadence — no
     * separate setTimeout that we have to remember to clear. */
    queries.pruneNotifications({ maxAgeDays: 30 });
  } catch (e) {
    log('bad', `notif: soon-check failed: ${e.message}`);
  }
}

let busHandler = null;

export function start() {
  if (busHandler) return;
  /* Subscribe to bus 'log' events. `appendLog` already wrote the row;
   * we just decide if it should also become a notification. */
  busHandler = (row) => {
    try {
      ruleEventNew(row);
      ruleWorkerError(row);
    } catch (e) {
      /* Don't crash the bus on a notification rule error. */
      console.error('[notif] rule error:', e.message);
    }
  };
  bus.on('log', busHandler);
  /* Run the "soon" rules now and on a timer. `checkSoonRules` also
   * prunes old notifications, so we don't need a separate timeout. */
  checkSoonRules();
  timer = setInterval(checkSoonRules, INTERVAL_MS);
  log('info', `notif: started — soon-check every ${Math.round(INTERVAL_MS / 60_000)} min`);
}

export function stop() {
  if (busHandler) { bus.off('log', busHandler); busHandler = null; }
  if (timer) { clearInterval(timer); timer = null; }
}
