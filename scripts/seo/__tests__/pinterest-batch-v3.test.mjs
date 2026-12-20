// Offline checks for Pinterest batch v3 (Flow briefs; no network, no media): spec rules and the
// generated brief/review files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const spec = JSON.parse(read('scripts/pinterest/v3/pins-v3.json'));
const DOCS = 'docs/review-20261218/pinterest-batch-v3/';
const DISCLAIMER = 'Educational, not medical advice.';
const FORMATS = ['photo', 'sheet', 'steps', 'compare'];

test('spec: 15 topics x 4 formats; titles <= 100; descriptions ~220 ending with the disclaimer; evidence present', () => {
  assert.equal(spec.topics.length, 15);
  assert.equal(new Set(spec.topics.map((t) => t.slug)).size, 15);
  for (const t of spec.topics) {
    assert.ok(t.board && t.tool.startsWith('Free ') && t.tool.endsWith('calculator'), `${t.slug} tool`);
    for (const k of FORMATS) {
      const p = t[k];
      assert.ok(p, `${t.slug} ${k}`);
      assert.ok(p.title.length <= 100, `${t.slug} ${k} title`);
      assert.ok(p.description.length >= 180 && p.description.length <= 260, `${t.slug} ${k} description ${p.description.length}`);
      assert.ok(p.description.endsWith(DISCLAIMER), `${t.slug} ${k} disclaimer`);
      assert.ok(p.evidence.length > 0, `${t.slug} ${k} evidence`);
    }
    assert.ok(t.sheet.rows ? t.sheet.rows.length <= 4 : t.sheet.steps.length <= 4);
    assert.ok(t.steps.list.length >= 3 && t.steps.list.length <= 5);
    assert.ok(t.compare.left && t.compare.right);
  }
});

test('protein sheet keeps the upper-bound note; steps sheet keeps exact 4.38 mi model inputs', () => {
  const p = spec.topics.find((t) => t.slug === 'how-much-protein-do-i-need');
  assert.equal(p.sheet.note, 'Top of the range is an upper bound, not a default.');
  const s = spec.topics.find((t) => t.slug === 'how-many-calories-burn-walking-10000-steps');
  assert.deepEqual([s.sheet.heightCm, s.sheet.strideFactor], [170, 0.415]);
  assert.equal(((10000 * 1.7 * 0.415) / 1000 / 1.609344).toFixed(2), '4.38');
});

test('flow-briefs.md lists all 60 ready file names with text, prompt, CSV fields and alt text', () => {
  const md = read(`${DOCS}flow-briefs.md`);
  for (const t of spec.topics) for (const k of FORMATS) assert.ok(md.includes(`ready-${t.slug}-${k}.png`), `${t.slug} ${k}`);
  assert.equal((md.match(/\*\*Scene prompt:\*\*/g) || []).length, 60);
  assert.equal((md.match(/\*\*Alt text:\*\*/g) || []).length, 60);
  assert.equal((md.match(/utm_source=pinterest&utm_medium=social&utm_campaign=pins_2027q1/g) || []).length, 60);
  assert.ok(md.includes('scripts/pinterest/logo.png'));
});

test('review: the 53 owner tool sheets are scheduled; the 60 Flow briefs stay held', () => {
  const r = read(`${DOCS}review.md`);
  assert.match(r, /scheduled 53 · held 60/);
  assert.match(r, /7 a day at 01:00, 13:00, 15:00, 17:00, 19:00, 21:00, 23:00 UTC/);
});
