// Offline checks for the Pinterest batch (no network): spec rules, CSV shape and schedule,
// and that every Media URL has a matching file under public/pins/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const spec = JSON.parse(read('scripts/pinterest/pins.json'));
const BATCH = 'docs/review-20261217/pinterest-batch/';
const BOARDS = new Set(['Sleep Tips', 'Healthy Eating', 'Fitness Basics', 'Health Calculators']);

const parseCsv = (text) => {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
};

test('spec: published pins are skipped and protein t2 stays blocked', () => {
  const by = (slug, t) => spec.pins.find((p) => p.slug === slug && p.template === t);
  assert.equal(by('how-much-water-should-you-drink-a-day', 't1').status, 'published');
  assert.equal(by('how-to-calculate-target-heart-rate-zones-karvonen', 't3').status, 'published');
  assert.equal(by('how-much-protein-do-i-need', 't2').status, 'blocked');
});

test('spec: every ready pin has evidence, a known board, and text within limits', () => {
  for (const p of spec.pins.filter((x) => !x.status)) {
    const id = `${p.slug}/${p.template}`;
    assert.ok(p.evidence?.length, `${id} evidence`);
    assert.ok(BOARDS.has(p.board), `${id} board`);
    assert.ok(p.title.length <= 100, `${id} title length`);
    assert.ok(p.description.length <= 300, `${id} description length`);
    assert.ok(p.alt && p.alt.length <= 500, `${id} alt`);
    if (/\d/.test(p.description)) assert.ok(p.description.includes('Educational, not medical advice.'), `${id} disclaimer`);
  }
});

test('CSV: Pinterest bulk columns, 1 pin a day at 09:00 UTC from 2026-12-19, within 30 days', (t) => {
  if (!existsSync(new URL(BATCH + 'pinterest-bulk.csv', root))) return t.skip('batch not built');
  const [header, ...rows] = parseCsv(read(BATCH + 'pinterest-bulk.csv'));
  assert.deepEqual(header, ['Title', 'Media URL', 'Pinterest board', 'Thumbnail', 'Description', 'Link', 'Publish date', 'Keywords']);
  assert.equal(rows.length, spec.pins.filter((p) => !p.status).length);
  const start = Date.parse('2026-12-19T09:00:00Z');
  rows.forEach((r, i) => {
    assert.equal(Date.parse(`${r[6]}Z`), start + i * 86400000, `row ${i + 1} date`);
    assert.ok(Date.parse(`${r[6]}Z`) <= Date.parse('2027-01-16T09:00:00Z'), 'within 30 days of 2026-12-17');
    assert.match(r[1], /^https:\/\/www\.healthylifesstyles\.com\/pins\/[a-z0-9_-]+\.png$/);
    assert.ok(existsSync(new URL(`public/pins/${r[1].split('/').pop()}`, root)), `public file for ${r[1]}`);
    assert.match(r[5], /^https:\/\/www\.healthylifesstyles\.com\/wellness-hub\/[a-z0-9-]+\?utm_source=pinterest&utm_medium=social&utm_campaign=pins_2027q1&utm_content=[a-z0-9-]+__t[123]_a$/);
    assert.ok(BOARDS.has(r[2]));
    assert.equal(r[3], '', 'Thumbnail stays blank for images');
  });
  const ids = rows.map((r) => r[5].split('utm_content=')[1]);
  for (const blocked of ['how-much-water-should-you-drink-a-day__t1_a', 'how-to-calculate-target-heart-rate-zones-karvonen__t3_a', 'how-much-protein-do-i-need__t2_a']) {
    assert.ok(!ids.includes(blocked), `${blocked} must not be scheduled`);
  }
});
