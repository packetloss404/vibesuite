import { entryDeadlines } from './deadlines.mjs';

export function buildAttention({ entries = [], repos = [], sources = [], workers = [], now = Date.now() } = {}) {
  const items = [];
  for (const entry of entries.filter((e) => e.stage !== 'Submitted')) {
    for (const deadline of entryDeadlines(entry)) {
      if (deadline.ts > now + 7 * 86400000) continue;
      const overdue = deadline.ts <= now;
      items.push({
        id: `deadline:${entry.id}:${deadline.at}`, kind: overdue ? 'overdue' : 'deadline',
        priority: overdue ? 0 : deadline.ts <= now + 48 * 3600000 ? 1 : 2,
        title: entry.title, detail: `${deadline.kind} deadline ${overdue ? 'overdue' : 'approaching'}`,
        dueAt: deadline.at, route: 'entries', recordId: entry.id, action: 'Open submission',
      });
    }
    if (['Building', 'Polish'].includes(entry.stage)) {
      const missing = [['repo_url', 'repository'], ['demo_url', 'demo']].filter(([field]) => !entry[field]?.trim()).map(([, label]) => label);
      if (missing.length) items.push({ id: `links:${entry.id}`, kind: 'missing_links', priority: 3,
        title: entry.title, detail: `Add ${missing.join(' and ')} ${missing.length > 1 ? 'links' : 'link'}`,
        route: 'entries', recordId: entry.id, action: 'Complete submission' });
    }
  }
  for (const repo of repos.filter((r) => r.status === 'blocked')) {
    items.push({ id: `blocked:${repo.id}`, kind: 'blocked', priority: 1, title: repo.name,
      detail: repo.status_text || 'Repository is blocked; review the next step.',
      route: 'repos', recordId: repo.id, action: 'Review blocker' });
  }
  const failedSources = sources.filter((s) => s.enabled && Number(s.consecutive_failures) > 0);
  for (const source of failedSources) {
    items.push({ id: `source:${source.id}`, kind: 'scan_error', priority: 1, title: source.label || source.url,
      detail: source.last_error || 'The latest source scan failed.',
      route: 'admin', recordId: String(source.id), tab: 'sources', action: 'Review source' });
  }
  for (const worker of workers.filter((w) => w.state === 'error')) {
    if (failedSources.some((s) => worker.members?.includes(s.kind))) continue;
    items.push({ id: `worker:${worker.name}`, kind: 'scan_error', priority: 1, title: worker.label || worker.name,
      detail: worker.lastError || 'The latest scan failed.', route: 'admin', recordId: worker.name,
      tab: 'agents', action: 'Review scan' });
  }
  items.sort((a, b) => a.priority - b.priority || Date.parse(a.dueAt || '9999-01-01') - Date.parse(b.dueAt || '9999-01-01') || a.id.localeCompare(b.id));
  return { generatedAt: new Date(now).toISOString(), items };
}
