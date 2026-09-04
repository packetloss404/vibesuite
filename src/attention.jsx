import React, { useEffect, useState } from 'react';
import { Chip } from './components.jsx';
import { openAttentionItem } from './navigation.mjs';

const categories = [
  ['all', 'All'], ['overdue', 'Overdue'], ['deadline', 'Upcoming'],
  ['blocked', 'Blocked'], ['scan_error', 'Scans'], ['missing_links', 'Missing links'],
];
const labels = Object.fromEntries(categories);

export function Attention() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    let refreshQueued = false;
    const load = async () => {
      if (pending) { refreshQueued = true; return; }
      pending = true;
      try {
        const response = await fetch('/api/attention', { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const next = await response.json();
        if (!Array.isArray(next.items)) throw new Error('Unexpected attention response');
        if (!controller.signal.aborted) { setData(next); setError(''); }
      } catch (e) {
        if (!controller.signal.aborted) setError(`Could not refresh attention: ${e.message}`);
      } finally {
        pending = false;
        if (refreshQueued && !controller.signal.aborted) { refreshQueued = false; load(); }
      }
    };
    load();
    const interval = setInterval(load, 30000);
    window.addEventListener('vh:refresh', load);
    return () => { controller.abort(); clearInterval(interval); window.removeEventListener('vh:refresh', load); };
  }, [retry]);

  const items = data?.items || [];
  const visible = filter === 'all' ? items : items.filter((i) => i.kind === filter);
  return (
    <section className="attention" aria-labelledby="attention-title">
      <div className="attention-heading">
        <div>
          <h2 id="attention-title">Needs attention</h2>
          <p>Deadlines, blockers, and missing details across your workspace.</p>
        </div>
        {data && <span className="mono attention-count">{items.length} {items.length === 1 ? 'item' : 'items'}</span>}
      </div>
      {error && <div className="attention-error" role="alert">{error}. {data && 'Showing the last successful result.'} <button className="btn" onClick={() => setRetry((v) => v + 1)}>Retry</button></div>}
      {!data && !error && <p role="status">Checking your workspace…</p>}
      {data && <>
        <div className="attention-filters" role="group" aria-label="Filter attention">
          {categories.map(([key, label]) => <button key={key} className="btn" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label} <span className="mono">{key === 'all' ? items.length : items.filter((i) => i.kind === key).length}</span>
          </button>)}
        </div>
        <ul className="attention-list">
          {visible.map((item) => <li key={item.id} data-attention-id={item.id}>
            <div className="attention-detail">
              <div className="attention-title"><Chip tone={item.kind === 'overdue' || item.kind === 'scan_error' ? 'bad' : item.priority === 1 ? 'warn' : 'info'}>{labels[item.kind]}</Chip><strong>{item.title}</strong></div>
              <p>{item.detail}</p>
              {item.dueAt && <time dateTime={item.dueAt}>{new Date(item.dueAt).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}</time>}
            </div>
            <button className="btn" aria-label={`${item.action}: ${item.title}`} onClick={() => openAttentionItem(item)}>{item.action} →</button>
          </li>)}
        </ul>
        {!visible.length && !error && <p className="attention-empty">{filter === 'all' ? 'All clear. No overdue work, upcoming deadlines, blocked repos, failed scans, or missing build links.' : `No ${labels[filter].toLowerCase()} items.`}</p>}
        <div className="attention-updated">Updated {new Date(data.generatedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · Upcoming covers the next 7 days</div>
      </>}
    </section>
  );
}
