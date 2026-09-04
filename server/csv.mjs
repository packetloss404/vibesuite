/**
 * CSV import/export for entries.
 *
 * Format: RFC 4180. Header row is the canonical field order. Sub-list
 * fields (team, tasks) are pipe-separated within a single cell so a
 * single row never has to deal with nested quoting.
 *
 *   team  — "ila|m.lin|d.okon"
 *   tasks — "Eval harness|[x] Voice wrapper|Submit video"
 *           the "[x] " prefix marks a task as done
 *
 * The format is intentionally simple — any spreadsheet can open it,
 * and any reasonably patient user can hand-edit it. No multi-line
 * cells; newlines in the source data are replaced with spaces.
 */

const COLUMNS = [
  'id', 'title', 'project', 'tagline', 'hack', 'hack_id',
  'contest_name', 'contest_host', 'contest_url', 'contest_deadline',
  'contest_prize', 'repo_url', 'demo_url', 'stage', 'progress',
  'deadline', 'risk', 'team', 'tasks', 'notes', 'deadline_at', 'contest_deadline_at',
];

function escapeCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  /* Newlines / carriage returns would break a single-line CSV; collapse
   * them to spaces so the file stays spreadsheet-friendly. */
  const oneLine = str.replace(/[\r\n]+/g, ' ');
  if (/[",]/.test(oneLine)) {
    return `"${oneLine.replace(/"/g, '""')}"`;
  }
  return oneLine;
}

export function entriesToCsv(entries = []) {
  const lines = [COLUMNS.join(',')];
  for (const e of entries) {
    const row = COLUMNS.map((col) => {
      if (col === 'team') {
        return escapeCell(Array.isArray(e.team) ? e.team.join('|') : '');
      }
      if (col === 'tasks') {
        const tasks = Array.isArray(e.tasks) ? e.tasks : [];
        return escapeCell(tasks.map((t) => (t.d ? `[x] ${t.t}` : t.t)).join('|'));
      }
      return escapeCell(e[col]);
    });
    lines.push(row.join(','));
  }
  /* CRLF line endings — RFC 4180 says so, and Excel on Windows
   * reliably opens CRLF files. */
  return lines.join('\r\n') + '\r\n';
}

/* RFC 4180 parser. Handles quoted cells, escaped quotes (""), and
 * CRLF or LF line endings. Returns an array of records (each is an
 * array of cell strings, length === header length). */
function parseRfc4180(text) {
  /* Strip a leading UTF-8 BOM if present. Excel (and a lot of Windows
   * tooling) writes one; without this the first header column would
   * be "\ufeffid" and the lookup `obj[header[0]]` would never match. */
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const records = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else { inQuotes = false; }
      } else {
        cell += c;
      }
    } else {
      if (c === '"') { inQuotes = true; }
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\r') { /* skip — handled by the \n case */ }
      else if (c === '\n') {
        row.push(cell); cell = '';
        if (row.length > 1 || row[0] !== '') records.push(row);
        row = [];
      } else { cell += c; }
    }
  }
  /* Trailing cell without a final newline. */
  if (cell !== '' || row.length) { row.push(cell); if (row.length > 1 || row[0] !== '') records.push(row); }
  return records;
}

export function csvToEntries(text = '', { defaultStage = 'Idea' } = {}) {
  const records = parseRfc4180(String(text || ''));
  if (!records.length) return { entries: [], warnings: ['empty file'] };
  const header = records[0].map((c) => c.trim().toLowerCase());
  const rows = records.slice(1);
  const entries = [];
  const warnings = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.every((c) => !c || !c.trim())) continue; /* skip blank lines */
    const obj = {};
    for (let j = 0; j < header.length; j++) {
      obj[header[j]] = row[j] != null ? row[j].trim() : '';
    }
    /* Build the entry. id is optional — leave empty to let the server
     * assign one. team and tasks are pipe-separated. */
    if (!obj.title) { warnings.push(`row ${i + 2}: missing title, skipped`); continue; }
    const team = obj.team ? obj.team.split('|').map((s) => s.trim()).filter(Boolean) : [];
    const tasks = obj.tasks
      ? obj.tasks.split('|').map((s) => s.trim()).filter(Boolean).map((raw) => {
          const done = raw.startsWith('[x] ') || raw.startsWith('[X] ');
          return { t: done ? raw.slice(4) : raw, d: done };
        })
      : [];
    const progress = Number(obj.progress);
    entries.push({
      id: obj.id || undefined,
      title: obj.title,
      project: obj.project || obj.title.toLowerCase().replace(/\W+/g, '-'),
      tagline: obj.tagline || '',
      hack: obj.hack || '',
      hack_id: obj.hack_id || '',
      contest_name: obj.contest_name || '',
      contest_host: obj.contest_host || '',
      contest_url: obj.contest_url || '',
      contest_deadline: obj.contest_deadline || '',
      contest_prize: obj.contest_prize || '',
      repo_url: obj.repo_url || '',
      demo_url: obj.demo_url || '',
      stage: obj.stage || defaultStage,
      progress: Number.isFinite(progress) ? Math.max(0, Math.min(100, progress)) : 0,
      deadline: obj.deadline || '',
      risk: obj.risk || 'low',
      team,
      tasks,
      notes: obj.notes || '',
      deadline_at: obj.deadline_at || '',
      contest_deadline_at: obj.contest_deadline_at || '',
    });
  }
  return { entries, warnings };
}
