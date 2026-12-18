// Offline checks for Pinterest batch v2 (no network): spec rules, protein content rule,
// CSV shape/schedule, media only under public/pins/v2/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const spec = JSON.parse(read('scripts/pinterest/v2/pins-v2.json'));
const DOCS = 'docs/review-20261217/pinterest-batch-v2/';
const DISCLAIMER = 'Educational, not medical advice.';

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

test('ready-made photo pins: 1000x1500 PNGs present in backgrounds', async () => {
  const { default: sharp } = await import('sharp');
  for (const a of spec.articles) {
    const m = await sharp(fileURLToPath(new URL(`scripts/pinterest/backgrounds/${a.photo.readyMade}`, root))).metadata();
    assert.deepEqual([m.width, m.height], [1000, 1500], a.photo.readyMade);
    assert.ok(a.photo.imageText.length > 0);
  }
});

test('spec: 4 articles x 3 formats; headlines <= 8 words; descriptions ~220 chars ending with the disclaimer', () => {
  assert.equal(spec.articles.length, 4);
  for (const a of spec.articles) {
    for (const k of ['photo', 'sheet', 'video']) {
      const it = a[k];
      assert.ok(it, `${a.slug} ${k}`);
      if (it.headline) assert.ok(it.headline.split(/\s+/).length <= 8, `${a.slug} ${k} headline`);
      assert.ok(it.description.length >= 180 && it.description.length <= 260, `${a.slug} ${k} description length ${it.description.length}`);
      assert.ok(it.description.endsWith(DISCLAIMER), `${a.slug} ${k} disclaimer`);
      assert.ok(it.title.length <= 100);
      assert.ok(it.evidence.length > 0);
    }
    if (a.sheet.rows) assert.ok(a.sheet.rows.length <= 4);
  }
});

test('protein: sheet and video carry RDA 0.8, 1.0-1.2, 1.4-2.0, 1.6-2.4 and the upper-bound note; photo is the owner pin', () => {
  const p = spec.articles.find((a) => a.slug === 'how-much-protein-do-i-need');
  const rows = p.sheet.rows.map((r) => r.value ?? `${r.lo}-${r.hi}`).join(' ');
  for (const v of ['0.8', '1-1.2', '1.4-2', '1.6-2.4']) assert.ok(rows.includes(v), v);
  assert.equal(p.sheet.note, 'Top of the range is an upper bound, not a default.');
  const bars = p.video.bars.map((b) => (b.lo === b.hi ? b.lo.toFixed(1) : `${b.lo.toFixed(1)}–${b.hi.toFixed(1)}`));
  assert.deepEqual(bars, ['0.8', '1.0–1.2', '1.4–2.0', '1.6–2.4']);
  assert.equal(p.video.lines.join(' '), 'Top of the range is an upper bound, not a default.');
  assert.equal(p.video.hero, 0.8);
  assert.equal(p.photo.readyMade, 'ready-protein.png');
  for (const v of ['0.8', '1.0–1.2', '1.4–2.0', '1.6–2.4', 'upper bound']) assert.ok(p.photo.description.includes(v), `photo description ${v}`);
});

test('outputs: CSV columns, increasing dates on the default slots, video rows have a thumbnail, media only in public/pins/v2', (t) => {
  if (!existsSync(new URL(DOCS + 'pinterest-bulk.csv', root))) return t.skip('batch not built');
  const [header, ...rows] = parseCsv(read(DOCS + 'pinterest-bulk.csv'));
  assert.deepEqual(header, ['Title', 'Media URL', 'Pinterest board', 'Thumbnail', 'Description', 'Link', 'Publish date', 'Keywords']);
  assert.equal(rows.length, 12);
  const SLOTS = ['13:00', '15:00', '17:00', '19:00', '21:00', '23:00', '01:00'];
  rows.forEach((r, i) => {
    if (i) assert.ok(r[6] > rows[i - 1][6], `${r[6]} after ${rows[i - 1][6]}`);
    assert.ok(SLOTS.includes(r[6].slice(11, 16)) && r[6].endsWith(':00'), r[6]);
    const file = r[1].split('/pins/v2/')[1];
    assert.ok(existsSync(new URL(`public/pins/v2/${file}`, root)), file);
    if (file.endsWith('.mp4')) assert.match(r[3], /\/pins\/v2\/v2-video__[a-z0-9-]+\.thumb\.png$/);
    else assert.equal(r[3], '');
  });
  const docsMedia = readdirSync(new URL(DOCS, root)).filter((f) => /\.(png|mp4)$/.test(f));
  assert.deepEqual(docsMedia, ['contact-sheet-236px.png'], 'no duplicate media under docs');
});
