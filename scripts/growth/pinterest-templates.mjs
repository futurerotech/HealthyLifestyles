// Offline Pinterest pin templates (1000x1500, 2:3). Renders SVG -> PNG with sharp, the same
// pipeline as the build-time OG cards. Not part of the site build; nothing is uploaded or posted.
// Every number on a pin is copied from the linked article and carries its source abbreviation.
// Usage: node scripts/growth/pinterest-templates.mjs <outDir>
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const W = 1000, H = 1500;
const C = { green: '#16a34a', green700: '#15803d', mint: '#f0fdf4', dark: '#0a1628', muted: '#475569', border: '#e2e8f0', white: '#ffffff' };
const FONT = "Inter, 'Segoe UI', Arial, sans-serif";
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Greedy word wrap by an approximate character budget per line. */
function wrap(text, maxChars) {
  const lines = []; let line = '';
  for (const w of text.split(' ')) {
    if ((line + ' ' + w).trim().length > maxChars) { lines.push(line.trim()); line = w; } else line += ' ' + w;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}
const textBlock = (lines, x, y, size, weight, color, lh = 1.18) =>
  lines.map((l, i) => `<text x="${x}" y="${y + i * size * lh}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(l)}</text>`).join('');


// Source line: 26px, shrunk for long text so it always fits the 880px safe width
// (about 0.5em average glyph width for this font stack).
const sourceLine = (text, y) => {
  const size = Math.min(26, Math.floor(880 / (text.length * 0.5)));
  return `<text x="60" y="${y}" font-family="${FONT}" font-size="${size}" fill="${C.muted}">${esc(text)}</text>`;
};

// Footer sits above the bottom 200px that the Pinterest UI overlays.
const footer = () => `
  <rect x="60" y="1190" width="880" height="96" rx="20" fill="${C.dark}"/>
  <rect x="88" y="1214" width="48" height="48" rx="12" fill="${C.green}"/>
  <path d="M98 1240h8l5-10 8 20 5-10h8" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="156" y="1248" font-family="${FONT}" font-size="30" font-weight="700" fill="#fff">HealthyLifeStyles</text>
  <text x="912" y="1248" text-anchor="end" font-family="${FONT}" font-size="26" fill="#94a3b8">healthylifesstyles.com</text>`;

const frame = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${C.white}"/>
  <rect width="${W}" height="14" fill="${C.green}"/>
  ${inner}
  ${footer()}
  <rect y="1300" width="${W}" height="200" fill="${C.white}"/>
</svg>`;

// T1 "Answer": question, one-line answer with the article's numbers, three bullets.
export function t1({ question, answer, bullets, source }) {
  let y = 170;
  const q = wrap(question, 22); const qSvg = textBlock(q, 60, y, 76, 800, C.dark); y += q.length * 90 + 40;
  const aBox = `<rect x="60" y="${y}" width="880" height="190" rx="24" fill="${C.mint}" stroke="${C.green}" stroke-width="3"/>`;
  const a = textBlock(wrap(answer, 30), 96, y + 78, 46, 700, C.green700); y += 250;
  const b = bullets.map((t, i) => {
    const lines = wrap(t, 38); const yy = y + i * 150;
    return `<circle cx="84" cy="${yy - 14}" r="10" fill="${C.green}"/>` + textBlock(lines, 112, yy, 36, 500, C.dark);
  }).join('');
  return frame(qSvg + aBox + a + b + sourceLine(`Source: ${source} · Educational, not medical advice`, 1150));
}

// T2 "Chart": headline, up to 5 labelled bars rebuilt from the article's own table/list.
export function t2({ title, unit, rows, source }) {
  let y = 170;
  const tSvg = textBlock(wrap(title, 24), 60, y, 70, 800, C.dark); y += wrap(title, 24).length * 84 + 50;
  const max = Math.max(...rows.map((r) => r.hi));
  const bars = rows.map((r, i) => {
    const yy = y + i * 165; const x0 = 60 + (r.lo / max) * 880; const x1 = 60 + (r.hi / max) * 880;
    return textBlock([r.label], 60, yy, 34, 600, C.dark)
      + `<rect x="60" y="${yy + 22}" width="880" height="46" rx="23" fill="${C.border}"/>`
      + `<rect x="${x0}" y="${yy + 22}" width="${Math.max(x1 - x0, 46)}" height="46" rx="23" fill="${C.green}"/>`
      + `<text x="940" y="${yy}" text-anchor="end" font-family="${FONT}" font-size="34" font-weight="800" fill="${C.green700}">${esc(r.text)} ${esc(unit)}</text>`;
  }).join('');
  return frame(tSvg + bars + sourceLine(`Source: ${source} · Ranges, not prescriptions`, 1150));
}

// T3 "Steps": numbered steps plus a calculator chip.
export function t3({ title, steps, chip, source }) {
  let y = 170;
  const tSvg = textBlock(wrap(title, 24), 60, y, 70, 800, C.dark); y += wrap(title, 24).length * 84 + 50;
  const s = steps.map((t, i) => {
    const yy = y + i * 220; const lines = wrap(t, 34);
    return `<circle cx="104" cy="${yy + 20}" r="44" fill="${C.green}"/><text x="104" y="${yy + 36}" text-anchor="middle" font-family="${FONT}" font-size="46" font-weight="800" fill="#fff">${i + 1}</text>`
      + textBlock(lines, 172, yy + 10, 38, 600, C.dark);
  }).join('');
  const chipSvg = `<rect x="60" y="1060" width="${chip.length * 19 + 60}" height="64" rx="32" fill="${C.mint}" stroke="${C.green}" stroke-width="2"/><text x="90" y="1102" font-family="${FONT}" font-size="30" font-weight="700" fill="${C.green700}">${esc(chip)}</text>`;
  return frame(tSvg + s + chipSvg + sourceLine(`Source: ${source} · Educational, not medical advice`, 1160));
}

// Sample pins: wording and numbers copied from the live articles (2026-12-13).
export const PINS = [
  {
    file: 't1-answer__how-much-water-should-you-drink-a-day.png', render: t1, data: {
      question: 'How much water do you need a day?',
      answer: 'Total water: about 2.7 L (women) to 3.7 L (men)',
      bullets: ['About a fifth of that comes from food', 'Pregnancy: about 3 L; breastfeeding: about 3.8 L', "'8 glasses a day' is not an official rule"],
      source: 'NASEM',
    },
  },
  {
    file: 't2-chart__how-much-protein-do-i-need.png', render: t2, data: {
      title: 'Daily protein ranges by goal', unit: 'g/kg', source: 'ISSN; 2018 meta-analysis (see article)',
      rows: [
        { label: 'General health (sedentary)', lo: 0.8, hi: 1.0, text: '0.8–1.0' },
        { label: 'Older adults', lo: 1.0, hi: 1.2, text: '1.0–1.2' },
        { label: 'Active / building muscle', lo: 1.4, hi: 2.0, text: '1.4–2.0' },
        { label: 'Losing fat, keeping muscle', lo: 1.6, hi: 2.4, text: '1.6–2.4' },
      ],
    },
  },
  {
    file: 't3-steps__how-to-calculate-target-heart-rate-zones-karvonen.png', render: t3, data: {
      title: 'Target heart rate zones in 3 steps',
      steps: ['Estimate max heart rate (220 − age, or Tanaka: 208 − 0.7 × age)', 'Heart-rate reserve = max HR − resting HR', 'Target = resting HR + intensity × reserve'],
      chip: 'Free calculator inside',
      source: 'AHA; Tanaka 2001',
    },
  },
];

// Render only when run directly (the batch builder imports the templates).
const out = process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop()) ? process.argv[2] : undefined;
if (out) {
  mkdirSync(out, { recursive: true });
  for (const p of PINS) {
    await sharp(Buffer.from(p.render(p.data))).png({ compressionLevel: 9 }).toFile(`${out}/${p.file}`);
    console.log('wrote', p.file);
  }
}
