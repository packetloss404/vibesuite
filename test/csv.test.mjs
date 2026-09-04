/* Tests for server/csv.mjs. Round-trip: entries -> CSV -> entries.
 * Plus a few sharp-edge cases the parser has to handle. */

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { entriesToCsv, csvToEntries } from '../server/csv.mjs';

const sample = [
  {
    id: 'e1', title: 'Gradient Scout', project: 'gradient-scout',
    tagline: 'Multi-agent RAG.', hack: 'LFH-044', hack_id: 'h1',
    contest_name: 'Latent Futures', contest_host: 'Latent Labs',
    contest_url: 'https://latent-labs.example/hackathons/latent-futures',
    contest_deadline: 'Apr 27 23:59 UTC', contest_prize: '$48,000',
    repo_url: 'https://github.com/example/gs', demo_url: '',
    stage: 'Building', progress: 62, deadline: 'Apr 27 18:00 UTC', risk: 'med',
    team: ['ila', 'm.lin', 'd.okon'],
    tasks: [{ t: 'Eval harness', d: true }, { t: 'Submit video', d: false }],
    notes: 'line one\nline two, with a comma',
  },
  {
    id: 'e2', title: 'Bramble', project: 'bramble',
    tagline: '', hack: 'EDG-012', hack_id: '', contest_name: '', contest_host: '',
    contest_url: '', contest_deadline: '', contest_prize: '',
    repo_url: '', demo_url: '', stage: 'Idea', progress: 0,
    deadline: '', risk: 'low', team: [], tasks: [], notes: '',
  },
];

test('round-trips a small dataset cleanly', () => {
  const csv = entriesToCsv(sample);
  const { entries, warnings } = csvToEntries(csv);
  assert.deepEqual(warnings, []);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].id, 'e1');
  assert.equal(entries[0].title, 'Gradient Scout');
  assert.deepEqual(entries[0].team, ['ila', 'm.lin', 'd.okon']);
  assert.equal(entries[0].tasks.length, 2);
  assert.equal(entries[0].tasks[0].d, true);
  assert.equal(entries[0].tasks[0].t, 'Eval harness');
  assert.equal(entries[0].tasks[1].d, false);
  assert.equal(entries[0].tasks[1].t, 'Submit video');
  /* Newlines in notes are collapsed to spaces so the file stays
   * spreadsheet-friendly. */
  assert.equal(entries[0].notes, 'line one line two, with a comma');
});

test('header is the canonical column order', () => {
  const csv = entriesToCsv([]);
  const firstLine = csv.split('\r\n')[0];
  assert.equal(firstLine, 'id,title,project,tagline,hack,hack_id,contest_name,contest_host,contest_url,contest_deadline,contest_prize,repo_url,demo_url,stage,progress,deadline,risk,team,tasks,notes,deadline_at,contest_deadline_at');
});

test('escapes commas and quotes inside cells', () => {
  const csv = entriesToCsv([
    { id: 'e3', title: 'Hello, "World"', team: [], tasks: [], notes: 'has "quotes" and, commas', stage:'Idea', progress: 0, risk:'low' },
  ]);
  assert.ok(csv.includes('"Hello, ""World"""'), 'should quote-escape title');
  assert.ok(csv.includes('"has ""quotes"" and, commas"'), 'should quote-escape notes');
  const { entries } = csvToEntries(csv);
  assert.equal(entries[0].title, 'Hello, "World"');
  assert.equal(entries[0].notes, 'has "quotes" and, commas');
});

test('progress is clamped to 0..100', () => {
  const csv = entriesToCsv([{ id: 'e4', title: 'X', progress: 250, stage:'Idea', risk:'low' }]);
  const { entries } = csvToEntries(csv);
  assert.equal(entries[0].progress, 100);
  const csv2 = entriesToCsv([{ id: 'e5', title: 'X', progress: -5, stage:'Idea', risk:'low' }]);
  const { entries: e2 } = csvToEntries(csv2);
  assert.equal(e2[0].progress, 0);
});

test('empty file returns a warning, not a crash', () => {
  const { entries, warnings } = csvToEntries('');
  assert.equal(entries.length, 0);
  assert.ok(warnings.length);
});

test('rows without a title are skipped with a warning', () => {
  /* Row 1: id=e1, title empty, notes=hello  — should be skipped
   * Row 2: id empty, title=NoTitle, notes=foo — should be kept */
  const { entries, warnings } = csvToEntries('id,title,notes\ne1,,hello\n,NoTitle,foo');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, 'NoTitle');
  assert.ok(warnings.some((w) => w.includes('row 2')));
});

test('pipe-separated team and tasks round-trip', () => {
  const { entries } = csvToEntries(entriesToCsv(sample));
  assert.equal(entries[0].team.join('|'), 'ila|m.lin|d.okon');
  assert.equal(entries[0].tasks[0].d, true);
  /* The done-prefix is what we use to mark tasks as complete; make
   * sure both [x] and [X] are recognized on import. The team cell
   * uses pipes as separators, so it can't contain pipes. */
  const { entries: e2 } = csvToEntries('id,title,team,tasks,stage,risk\nt1,X,a|b,[X] one|two|[ ] three,Idea,low');
  assert.deepEqual(e2[0].team, ['a', 'b']);
  assert.equal(e2[0].tasks.length, 3);
  assert.equal(e2[0].tasks[0].d, true);
  assert.equal(e2[0].tasks[0].t, 'one');
  assert.equal(e2[0].tasks[1].d, false);
  assert.equal(e2[0].tasks[1].t, 'two');
  assert.equal(e2[0].tasks[2].d, false);
  assert.equal(e2[0].tasks[2].t, '[ ] three');
});

test('blank lines in the middle of the file are ignored', () => {
  const csv = 'id,title,stage,risk\n\ne1,X,Idea,low\n\n,e2,Y,Idea,low\n';
  const { entries } = csvToEntries(csv);
  assert.equal(entries.length, 2);
});

test('strips a leading UTF-8 BOM (Excel saves CSVs with one)', () => {
  const bom = '\uFEFF';
  const csv = bom + 'id,title,stage,risk\ne1,X,Idea,low';
  const { entries } = csvToEntries(csv);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, 'e1');
  assert.equal(entries[0].title, 'X');
});
