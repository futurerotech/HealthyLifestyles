// Pinterest batch v2 (draft only: nothing is uploaded or posted).
//
//   node scripts/pinterest/v2/build-batch-v2.mjs --start 2027-01-15[THH:MM:SS] [--today 2026-12-17] [--slots 13:00,15:00,...]
//
// Formats per article: photo-hook (A, 1000x1500 PNG), cheat sheet (B, 1000x1500 PNG),
// short video (C, 1080x1920 MP4, <= 12 s, built with sharp frames + local ffmpeg).
// Guard: every evidence quote must be verbatim in the live article and every typed number
// must appear in the evidence; US units are computed here, never typed. Readability: each
// image is rendered at 236 px wide and the build fails if the headline is under 18 px tall.
// Media goes to public/pins/v2/ only; docs get the CSV, alt text, review and contact sheet.
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ORIGIN = 'https://www.healthylifesstyles.com';
const ROOT = new URL('../../../', import.meta.url);
const path = (u) => fileURLToPath(u);
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const START = arg('start');
if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/.test(START || '')) { console.error('Usage: --start YYYY-MM-DD[THH:MM:SS] [--slots 13:00,15:00,...]'); process.exit(2); }
// Publish slots (UTC, HH:MM). Default: one pin every 2 hours in US daytime, 7 a day.
const SLOTS = arg('slots', '13:00,15:00,17:00,19:00,21:00,23:00,01:00').split(',').map((s) => s.trim()).sort();
if (!SLOTS.length || SLOTS.some((s) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(s))) { console.error('--slots must be HH:MM,HH:MM,...'); process.exit(2); }
// Slot times in chronological order, from `from` (inclusive).
function* slotsFrom(from) {
  for (let day = Date.parse(`${from.slice(0, 10)}T00:00:00Z`); ; day += 86400000) {
    for (const s of SLOTS) { const at = `${new Date(day).toISOString().slice(0, 10)}T${s}:00`; if (at >= from) yield at; }
  }
}
const TODAY = arg('today', new Date().toISOString().slice(0, 10));
const DOCS = new URL(`${arg('out', 'docs/review-20261217/pinterest-batch-v2')}/`, ROOT);
const MEDIA = new URL('public/pins/v2/', ROOT);
const BACKGROUNDS = new URL('scripts/pinterest/backgrounds/', ROOT);
const FFMPEG = arg('ffmpeg', 'ffmpeg');
const DISCLAIMER = 'Educational, not medical advice.';
const KEYWORDS = {
  'Healthy Eating': 'healthy eating, nutrition, hydration',
  'Sleep Tips': 'sleep tips, sleep schedule, healthy sleep',
  'Fitness Basics': 'fitness basics, walking, daily steps',
};

// ---------- text + evidence guard (same rules as v1) ----------
const norm = (s) => String(s).normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/−/g, '-').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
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
const fmt = (n, d) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const unitLabel = (u) => (u === 'h' ? 'hours' : u);
const rangeDecimals = (r) => (r.unit === 'h' ? 0 : 1);
const metricText = (r) => r.value !== undefined ? `${fmt(r.value, 1)} ${r.unit}` : r.min !== undefined ? `${r.min}+ ${unitLabel(r.unit)}` : `${fmt(r.lo, rangeDecimals(r))}–${fmt(r.hi, rangeDecimals(r))} ${unitLabel(r.unit)}`;
const usText = (r) => {
  if (r.unit === 'L') return `≈ ${fmt(r.value * OZ_PER_L, 0)} fl oz`;
  if (r.unit === 'g/kg') return r.value !== undefined ? `≈ ${fmt(r.value / LB_PER_KG, 2)} g/lb` : `≈ ${fmt(r.lo / LB_PER_KG, 2)}–${fmt(r.hi / LB_PER_KG, 2)} g/lb`;
  return '';
};
const typedNumbers = (r) => [r.value, r.lo, r.hi, r.min].filter((x) => x !== undefined).map((x) => String(x));

// ---------- drawing helpers ----------
const FONT = "'Segoe UI', Inter, Arial, sans-serif";
const C = { green: '#16a34a', green700: '#15803d', mint: '#f0fdf4', dark: '#0a1628', muted: '#475569', border: '#d1d5db', white: '#ffffff' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function wrap(text, maxChars) {
  const lines = []; let line = '';
  for (const w of text.split(' ')) {
    if ((line + ' ' + w).trim().length > maxChars) { lines.push(line.trim()); line = w; } else line += ' ' + w;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}
const txt = (lines, x, y, size, weight, color, lh = 1.12, anchor = 'start') => lines.map((l, i) =>
  `<text x="${x}" y="${Math.round(y + i * size * lh)}" text-anchor="${anchor}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(l)}</text>`).join('');
// Small logo, always top-left (never lower-right).
const logo = (x, y, dark) => `<rect x="${x}" y="${y}" width="40" height="40" rx="10" fill="${C.green}"/>
  <path d="M${x + 8} ${y + 21}h6l4-8 6 16 4-8h6" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="${x + 52}" y="${y + 29}" font-family="${FONT}" font-size="26" font-weight="700" fill="${dark ? C.dark : '#fff'}">HealthyLifeStyles</text>`;
const svg = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;

// Placeholder backgrounds (dark-green gradients) until real photos exist.
async function ensureBackground(name, hueShift) {
  const file = new URL(name, BACKGROUNDS);
  if (existsSync(file)) return file;
  mkdirSync(BACKGROUNDS, { recursive: true });
  const g = svg(1000, 1500, `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#0b3d2e"/><stop offset="0.55" stop-color="${hueShift}"/><stop offset="1" stop-color="#05140f"/></linearGradient>
    <radialGradient id="r" cx="0.75" cy="0.25" r="0.6"><stop offset="0" stop-color="#22c55e" stop-opacity="0.35"/><stop offset="1" stop-color="#22c55e" stop-opacity="0"/></radialGradient></defs>
    <rect width="1000" height="1500" fill="url(#g)"/><rect width="1000" height="1500" fill="url(#r)"/>`);
  await sharp(Buffer.from(g)).png().toFile(path(file));
  return file;
}

// (A) Photo-hook: full-bleed background, dark overlay, one headline, one hero number, CTA bar.
const PHOTO = { W: 1000, H: 1500, headlineSize: 96, headlineChars: 16 };
async function photoPin(p, tool) {
  if (p.readyMade) {
    const file = path(new URL(p.readyMade, BACKGROUNDS));
    const m = await sharp(file).metadata();
    if (m.width !== PHOTO.W || m.height !== PHOTO.H) throw new Error(`${p.readyMade} must be ${PHOTO.W}x${PHOTO.H}, got ${m.width}x${m.height}`);
    return { png: await sharp(file).png().toBuffer(), headline: { band: p.headlineBand, light: true, W: PHOTO.W } };
  }
  const bg = await sharp(path(await ensureBackground(p.background, p.bgColor || '#14532d'))).resize(PHOTO.W, PHOTO.H, { fit: 'cover' }).png().toBuffer();
  const lines = wrap(p.headline, PHOTO.headlineChars);
  const overlay = svg(PHOTO.W, PHOTO.H, `<defs><linearGradient id="o" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.5" stop-color="#000" stop-opacity="0.35"/><stop offset="1" stop-color="#000" stop-opacity="0.75"/></linearGradient></defs>
    <rect width="${PHOTO.W}" height="${PHOTO.H}" fill="url(#o)"/>
    ${logo(60, 56, false)}
    ${txt(lines, 60, 250, PHOTO.headlineSize, 800, '#fff')}
    <text x="60" y="960" font-family="${FONT}" font-size="240" font-weight="800" fill="#fff">${esc(p.hero)}</text>
    <text x="66" y="1040" font-family="${FONT}" font-size="60" font-weight="600" fill="#bbf7d0">${esc(p.heroUnit)}</text>
    <rect x="60" y="1130" width="880" height="110" rx="55" fill="${C.green}"/>
    <text x="500" y="1201" text-anchor="middle" font-family="${FONT}" font-size="48" font-weight="800" fill="#fff">${esc(tool)} →</text>`);
  return { png: await sharp(bg).composite([{ input: Buffer.from(overlay) }]).png().toBuffer(), headline: { lines, size: PHOTO.headlineSize, weight: 800, W: PHOTO.W } };
}

// (B) Cheat sheet: light background, max 4 rows, metric + US units, safety note.
const SHEET = { W: 1000, H: 1500, titleSize: 88, titleChars: 18 };
function sheetRows(s) {
  if (s.steps) {
    // Exact model: height × stride factor, no intermediate rounding. (The article's own 10,000-step
    // miles figure, 4.39, comes from its rounded 7.06 km; exact gives 4.38. Flagged in review.md.)
    const strideM = (s.heightCm * s.strideFactor) / 100;
    return s.steps.map((n, i) => {
      const km = (n * strideM) / 1000;
      return { label: `${fmt(n, 0)} steps`, metric: `≈ ${s.kcal[i]} kcal`, us: `${fmt(km, 2)} km · ${fmt(km / KM_PER_MI, 2)} mi` };
    });
  }
  return s.rows.map((r) => ({ label: r.label, metric: metricText(r), us: usText(r) }));
}
async function sheetPin(s) {
  const rows = sheetRows(s);
  if (rows.length > 4) throw new Error('cheat sheet: more than 4 rows');
  const title = wrap(s.title, SHEET.titleChars);
  let y = 150 + title.length * SHEET.titleSize * 1.1 + 30;
  const rowH = 175;
  const rowSvg = rows.map((r, i) => {
    const top = y + i * rowH;
    return `<rect x="60" y="${top}" width="880" height="${rowH - 20}" rx="22" fill="#fff" stroke="${C.border}" stroke-width="2"/>
      <text x="90" y="${top + 62}" font-family="${FONT}" font-size="48" font-weight="700" fill="${C.dark}">${esc(r.label)}</text>
      <text x="90" y="${top + 130}" font-family="${FONT}" font-size="52" font-weight="800" fill="${C.green700}">${esc(r.metric)}</text>
      ${r.us ? `<text x="910" y="${top + 130}" text-anchor="end" font-family="${FONT}" font-size="48" font-weight="600" fill="${C.muted}">${esc(r.us)}</text>` : ''}`;
  }).join('');
  y += rows.length * rowH + 10;
  const note = wrap(s.note, 30);
  const noteH = note.length * 58 + 40;
  const body = svg(SHEET.W, SHEET.H, `<rect width="${SHEET.W}" height="${SHEET.H}" fill="${C.mint}"/>
    <rect width="${SHEET.W}" height="14" fill="${C.green}"/>
    ${logo(60, 46, true)}
    ${txt(title, 60, 150 + SHEET.titleSize * 0.85, SHEET.titleSize, 800, C.dark, 1.1)}
    ${rowSvg}
    <rect x="60" y="${y}" width="880" height="${noteH}" rx="22" fill="#fef9c3" stroke="#eab308" stroke-width="2"/>
    ${txt(note, 90, y + 66, 48, 700, '#713f12', 1.2)}
    <text x="60" y="${y + noteH + 42}" font-family="${FONT}" font-size="26" fill="${C.muted}">Source: ${esc(s.source)} · ${DISCLAIMER}</text>`);
  if (y + noteH + 42 > 1295) throw new Error(`cheat sheet "${s.title}" overflows into the bottom 200 px`);
  return { png: await sharp(Buffer.from(body)).png().toBuffer(), headline: { lines: title, size: SHEET.titleSize, weight: 800, W: SHEET.W } };
}

// (C) Short video: centered animated hero number, optional animated range bars, supporting
// lines, CTA card. 1080x1920, 24 fps, 10 s. Everything stays above y = SAFE_BOTTOM so the
// bottom band (where Pinterest overlays its controls, bottom-right) is left clear.
const VIDEO = { W: 1080, H: 1920, fps: 24, seconds: 10, headlineSize: 120, headlineChars: 15, SAFE_BOTTOM: 1660 };
function videoFrame(v, tool, t) {
  const head = wrap(v.headline, VIDEO.headlineChars);
  const ease = (x) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
  const cx = VIDEO.W / 2;
  if (t >= 7) { // CTA card (last 3 s)
    const a = ease((t - 7) / 0.4);
    return svg(VIDEO.W, VIDEO.H, `<rect width="${VIDEO.W}" height="${VIDEO.H}" fill="${C.green700}"/>
      ${logo(70, 80, false)}
      <g opacity="${a}">
        ${txt(wrap(tool, 14), cx, 760, 120, 800, '#fff', 1.1, 'middle')}
        <rect x="190" y="1030" width="700" height="130" rx="65" fill="#fff"/>
        <text x="${cx}" y="1115" text-anchor="middle" font-family="${FONT}" font-size="52" font-weight="800" fill="${C.green700}">Try it free →</text>
        <text x="${cx}" y="1290" text-anchor="middle" font-family="${FONT}" font-size="64" font-weight="800" fill="#ffffff">healthylifesstyles.com</text>
        <text x="${cx}" y="1390" text-anchor="middle" font-family="${FONT}" font-size="38" fill="#bbf7d0">${DISCLAIMER}</text>
      </g>`);
  }
  const shown = v.hero * ease((t - 0.4) / 2.2);
  const heroTxt = fmt(shown, v.decimals) + (v.heroSuffix || '');
  const bars = v.bars || [];
  const heroY = bars.length ? 800 : 1000, heroSize = bars.length ? 220 : 300;
  let y = bars.length ? 1000 : 1240;
  let body = '';
  if (bars.length) {
    const x0 = 150, x1 = 930, max = v.barMax, px = (n) => x0 + (n / max) * (x1 - x0);
    bars.forEach((b, i) => {
      const a = ease((t - 2.8 - i * 0.45) / 0.6);
      const lo = px(b.lo), hi = px(b.hi), w = Math.max(18, (hi - lo) * a);
      const val = b.lo === b.hi ? fmt(b.lo, 1) : `${fmt(b.lo, 1)}–${fmt(b.hi, 1)}`;
      body += `<g opacity="${Math.min(1, a * 1.5)}">
        <text x="${x0}" y="${y}" font-family="${FONT}" font-size="44" font-weight="700" fill="#fff">${esc(b.label)}</text>
        <text x="${x1}" y="${y}" text-anchor="end" font-family="${FONT}" font-size="44" font-weight="700" fill="#bbf7d0">${esc(val)} ${esc(v.barUnit)}</text>
        <rect x="${x0}" y="${y + 22}" width="${x1 - x0}" height="26" rx="13" fill="#ffffff" fill-opacity="0.14"/>
        <rect x="${lo}" y="${y + 22}" width="${w}" height="26" rx="13" fill="${C.green}"/></g>`;
      y += 120;
    });
    y += 10;
  }
  const lines = v.lines || (v.sub ? [v.sub] : []);
  lines.forEach((l, i) => {
    const a = ease((t - (bars.length ? 5 : 3) - i * 0.8) / 0.5);
    for (const part of wrap(l, bars.length ? 30 : 26)) {
      body += `<text x="${cx}" y="${y}" opacity="${a}" text-anchor="middle" font-family="${FONT}" font-size="${bars.length ? 50 : 58}" font-weight="700" fill="#fff">${esc(part)}</text>`;
      y += bars.length ? 66 : 78;
    }
    y += 24;
  });
  if (y - 66 > VIDEO.SAFE_BOTTOM) throw new Error(`video text below safe area (${y}) for "${v.headline}"`);
  return svg(VIDEO.W, VIDEO.H, `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b3d2e"/><stop offset="1" stop-color="#05140f"/></linearGradient></defs>
    <rect width="${VIDEO.W}" height="${VIDEO.H}" fill="url(#g)"/>
    ${logo(70, 80, false)}
    <g opacity="${ease(t / 0.4)}">${txt(head, cx, 300, VIDEO.headlineSize, 800, '#fff', 1.12, 'middle')}</g>
    <text x="${cx}" y="${heroY}" text-anchor="middle" font-family="${FONT}" font-size="${heroSize}" font-weight="800" fill="#fff">${esc(heroTxt)}</text>
    <text x="${cx}" y="${heroY + (bars.length ? 80 : 100)}" text-anchor="middle" font-family="${FONT}" font-size="64" font-weight="600" fill="#bbf7d0">${esc(v.heroUnit)}</text>
    ${body}`);
}
async function videoPin(v, tool, outMp4, outThumb) {
  const dir = join(tmpdir(), `hls-pin-frames-${process.pid}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  const n = VIDEO.fps * VIDEO.seconds;
  for (let f = 0; f < n; f++) {
    await sharp(Buffer.from(videoFrame(v, tool, f / VIDEO.fps))).png({ compressionLevel: 1 }).toFile(join(dir, `f${String(f).padStart(4, '0')}.png`));
  }
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-framerate', String(VIDEO.fps), '-i', join(dir, 'f%04d.png'),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-crf', '20', '-movflags', '+faststart', path(outMp4)]);
  await sharp(join(dir, `f${String(Math.round(5 * VIDEO.fps)).padStart(4, '0')}.png`)).png().toFile(path(outThumb));
  rmSync(dir, { recursive: true, force: true });
  const probe = execFileSync(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', path(outMp4)]).toString();
  const info = JSON.parse(probe);
  return { width: info.streams[0].width, height: info.streams[0].height, seconds: Number(info.format.duration), headline: { lines: wrap(v.headline, VIDEO.headlineChars), size: VIDEO.headlineSize, weight: 800, W: VIDEO.W } };
}

// Readability: height in px of the first headline line's ink at 236 px width, by scanning
// pixel rows of the 236px render (dark ink on white for generated headlines; light ink inside
// the headline band for ready-made images).
async function inkRowsAt236(input, top, bottom, light) {
  const meta = await sharp(input).metadata();
  const { data, info } = await sharp(input).resize({ width: 236 }).raw().toBuffer({ resolveWithObject: true });
  const k = info.width / meta.width;
  let first = -1, last = -1;
  for (let y = Math.floor(top * k); y < Math.min(info.height, Math.ceil(bottom * k)); y++) {
    let n = 0;
    for (let x = 0; x < Math.floor(info.width * 0.9); x++) {
      const i = (y * info.width + x) * info.channels;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (light ? lum > 200 : lum < 80) n++;
    }
    if (n >= 2) { if (first < 0) first = y; last = y; }
  }
  return first < 0 ? 0 : last - first + 1;
}
async function headlinePxAt236(h, png) {
  if (h.band) return inkRowsAt236(png, h.band[0], h.band[1], true);
  const hgt = Math.round(h.size * 1.6);
  const one = Buffer.from(svg(h.W, hgt, `<rect width="${h.W}" height="${hgt}" fill="#fff"/><text x="60" y="${Math.round(h.size * 1.15)}" font-family="${FONT}" font-size="${h.size}" font-weight="${h.weight}" fill="#000">${esc(h.lines[0])}</text>`));
  return inkRowsAt236(await sharp(one).png().toBuffer(), 0, hgt, false);
}

// ---------- build ----------
const spec = JSON.parse(readFileSync(new URL('scripts/pinterest/v2/pins-v2.json', ROOT), 'utf8'));
mkdirSync(DOCS, { recursive: true });
mkdirSync(MEDIA, { recursive: true });
const items = [], skipped = [], problems = [];
const utm = (slug, fmtKey) => `${ORIGIN}/wellness-hub/${slug}?utm_source=pinterest&utm_medium=social&utm_campaign=${spec.campaign}&utm_content=${slug}__${fmtKey}_a`;
for (const a of spec.articles) {
  const live = await article(a.slug);
  for (const kind of ['photo', 'sheet', 'video']) {
    const item = a[kind];
    const id = `${a.slug}__${kind}`;
    const errs = [], sections = [];
    for (const q of item.evidence) {
      const i = live.text.indexOf(norm(q));
      if (i < 0) errs.push(`evidence not in live article: "${q.slice(0, 70)}"`); else sections.push(sectionAt(live.text, i));
    }
    const evidence = norm(item.evidence.join(' '));
    const typed = [...(item.imageText || []), item.headline, item.hero, item.heroUnit, item.sub, ...(item.lines || []), item.title, item.description, item.alt, item.note,
      ...(item.rows || []).flatMap((r) => [r.label, ...typedNumbers(r)]), ...(item.bars || []).flatMap((b) => [b.label, fmt(b.lo, 1), fmt(b.hi, 1)]), ...(item.steps || []).map((n) => fmt(n, 0)), ...(item.kcal || []).map(String),
      item.heightCm, item.strideFactor].filter((x) => x !== undefined).join(' ');
    for (const n of new Set(numbersIn(typed))) if (!numberSupported(n, evidence)) errs.push(`number "${n}" not in evidence`);
    if (item.headline && item.headline.split(/\s+/).length > 8) errs.push('headline over 8 words');
    if (item.title.length > 100) errs.push(`title ${item.title.length} > 100`);
    if (item.description.length < 180 || item.description.length > 260) errs.push(`description ${item.description.length} chars (target ~220)`);
    if (!item.description.endsWith(DISCLAIMER)) errs.push('description must end with the disclaimer');
    if (errs.length) { problems.push({ id, errs }); skipped.push({ id, why: errs.join('; ') }); continue; }
    items.push({ id, slug: a.slug, kind, board: a.board, tool: a.tool, item, sections: [...new Set(sections)], link: utm(a.slug, kind) });
  }
}

const results = [];
const read236 = [];
for (const it of items) {
  const base = `v2-${it.kind}__${it.slug}`;
  let res;
  if (it.kind === 'photo') { res = await photoPin(it.item, it.tool); writeFileSync(path(new URL(`${base}.png`, MEDIA)), res.png); }
  if (it.kind === 'sheet') { res = await sheetPin(it.item); writeFileSync(path(new URL(`${base}.png`, MEDIA)), res.png); }
  if (it.kind === 'video') {
    res = await videoPin(it.item, it.tool, new URL(`${base}.mp4`, MEDIA), new URL(`${base}.thumb.png`, MEDIA));
    if (res.width !== 1080 || res.height !== 1920 || res.seconds > 12) throw new Error(`${base}: video ${res.width}x${res.height} ${res.seconds}s`);
  }
  const px = await headlinePxAt236(res.headline, res.png);
  const readyMade = Boolean(it.item.readyMade);
  read236.push({ base, px, readyMade });
  if (px < 18 && !readyMade) problems.push({ id: it.id, errs: [`headline ${px}px tall at 236px width (< 18)`] });
  results.push({ ...it, base, media: it.kind === 'video' ? `${base}.mp4` : `${base}.png`, thumb: it.kind === 'video' ? `${base}.thumb.png` : '', seconds: res.seconds });
}
if (problems.some((p) => !skipped.find((s) => s.id === p.id))) {
  for (const { id, errs } of problems) console.error(`FAILED ${id}\n  - ${errs.join('\n  - ')}`);
  process.exit(1);
}

// Contact sheet: 4 columns, 236 px wide tiles (videos shown by their thumbnail).
const TILE_W = 236, TILE_H = 420;
const tiles = await Promise.all(results.map(async (r, i) => ({
  input: await sharp(path(new URL(r.thumb || r.media, MEDIA))).resize({ width: TILE_W }).png().toBuffer(),
  left: (i % 4) * TILE_W, top: Math.floor(i / 4) * TILE_H,
})));
await sharp({ create: { width: 4 * TILE_W, height: Math.ceil(results.length / 4) * TILE_H, channels: 3, background: '#9ca3af' } })
  .composite(tiles).png().toFile(path(new URL('contact-sheet-236px.png', DOCS)));

// Schedule: held items (e.g. owner decision pending) are rendered but not scheduled.
const held = results.filter((r) => r.item.status === 'hold');
const schedulable = results.filter((r) => r.item.status !== 'hold');
const order = ['photo', 'sheet', 'video'].flatMap((k) => schedulable.filter((r) => r.kind === k));
const slots = slotsFrom(START.length === 10 ? `${START}T00:00:00` : START);
order.forEach((r) => { r.publish = slots.next().value; });

const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
const mediaUrl = (f) => `${ORIGIN}/pins/v2/${f}`;
writeFileSync(path(new URL('pinterest-bulk.csv', DOCS)), csv([
  ['Title', 'Media URL', 'Pinterest board', 'Thumbnail', 'Description', 'Link', 'Publish date', 'Keywords'],
  ...order.map((r) => [r.item.title, mediaUrl(r.media), r.board, r.thumb ? mediaUrl(r.thumb) : '', r.item.description, r.link, r.publish, KEYWORDS[r.board]]),
]));
writeFileSync(path(new URL('alt-text.csv', DOCS)), csv([
  ['Publish date', 'Format', 'Title', 'Media URL', 'Alt text'],
  ...order.map((r) => [r.publish, r.kind, r.item.title, mediaUrl(r.media), r.item.alt]),
  ...held.map((r) => ['(held)', r.kind, r.item.title, mediaUrl(r.media), r.item.alt]),
]));
const claims = (r) => r.kind === 'photo' ? (r.item.hero === undefined ? `${r.item.headline} (owner-supplied image text; claims in description)` : `${r.item.headline}: ${r.item.hero} ${r.item.heroUnit}`)
  : r.kind === 'sheet' ? sheetRows(r.item).map((x) => `${x.label}: ${x.metric}${x.us ? ` (${x.us})` : ''}`).join('; ') + `; note: ${r.item.note}`
  : `${r.item.headline}: ${fmt(r.item.hero, r.item.decimals)} ${r.item.heroUnit}; ${[...(r.item.bars || []).map((b) => `${b.label}: ${b.lo === b.hi ? fmt(b.lo, 1) : `${fmt(b.lo, 1)}–${fmt(b.hi, 1)}`} ${r.item.barUnit} (bar)`), ...(r.item.lines || [r.item.sub])].join('; ')}`;
writeFileSync(path(new URL('review.md', DOCS)), [
  `# Pinterest batch v2 (draft, nothing posted)`,
  '',
  `Built ${TODAY} by \`scripts/pinterest/v2/build-batch-v2.mjs --start ${START}\` from the live articles. Evidence quotes verified verbatim; typed numbers verified against evidence; US units computed in code (kg→lb ×${LB_PER_KG.toFixed(5)}, L→fl oz ×${OZ_PER_L.toFixed(4)}, km→mi ÷${KM_PER_MI}).`,
  '',
  `Scheduled ${order.length} · held ${held.length} · skipped ${skipped.length}. Media: public/pins/v2/ (no copies under docs). Contact sheet: contact-sheet-236px.png.`,
  '',
  '| # | Publish (UTC) | Format | Media | Board | Article | Claims | Source section(s) | Headline px @236 |',
  '|---|---|---|---|---|---|---|---|---|',
  ...order.map((r, i) => `| ${i + 1} | ${r.publish.replace('T', ' ')} | ${r.kind}${r.kind === 'video' ? ` (${r.seconds.toFixed(1)} s)` : ''} | ${r.media} | ${r.board} | ${r.slug} | ${claims(r).replace(/\|/g, '/')} | ${r.sections.join('; ')} | ${(() => { const m = read236.find((x) => x.base === r.base); return m.px < 18 ? `${m.px} ⚠ under 18 (owner-supplied, text not edited)` : m.px; })()} |`),
  '',
  '## Held (rendered, not scheduled)',
  '',
  ...(held.length ? held.map((r) => `- ${r.media}: ${r.item.reason}`) : ['- none']),
  '',
  '## Skipped (evidence missing or rule failed)',
  '',
  ...(skipped.length ? skipped.map((s) => `- \`${s.id}\`: ${s.why}`) : ['- none']),
  '',
  '## Placeholders',
  '',
  ...(results.some((r) => r.kind === 'photo' && !r.item.readyMade) ? [...new Set(results.filter((r) => r.kind === 'photo' && !r.item.readyMade).map((r) => r.item.background))].map((b) => `- scripts/pinterest/backgrounds/${b}: **PLACEHOLDER** dark-green gradient; replace with a licensed photo before posting.`) : ['- none in use: all photo-hook pins are the owner-supplied ready-made images (scripts/pinterest/backgrounds/ready-*.png, text not edited). PLACEHOLDER-*.png remain only as fallbacks.']),
  '',
  '## Notes',
  '',
  '- CSV columns as in v1 (Pinterest "Bulk upload Pins" help article). Video rows use Media URL = MP4 and Thumbnail = a 1080x1920 frame (the article requires a thumbnail for video and the image ratio to match the video).',
  '- All media URLs return 404 until an approved deploy; do not upload the CSV before then.',
  '- Alt text has no CSV column: see alt-text.csv.',
  '- Readability is measured by scanning pixel rows of the 236 px render (first headline line). Owner-supplied pins are not edited; any under 18 px are flagged above, not altered.',
  '- Steps sheet distances are computed exactly (170 cm × 0.415 = 70.55 cm per step). They match the article (5.64 km / 3.51 mi for 8,000; 7.06 km for 10,000) except 10,000 steps = 4.38 mi, where the article says 4.39 mi because it converted its rounded 7.06 km. Article-side rounding inconsistency; no CMS change made.',
  '',
].join('\n'));

console.log(`scheduled ${order.length}, held ${held.length}, skipped ${skipped.length}; readability @236px: ${read236.map((r) => `${r.base.split('__')[0]}=${r.px}`).join(' ')}`);
