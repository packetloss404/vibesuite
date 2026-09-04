import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAttention } from '../shared/attention.mjs';
import { entryDeadlines } from '../shared/deadlines.mjs';

test('attention prioritizes overdue work and links each actionable item to its record', () => {
  const result = buildAttention({ now: Date.parse('2030-06-10T12:00:00Z'), entries: [
    { id: 'late', title: 'Late', stage: 'Building', deadline_at: '2030-06-09T12:00:00Z', contest_deadline_at: '2030-06-11T12:00:00Z' },
    { id: 'done', title: 'Done', stage: 'Submitted', deadline_at: '2030-06-09T12:00:00Z' },
    { id: 'far', title: 'Later', stage: 'Idea', contest_deadline_at: '2030-07-01T12:00:00Z' },
    { id: 'invalid', title: 'Unknown', stage: 'Idea', deadline_at: 'TBA' },
  ], repos: [{ id: 'r1', name: 'Blocked repo', status: 'blocked', status_text: 'Waiting on credentials' }],
  sources: [{ id: 7, label: 'Broken source', kind: 'devpost', enabled: true, consecutive_failures: 1, last_error: 'HTTP 503' }, { id: 8, enabled: false, consecutive_failures: 2 }],
  workers: [{ name: 'hackathons', state: 'error', members: ['devpost'] }] });
  assert.equal(result.items[0].kind, 'overdue');
  assert.equal(result.items.length, 5);
  assert.equal(result.items.filter((i) => i.kind === 'scan_error').length, 1);
  assert.ok(result.items.every((i) => i.recordId && i.route && i.action));
  assert.equal(result.items.find((i) => i.kind === 'blocked').recordId, 'r1');
  assert.equal(result.items.find((i) => i.kind === 'scan_error').tab, 'sources');
  assert.ok(!result.items.some((i) => ['done', 'far', 'invalid'].includes(i.recordId)));
});

test('equal build and contest deadlines produce one obligation and one reminder key', () => {
  const entry = { stage: 'Building', deadline_at: '2030-01-01T10:00:00Z', contest_deadline_at: '2030-01-01T05:00:00-05:00' };
  assert.deepEqual(entryDeadlines(entry), [{ kind: 'Build and contest', at: '2030-01-01T10:00:00.000Z', ts: Date.parse(entry.deadline_at) }]);
});
