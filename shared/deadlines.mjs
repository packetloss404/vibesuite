// Canonical dates shared by the UI, attention queue, and notifications.
export function entryDeadlines(entry) {
  if (entry.stage === 'Submitted') return [];
  const dates = new Map();
  for (const [kind, field] of [['Build', 'deadline_at'], ['Contest', 'contest_deadline_at']]) {
    const ts = Date.parse(entry[field] || '');
    if (!Number.isFinite(ts)) continue;
    const existing = dates.get(ts);
    if (existing) existing.kind = 'Build and contest';
    else dates.set(ts, { kind, at: new Date(ts).toISOString(), ts });
  }
  return [...dates.values()].sort((a, b) => a.ts - b.ts);
}
