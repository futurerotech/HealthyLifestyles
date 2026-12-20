// Pinterest batch v3: Google Flow briefs + CSV builder (draft only: nothing is uploaded or posted,
// and no image or video is generated here).
//
//   node scripts/pinterest/v3/build-batch-v3.mjs [--today 2026-12-18] [--slots 13:00,15:00,...] [--start YYYY-MM-DDTHH:MM:00 | --after-csv <final v2 CSV>] [--check]
//
// For each topic in pins-v3.json, four pins: photo (photo-hook, one big number), sheet (cheat-sheet
// table), steps (numbered list), compare (two-sided comparison). The builder:
//   1. guards every pin: each evidence quote must be verbatim in the live article and each typed
//      number must appear in that pin's evidence; US units are computed from {{unit:value}} tokens
//      and conv blocks, never typed;
//   2. writes flow-briefs.md with the exact on-image text, button, scene prompt, CSV fields and alt text;
//   3. looks for ready-made images in <out>/ready/ (1000x1500 PNG, named ready-<slug>-<format>.png;
//      ready-<slug>.png counts as the photo pin). Pins with a ready image are scheduled on --slots
//      (default every 2 h, 13:00-01:00 UTC, 7 a day) from the next slot after every Publish date already in
//      docs/review-*/pinterest-batch*/*.csv (or --start); the rest stay held.
// Outputs: docs/review-<today>/pinterest-batch-v3/ only.
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ORIGIN = 'https://www.healthylifesstyles.com';
const ROOT = new URL('../../../', import.meta.url);
const path = (u) => fileURLToPath(u);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const TODAY = arg('today', new Date().toISOString().slice(0, 10));
const OUT_REL = arg('out', `docs/review-${TODAY.replace(/-/g, '')}/pinterest-batch-v3`);
const DOCS = new URL(`${OUT_REL}/`, ROOT);
const READY = new URL('ready/', DOCS);
const DISCLAIMER = 'Educational, not medical advice.';
// Publish slots (UTC, HH:MM). Default: one pin every 2 hours in US daytime, 7 a day.
const SLOTS = arg('slots', '13:00,15:00,17:00,19:00,21:00,23:00,01:00').split(',').map((s) => s.trim()).sort();
if (!SLOTS.length || SLOTS.some((s) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(s))) { console.error('--slots must be HH:MM,HH:MM,...'); process.exit(2); }
const MAX_DAYS_PER_CSV = 30;
const MAX_PINS_PER_CSV = 200;
const FORMATS = ['photo', 'sheet', 'steps', 'compare'];
const FORMAT_NAME = { photo: 'Photo-hook', sheet: 'Cheat sheet', steps: 'Numbered steps', compare: 'Comparison' };
const KEYWORDS = {
  'Healthy Eating': 'healthy eating, nutrition, hydration',
  'Sleep Tips': 'sleep tips, sleep schedule, healthy sleep',
  'Fitness Basics': 'fitness basics, walking, daily steps',
  'Healthy Weight': 'healthy weight, bmi, calorie calculator',
  'Heart Health': 'heart health, heart rate, cardio training',
  'Pregnancy': 'pregnancy, due date, pregnancy calculator',
  'Mental Wellbeing': 'mental health, stress relief, wellbeing',
  "Women's Health": "women's health, menstrual cycle, fertility",
  'Healthy Habits': 'healthy habits, healthy lifestyle, wellness',
};

// ---------- text + evidence guard (same rules as v1/v2) ----------
const norm = (s) => String(s).normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/−/g, '-').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const decode = (s) => s.replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const numbersIn = (s) => [...norm(s).matchAll(/\d+(?:[.,:]\d+)*/g)].map((m) => m[0]);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const numberSupported = (n, evidence) => {
  if (new RegExp(`(?<![\\d.,])${escapeRe(n)}(?![\\d])`).test(evidence)) return true;
  const alt = n.replace(/\.0$/, '');
  if (alt !== n && new RegExp(`(?<![\\d.,])${escapeRe(alt)}(?![\\d.])`).test(evidence)) return true;
  const i = Number(n);
  return Number.isInteger(i) && i <= 12 && new RegExp(`\\b${WORDS[i]}\\b`, 'i').test(evidence);
};
const articles = new Map();
async function article(slug) {
  if (articles.has(slug)) return articles.get(slug);
  const res = await fetch(`${ORIGIN}/wellness-hub/${slug}`);
  if (res.status !== 200) throw new Error(`${slug}: HTTP ${res.status}`);
  const html = await res.text();
  const body = html.slice(html.indexOf('class="wh-prose"'), html.indexOf('wh-sources-title'))
    .replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<div class="wh-embed[\s\S]*?<\/astro-island>/g, ' ')
    .replace(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g, (_, h) => ` §§${h.replace(/<[^>]+>/g, '')}§§ `)
    .replace(/<[^>]+>/g, ' ');
  const value = { text: norm(decode(body).replace(/^[^>]*>/, '')) };
  articles.set(slug, value);
  return value;
}
const sectionAt = (text, i) => ([...text.slice(0, i).matchAll(/§§(.*?)§§/g)].pop()?.[1] || '(introduction)').trim();

// ---------- unit conversions (computed, never typed) ----------
const LB_PER_KG = 2.20462262;
const OZ_PER_L = 33.8140227;
const KM_PER_MI = 1.609344;
const CM_PER_IN = 2.54;
const fmt = (n, d) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const ftIn = (cm) => { const t = Math.round(cm / CM_PER_IN); return `${Math.floor(t / 12)} ft ${t % 12} in`; };
const range = (vals, f) => vals.map(f).join('–');
const US = {
  kg: (v) => `${range(v, (x) => fmt(x * LB_PER_KG, 0))} lb`,
  L: (v) => `${range(v, (x) => fmt(x * OZ_PER_L, 0))} fl oz`,
  'g/kg': (v) => `${range(v, (x) => fmt(x / LB_PER_KG, 2))} g/lb`,
  'ml/kg': (v) => `${range(v, (x) => fmt((x / 1000) * OZ_PER_L / LB_PER_KG, 2))} fl oz/lb`,
  cm: (v) => (v.length === 1 && v[0] >= 120 ? ftIn(v[0]) : `${range(v, (x) => fmt(x / CM_PER_IN, 1))} in`),
  km: (v) => `${range(v, (x) => fmt(x / KM_PER_MI, 2))} mi`,
};
const TOKEN = /\{\{([a-zA-Z/]+):([\d.,]+)(?:[–-]([\d.,]+))?\}\}/g;
const tokenVals = (a, b) => [a, b].filter(Boolean).map((x) => Number(x.replace(/,/g, '')));
const show = (s) => s === undefined ? s : String(s).replace(TOKEN, (_, u, a, b) => {
  if (!US[u]) throw new Error(`unknown unit token ${u}`);
  return `${b ? `${a}–${b}` : a} ${u} (${US[u](tokenVals(a, b))})`;
});
const metricOnly = (s) => s === undefined ? s : String(s).replace(TOKEN, (_, u, a, b) => `${b ? `${a}–${b}` : a} ${u}`);

// ---------- exact on-image text per format ----------
function sheetRows(s) {
  if (s.steps) {
    // Exact model: height × stride factor, no intermediate rounding (10,000 steps = 4.38 mi; the
    // article's 4.39 converts its rounded 7.06 km; owner accepted 4.38 in PR #77).
    const strideM = (s.heightCm * s.strideFactor) / 100;
    return s.steps.map((n, i) => {
      const km = (n * strideM) / 1000;
      return `${fmt(n, 0)} steps — about ${s.kcal[i]} kcal — ${fmt(km, 2)} km (${fmt(km / KM_PER_MI, 2)} mi)`;
    });
  }
  return s.rows.map((r) => [show(r.label), r.side ? `(${show(r.side)})` : '', '—', show(r.metric), r.conv ? `(≈ ${US[r.conv.unit](r.conv.values)})` : '']
    .filter(Boolean).join(' '));
}
function imageLines(kind, p, tool) {
  const button = `${tool} →`;
  if (kind === 'photo') return { headline: show(p.headline), lines: [show(p.number), show(p.subline)], button };
  if (kind === 'sheet') return { headline: show(p.heading), lines: [...sheetRows(p), `Note: ${show(p.note)}`, `Source: ${p.source} · ${DISCLAIMER}`], button };
  if (kind === 'steps') return { headline: show(p.heading), lines: [...p.list.map((t, i) => `${i + 1}. ${show(t)}`), `Source: ${p.source} · ${DISCLAIMER}`], button };
  return { headline: show(p.heading), lines: [`Left: ${show(p.left.label)} — ${show(p.left.value)}`, `Right: ${show(p.right.label)} — ${show(p.right.value)}`, `Note: ${show(p.note)}`, `Source: ${p.source} · ${DISCLAIMER}`], button };
}
const altText = (kind, img) => `${FORMAT_NAME[kind]} pin. ${img.headline}: ${img.lines.filter((l) => !l.startsWith('Source:')).map((l) => l.replace(/^(Left|Right|Note): /, '')).join('; ')}.`.replace(/([.?])[:.]/g, '$1');

// ---------- guard ----------
const typedText = (p) => [p.headline, p.number, p.subline, p.heading, p.note, p.title, p.description,
  ...(p.list || []), ...(p.left ? [p.left.label, p.left.value, p.right.label, p.right.value] : []),
  ...(p.rows || []).flatMap((r) => [r.label, r.side, r.metric, ...(r.conv ? r.conv.values.map(String) : [])]),
  ...(p.steps || []).map((n) => fmt(n, 0)), ...(p.kcal || []).map(String), p.heightCm, p.strideFactor]
  .filter((x) => x !== undefined).map(metricOnly).join(' ');
async function guard(slug, p) {
  const live = await article(slug);
  const errs = [], sections = [];
  for (const q of p.evidence) {
    const i = live.text.indexOf(norm(q));
    if (i < 0) errs.push(`evidence not in live article: "${q.slice(0, 80)}"`); else sections.push(sectionAt(live.text, i));
  }
  const evidence = norm(p.evidence.join(' '));
  for (const n of new Set(numbersIn(typedText(p)))) if (!numberSupported(n, evidence)) errs.push(`number "${n}" not in evidence`);
  if (p.headline && metricOnly(p.headline).split(/\s+/).length > 8) errs.push('headline over 8 words');
  if (p.title.length > 100) errs.push(`title ${p.title.length} > 100`);
  const d = show(p.description);
  if (d.length < 180 || d.length > 260) errs.push(`description ${d.length} chars (target ~220)`);
  if (!d.endsWith(DISCLAIMER)) errs.push('description must end with the disclaimer');
  return { errs, sections: [...new Set(sections)] };
}

const spec = JSON.parse(readFileSync(new URL('scripts/pinterest/v3/pins-v3.json', ROOT), 'utf8'));
const utm = (slug, kind) => `${ORIGIN}/wellness-hub/${slug}?utm_source=pinterest&utm_medium=social&utm_campaign=${spec.campaign}&utm_content=${slug}__${kind}_a`;
const pins = [], skipped = [], problems = [];
for (const t of spec.topics) {
  for (const kind of FORMATS) {
    const p = t[kind];
    const id = `${t.slug}__${kind}`;
    if (!p) { skipped.push({ id, why: 'no verifiable numbers in the article for this format' }); continue; }
    const { errs, sections } = await guard(t.slug, p);
    if (errs.length) { problems.push({ id, errs }); continue; }
    const img = imageLines(kind, p, t.tool);
    pins.push({ id, slug: t.slug, kind, board: t.board, tool: t.tool, scene: t.scene, p, img, alt: altText(kind, img), sections, link: utm(t.slug, kind), title: p.title, description: show(p.description) });
  }
}
if (problems.length) {
  for (const { id, errs } of problems) console.error(`FAILED ${id}\n  - ${errs.join('\n  - ')}`);
  process.exit(1);
}
// ---------- owner-made tool sheets (sheets-v3.json) ----------
// Text comes from the owner's images (no article guard); each link must return 200 or the pin is held.
const SHEETS_FILE = new URL('scripts/pinterest/v3/sheets-v3.json', ROOT);
const sheets = existsSync(SHEETS_FILE) ? JSON.parse(readFileSync(SHEETS_FILE, 'utf8')) : { sheets: [] };
const linkErrors = [];
for (const s of sheets.sheets) {
  const sensitive = sheets.sensitive.some((k) => k.endsWith('-') ? s.slug.startsWith(k) : s.slug === k);
  const ending = sensitive ? 'Educational, not a diagnosis.' : DISCLAIMER;
  const errs = [];
  if (s.title.length > 100) errs.push(`title ${s.title.length} > 100`);
  if (s.description.length > 500) errs.push(`description ${s.description.length} > 500`);
  if (!s.description.endsWith(ending)) errs.push(`description must end with "${ending}"`);
  if (!KEYWORDS[s.board]) errs.push(`unknown board ${s.board}`);
  if (errs.length) { problems.push({ id: `${s.slug}__tool-sheet`, errs }); continue; }
  const page = `${ORIGIN}/tools/${s.tool}`;
  const status = (await fetch(page, { redirect: 'manual' })).status;
  if (status !== 200) linkErrors.push(`${s.slug}: ${page} returned ${status} (held)`);
  pins.push({ id: `${s.slug}__tool-sheet`, slug: s.slug, kind: 'sheet', board: s.board, keywords: s.keywords, title: s.title, description: s.description,
    link: `${page}?${sheets.utm}&utm_content=${s.slug}`, linkOk: status === 200, sections: [`/tools/${s.tool}`], img: { headline: s.title },
    alt: `Cheat sheet pin. ${s.title}. ${s.description.replace(/ Educational, not (medical advice|a diagnosis)\.$/, '')}` });
}
if (problems.length) {
  for (const { id, errs } of problems) console.error(`FAILED ${id}\n  - ${errs.join('\n  - ')}`);
  process.exit(1);
}
if (process.argv.includes('--check')) { console.log(`guard ok: ${pins.length} pins`); process.exit(0); }

// ---------- ready images ----------
const readyFiles = existsSync(READY) ? readdirSync(READY).filter((f) => /^ready-.+\.png$/.test(f)) : [];
const readyErrors = [];
for (const pin of pins) {
  const name = [`ready-${pin.slug}-${pin.kind}.png`, ...(pin.kind === 'photo' ? [`ready-${pin.slug}.png`] : [])].find((f) => readyFiles.includes(f));
  if (!name) continue;
  const m = await sharp(path(new URL(name, READY))).metadata();
  if (m.width !== 1000 || m.height !== 1500) { readyErrors.push(`${name}: ${m.width}x${m.height}, expected 1000x1500 (held)`); continue; }
  if (pin.linkOk === false) continue; // tool page not live: held
  pin.ready = name;
}
const unknownReady = readyFiles.filter((f) => !pins.some((p) => p.ready === f) && !readyErrors.some((e) => e.startsWith(f)));

// ---------- schedule: next free slot after every Publish date already planned ----------
const parseCsv = (text) => {
  const rows = []; let row = [], c = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(c); c = ''; } else if (ch === '\n') { row.push(c); rows.push(row); row = []; c = ''; } else if (ch !== '\r') c += ch;
  }
  if (c || row.length) { row.push(c); rows.push(row); }
  return rows;
};
const planned = [];
const readPlanned = (file, label, text) => {
  const [head, ...rows] = parseCsv(text ?? readFileSync(file, 'utf8'));
  const col = head.indexOf('Publish date');
  if (col < 0) throw new Error(`${label}: no "Publish date" column`);
  for (const r of rows) if (r[col]) planned.push({ at: r[col], from: label });
};
// --after-csv <file>: start after the last pin of that CSV only (e.g. the final rescheduled v2 CSV).
// Otherwise: after the last pin in any earlier batch CSV under docs/review-*/pinterest-batch*/.
const AFTER_CSV = arg('after-csv');
if (AFTER_CSV && /^https:\/\//.test(AFTER_CSV)) {
  const res = await fetch(AFTER_CSV); // e.g. the raw GitHub URL of the final v2 CSV on its own branch
  if (res.status !== 200) throw new Error(`--after-csv ${AFTER_CSV}: HTTP ${res.status}`);
  readPlanned(null, AFTER_CSV, await res.text());
} else if (AFTER_CSV) readPlanned(new URL(AFTER_CSV, ROOT), AFTER_CSV);
else for (const d of readdirSync(new URL('docs/', ROOT)).filter((d) => /^review-\d{8}$/.test(d))) {
  for (const b of readdirSync(new URL(`docs/${d}/`, ROOT)).filter((b) => /^pinterest-batch/.test(b))) {
    const dir = new URL(`docs/${d}/${b}/`, ROOT);
    if (path(dir) === path(DOCS)) continue; // this batch's own CSVs are rebuilt below
    for (const f of readdirSync(dir).filter((f) => /^pinterest-bulk.*\.csv$/.test(f))) readPlanned(new URL(f, dir), `docs/${d}/${b}/${f}`);
  }
}
const lastPlanned = planned.map((x) => x.at).sort().pop();
// Slot times in chronological order, strictly after `after` (or from it, inclusive).
function* slotsAfter(after, inclusive = false) {
  for (let day = Date.parse(`${after.slice(0, 10)}T00:00:00Z`); ; day += 86400000) {
    for (const s of SLOTS) { const at = `${new Date(day).toISOString().slice(0, 10)}T${s}:00`; if (inclusive ? at >= after : at > after) yield at; }
  }
}
const START = arg('start') || slotsAfter([lastPlanned, `${TODAY}T00:00:00`].filter(Boolean).sort().pop()).next().value;
if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(START) || !SLOTS.includes(START.slice(11, 16))) { console.error(`--start must be YYYY-MM-DDTHH:MM:00 on a slot (${SLOTS.join(', ')})`); process.exit(2); }
// Order: take formats in turn and step through topics, so neighbours differ in topic and format.
const ready = pins.filter((p) => p.ready);
const order = [];
const queues = FORMATS.map((k) => ready.filter((p) => p.kind === k));
for (let i = 0; queues.some((q) => q.length); i++) {
  const q = queues[i % FORMATS.length];
  if (q.length) order.push(q.splice(Math.floor(i / FORMATS.length) % q.length, 1)[0]);
}
const slots = slotsAfter(START, true);
order.forEach((p) => { p.publish = slots.next().value; });
const held = pins.filter((p) => !p.ready);

// ---------- outputs ----------
mkdirSync(DOCS, { recursive: true });
const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
const mediaUrl = (f) => `${ORIGIN}/pins/v3/${f}`;
const HEADER = ['Title', 'Media URL', 'Pinterest board', 'Thumbnail', 'Description', 'Link', 'Publish date', 'Keywords'];
// Split into parts of at most MAX_DAYS_PER_CSV distinct dates and MAX_PINS_PER_CSV rows (Pinterest limit).
const chunks = [];
for (const p of order) {
  const cur = chunks[chunks.length - 1];
  const day = p.publish.slice(0, 10);
  if (!cur || cur.length >= MAX_PINS_PER_CSV || (!cur.some((x) => x.publish.startsWith(day)) && new Set(cur.map((x) => x.publish.slice(0, 10))).size >= MAX_DAYS_PER_CSV)) chunks.push([p]);
  else cur.push(p);
}
const parts = chunks.map((rows, k) => {
  const file = `pinterest-bulk-part${k + 1}.csv`;
  writeFileSync(path(new URL(file, DOCS)), csv([HEADER, ...rows.map((p) => [p.title, mediaUrl(p.ready), p.board, '', p.description, p.link, p.publish, p.keywords || KEYWORDS[p.board]])]));
  return { file, from: rows[0].publish.slice(0, 10), to: rows[rows.length - 1].publish.slice(0, 10), rows: rows.length };
});
// Leftover parts from an earlier run are emptied to the header (never deleted), so stale dates are not reused.
for (const f of readdirSync(DOCS).filter((f) => /^pinterest-bulk-part\d+\.csv$/.test(f) && !parts.some((p) => p.file === f))) writeFileSync(path(new URL(f, DOCS)), csv([HEADER]));
writeFileSync(path(new URL('alt-text.csv', DOCS)), csv([
  ['Pin', 'Status', 'Publish date', 'Ready image', 'Alt text'],
  ...pins.map((p) => [p.id, p.ready ? 'scheduled' : 'held', p.publish || '', p.ready || `ready-${p.slug}-${p.kind}.png`, p.alt]),
]));

writeFileSync(path(new URL('flow-briefs.md', DOCS)), [
  '# Pinterest batch v3: Google Flow briefs (draft; nothing generated, uploaded or posted)',
  '',
  `${spec.topics.length} topics × ${FORMATS.length} formats = ${pins.length} pins. Every number in the on-image text, title and description was checked against the live article on ${TODAY} (verbatim quotes; typed numbers present in the quotes). US units in brackets are computed from the metric value.`,
  '',
  '**Rules for every image:** 1000x1500 px (2:3). Put the text exactly as written below; do not change numbers or units. Real logo top-left: `scripts/pinterest/logo.png`. Keep the bottom-right ~200 px clear. Headline at least ~90 px tall at full size, so it stays readable at 236 px wide. Button text exactly as given.',
  '',
  `**Hand-back:** save each finished image as \`${OUT_REL}/ready/<file name shown on the pin>\`, then rerun the builder. Only pins with a ready image get scheduled; all others stay held.`,
  '',
  '**Formats:** photo = full-bleed photo with dark overlay; headline + one big number + subline + button. sheet = light table cards over a soft blurred photo. steps = numbered list cards over a soft blurred photo. compare = two side-by-side panels (left vs right) over a soft blurred photo.',
  '',
  ...spec.topics.flatMap((t, ti) => [
    `## ${ti + 1}. ${t.slug}`,
    '',
    `Board: ${t.board} · Button: "${t.tool} →"`,
    '',
    ...pins.filter((p) => p.slug === t.slug).flatMap((p) => [
      `### ${FORMAT_NAME[p.kind]}: \`ready-${p.slug}-${p.kind}.png\``,
      '',
      '**On-image text (exact):**',
      '',
      `- Headline: ${p.img.headline}`,
      ...p.img.lines.map((l) => `- ${l}`),
      `- Button: ${p.img.button}`,
      '',
      `**Scene prompt:** ${p.kind === 'photo' ? t.scene : `Soft, light, blurred version of this scene as the background, with clean white cards for the text: ${t.scene}`} ${spec.scenePromptSuffix}`,
      '',
      `**CSV:** Title: ${p.title} · Board: ${p.board} · Keywords: ${KEYWORDS[p.board]}`,
      '',
      `Description: ${p.description}`,
      '',
      `Link: ${p.link}`,
      '',
      `**Alt text:** ${p.alt}`,
      '',
      `Source section(s): ${p.sections.join('; ')}`,
      '',
    ]),
  ]),
].join('\n'));

writeFileSync(path(new URL('review.md', DOCS)), [
  '# Pinterest batch v3 (draft, nothing posted)',
  '',
  `Built ${TODAY} by \`node scripts/pinterest/v3/build-batch-v3.mjs\`. No images or videos are generated by code; all pin images come from Google Flow (see flow-briefs.md).`,
  '',
  `Pins ${pins.length} (Flow briefs: ${spec.topics.length} topics × ${FORMATS.join('/')}; owner tool sheets: ${sheets.sheets.length}) · scheduled ${order.length} · held ${held.length} (no ready image) · skipped ${skipped.length}.`,
  '',
  `Schedule: ${SLOTS.length} a day at ${SLOTS.join(', ')} UTC, starting ${START.replace('T', ' ')} (${arg('start') ? 'set by --start' : `next free slot after the last planned pin ${lastPlanned ? lastPlanned.replace('T', ' ') : '(none)'}, from ${planned.length} rows in ${AFTER_CSV || 'earlier batch CSVs'}`}). Rerun with --after-csv <final rescheduled v2 CSV> or --start once v2 is final.`,
  '',
  '## CSV parts (max 30 days of dates and 200 pins each)',
  '',
  ...(parts.length ? parts.map((p) => `- ${p.file}: ${p.rows} pins, ${p.from} → ${p.to}`) : ['- none yet: no ready images. Add images under ready/ and rerun.']),
  '',
  '## Ready-image check',
  '',
  ...(readyErrors.length || unknownReady.length || linkErrors.length ? [...readyErrors.map((e) => `- ${e}`), ...linkErrors.map((e) => `- ${e}`), ...unknownReady.map((f) => `- ${f}: name matches no pin (ignored)`)] : ['- no problems']),
  '',
  '## Pins',
  '',
  '| # | Pin | Status | Publish (UTC) | Board | Headline | Source section(s) |',
  '|---|---|---|---|---|---|---|',
  ...pins.map((p, i) => `| ${i + 1} | ${p.id} | ${p.ready ? 'scheduled' : 'held'} | ${p.publish ? p.publish.replace('T', ' ') : ''} | ${p.board} | ${p.img.headline.replace(/\|/g, '/')} | ${p.sections.join('; ')} |`),
  '',
  '## Notes',
  '',
  "- CSV header matches Pinterest's official sample spreadsheet exactly. Thumbnail is empty (images only).",
  '- Media URL is https://www.healthylifesstyles.com/pins/v3/<ready file>: copy the ready images to public/pins/v3/ in an approved deploy before uploading any CSV part.',
  `- Boards used: ${[...new Set(pins.map((p) => p.board))].join(', ')}. Create any missing board on Pinterest before upload.`,
  '- Alt text has no CSV column: see alt-text.csv.',
  '- Steps cheat sheet distances are exact (170 cm × 0.415): 10,000 steps = 4.38 mi (owner decision in PR #77; the article says 4.39).',
  '',
].join('\n'));

console.log(`pins ${pins.length}, scheduled ${order.length}, held ${held.length}; start ${START}; parts ${parts.map((p) => `${p.file}(${p.rows})`).join(' ') || 'none'}`);
