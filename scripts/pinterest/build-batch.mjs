// Monthly Pinterest batch builder (draft only: nothing is uploaded or posted).
//
//   node scripts/pinterest/build-batch.mjs [--out docs/review-YYYYMMDD/pinterest-batch]
//        [--start 2026-12-19] [--today 2026-12-17] [--max-days 30]
//
// Reads scripts/pinterest/pins.json (pin specs) and the UTM sheet, fetches each live
// article, and refuses any pin whose evidence quote is not verbatim in the live text or
// whose numbers are not in its evidence. Writes pins/*.png, pinterest-bulk.csv (Pinterest
// "Bulk upload Pins" columns), alt-text.csv and review.md, and copies the PNGs to
// public/pins/ so they can be served from the site once a deploy is approved.
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { t1, t2, t3 } from '../growth/pinterest-templates.mjs';

const ORIGIN = 'https://www.healthylifesstyles.com';
const ROOT = new URL('../../', import.meta.url);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const OUT = new URL(`${arg('out', 'docs/review-20261217/pinterest-batch')}/`, ROOT);
const START = arg('start', '2026-12-19');
const TODAY = arg('today', new Date().toISOString().slice(0, 10));
const MAX_DAYS = Number(arg('max-days', '30'));
const UTM_SHEET = new URL(arg('utm', 'docs/review-20261213/pinterest/utm-sheet.csv'), ROOT);
const RENDER = { t1, t2, t3 };
const KIND = { t1: 'answer', t2: 'chart', t3: 'steps' };
const DISCLAIMER = 'Educational, not medical advice.';
const KEYWORDS = {
  'Healthy Eating': 'healthy eating, nutrition, meal planning',
  'Sleep Tips': 'sleep tips, sleep schedule, healthy sleep',
  'Fitness Basics': 'fitness basics, exercise, workout planning',
  'Health Calculators': 'health calculator, free calculator, wellness tools',
};

// --- text helpers -----------------------------------------------------------------------
const norm = (s) => s.normalize('NFKC')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[−]/g, '-').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const decode = (s) => s.replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const numbersIn = (s) => [...norm(s).matchAll(/\d+(?:[.,:]\d+)*/g)].map((m) => m[0]);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const numberSupported = (n, evidence) => {
  if (new RegExp(`(?<![\\d.,])${escapeRe(n)}(?![\\d])`).test(evidence)) return true;
  const i = Number(n);
  return Number.isInteger(i) && i <= 12 && new RegExp(`\\b${WORDS[i]}\\b`, 'i').test(evidence);
};

// --- live article text with section headings ---------------------------------------------
const articles = new Map();
async function article(slug) {
  if (articles.has(slug)) return articles.get(slug);
  const res = await fetch(`${ORIGIN}/wellness-hub/${slug}`);
  if (res.status !== 200) throw new Error(`${slug}: HTTP ${res.status}`);
  const html = await res.text();
  const start = html.indexOf('class="wh-prose"');
  const end = html.indexOf('wh-sources-title');
  if (start < 0 || end < 0) throw new Error(`${slug}: article body not found`);
  const body = html.slice(start, end)
    .replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<div class="wh-embed[\s\S]*?<\/astro-island>/g, ' ')
    .replace(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g, (_, h) => ` §§${h.replace(/<[^>]+>/g, '')}§§ `)
    .replace(/<[^>]+>/g, ' ');
  const text = norm(decode(body).replace(/^[^>]*>/, ''));
  const value = { text, url: `${ORIGIN}/wellness-hub/${slug}` };
  articles.set(slug, value);
  return value;
}
const sectionAt = (text, index) => {
  const before = text.slice(0, index);
  const m = [...before.matchAll(/§§(.*?)§§/g)].pop();
  return m ? m[1].trim() : '(introduction)';
};

// --- UTM sheet ---------------------------------------------------------------------------
const utm = new Map(readFileSync(UTM_SHEET, 'utf8').trim().split(/\r?\n/).slice(1).map((line) => {
  const cols = line.split(',');
  return [cols[6], cols.slice(7).join(',')];
}));

// --- CSV ---------------------------------------------------------------------------------
const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';

// --- build -------------------------------------------------------------------------------
const spec = JSON.parse(readFileSync(new URL('scripts/pinterest/pins.json', ROOT), 'utf8'));
const ready = [], skipped = [], problems = [];
for (const p of spec.pins) {
  const id = `${p.slug}__${p.template}_${spec.variant}`;
  if (p.status === 'published' || p.status === 'blocked') { skipped.push({ id, ...p }); continue; }
  const a = await article(p.slug);
  const errs = [];
  const sections = [];
  for (const q of p.evidence) {
    const i = a.text.indexOf(norm(q));
    if (i < 0) errs.push(`evidence not in live article: "${q.slice(0, 80)}"`);
    else sections.push(sectionAt(a.text, i));
  }
  const evidence = norm(p.evidence.join(' '));
  // Claim-bearing text only: bar geometry (lo/hi) and structural counts such as
  // "in 3 steps" or "3 checks" describe the pin layout, not health figures.
  const shown = JSON.stringify(p.data, (k, v) => (k === 'lo' || k === 'hi' ? undefined : v));
  const pinText = (shown + ' ' + p.title + ' ' + p.description + ' ' + p.alt)
    .replace(/(?:in )?3 (?:simple |gentle )?(?:steps|checks)/gi, ' ');
  for (const n of new Set(numbersIn(pinText))) if (!numberSupported(n, evidence)) errs.push(`number "${n}" not in evidence`);
  if (p.title.length > 100) errs.push(`title ${p.title.length} > 100`);
  if (p.description.length > 300) errs.push(`description ${p.description.length} > 300`);
  if (numbersIn(p.description).length && !p.description.includes(DISCLAIMER)) errs.push('missing disclaimer');
  if (!KEYWORDS[p.board]) errs.push(`unknown board "${p.board}"`);
  const link = utm.get(id);
  if (!link) errs.push(`no UTM row for ${id}`);
  else if (!link.startsWith(`${a.url}?utm_source=pinterest&`)) errs.push(`UTM link does not match article: ${link}`);
  if (errs.length) { problems.push({ id, errs }); continue; }
  ready.push({ id, ...p, link, sections: [...new Set(sections)], file: `${p.template}-${KIND[p.template]}__${p.slug}.png` });
}
if (problems.length) {
  for (const { id, errs } of problems) console.error(`REFUSED ${id}\n  - ${errs.join('\n  - ')}`);
  process.exit(1);
}

// One pin per day at 09:00 UTC, interleaved by template so one article is not repeated
// on consecutive days, and never more than MAX_DAYS ahead of today.
const order = ['t1', 't2', 't3'].flatMap((t) => ready.filter((p) => p.template === t));
const day = 86400000;
const limit = Date.parse(`${TODAY}T00:00:00Z`) + MAX_DAYS * day;
const scheduled = [], deferred = [];
order.forEach((p, i) => {
  const at = Date.parse(`${START}T09:00:00Z`) + i * day;
  (at <= limit ? scheduled : deferred).push({ ...p, publish: at <= limit ? new Date(at).toISOString().slice(0, 19) : '' });
});

mkdirSync(new URL('pins/', OUT), { recursive: true });
mkdirSync(new URL('public/pins/', ROOT), { recursive: true });
for (const p of order) {
  const png = new URL(`pins/${p.file}`, OUT);
  await sharp(Buffer.from(RENDER[p.template](p.data))).png({ compressionLevel: 9 }).toFile(fileURLToPath(png));
  copyFileSync(png, new URL(`public/pins/${p.file}`, ROOT));
}

// Columns and order from Pinterest's "Bulk upload Pins" help article (2026-12-17).
writeFileSync(new URL('pinterest-bulk.csv', OUT), csv([
  ['Title', 'Media URL', 'Pinterest board', 'Thumbnail', 'Description', 'Link', 'Publish date', 'Keywords'],
  ...scheduled.map((p) => [p.title, `${ORIGIN}/pins/${p.file}`, p.board, '', p.description, p.link, p.publish, KEYWORDS[p.board]]),
]));
writeFileSync(new URL('alt-text.csv', OUT), csv([
  ['Publish date', 'Title', 'Media URL', 'Alt text'],
  ...scheduled.map((p) => [p.publish, p.title, `${ORIGIN}/pins/${p.file}`, p.alt]),
]));

const md = [
  `# Pinterest batch ${START} (draft, nothing posted)`,
  '',
  `Generated by \`scripts/pinterest/build-batch.mjs\` on ${TODAY} from the live articles. Every evidence quote was found verbatim in the live text and every number on a pin appears in its evidence.`,
  '',
  `Scheduled: ${scheduled.length} · deferred (beyond ${MAX_DAYS} days): ${deferred.length} · skipped: ${skipped.length}`,
  '',
  '| # | Publish (UTC) | Pin | Board | Article | Claims on the pin | Source section(s) |',
  '|---|---|---|---|---|---|---|',
  ...scheduled.map((p, i) => {
    const claims = p.template === 't2'
      ? p.data.rows.map((r) => `${r.label}: ${r.text} ${p.data.unit}`).join('; ')
      : p.template === 't1' ? [p.data.answer, ...p.data.bullets].join('; ') : p.data.steps.join('; ');
    return `| ${i + 1} | ${p.publish.replace('T', ' ')} | ${p.file} | ${p.board} | ${p.slug} | ${claims.replace(/\|/g, '/')} | ${p.sections.join('; ')} |`;
  }),
  '',
  '## Skipped',
  '',
  ...skipped.map((p) => `- \`${p.id}\` (${p.status}): ${p.reason}`),
  ...(deferred.length ? ['', '## Deferred to next batch', '', ...deferred.map((p) => `- \`${p.id}\``)] : []),
  '',
  '## Assumptions and open questions',
  '',
  '- **CSV columns** follow the Pinterest help article "Bulk upload Pins" (help.pinterest.com/en/business/article/bulk-upload-video-pins, read 2026-12-17): Title, Media URL, Pinterest board, Thumbnail, Description, Link, Publish date, Keywords. The linked sample spreadsheet could not be downloaded; the owner should compare its header row before uploading.',
  "- **Publish date** is UTC in the article's example format (YYYY-MM-DDTHH:MM:SS). The article states no maximum scheduling window; this batch stays within 30 days.",
  '- **Media URL** points to https://www.healthylifesstyles.com/pins/<file>.png. The files are added under public/pins/ in this PR; they return 404 until a deploy is approved, so do not upload the CSV before then.',
  '- **Board** names are the four existing boards; Pinterest creates a board if the name does not match exactly.',
  '- **Alt text** has no CSV column (per the article); see alt-text.csv.',
  '',
  '## Alt text',
  '',
  'The Pinterest CSV has no alt-text column, so alt text is in `alt-text.csv` for entry in Pinterest after import.',
  '',
  ...scheduled.map((p) => `- ${p.file}: ${p.alt}`),
  '',
].join('\n');
writeFileSync(new URL('review.md', OUT), md);
console.log(`scheduled ${scheduled.length}, deferred ${deferred.length}, skipped ${skipped.length} (${skipped.map((s) => `${s.id}=${s.status}`).join(', ')})`);
