// Prepares owner-supplied sheet pins for the v3 CSV: overlays scripts/pinterest/logo.png in the
// (empty) top-left corner and writes a 1000x1500 PNG per input.
//   node scripts/pinterest/v3/prepare-ready-sheets.mjs <folder with ready-<slug>-sheet.jpg> <ready dir>
import sharp from 'sharp';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('Usage: prepare-ready-sheets.mjs <src> <out>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const logo = await sharp(new URL('../logo.png', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')).resize({ height: 110 }).toBuffer();
const files = readdirSync(src).filter((f) => /^ready-[a-z0-9-]+-sheet\.jpe?g$/.test(f)).sort();
for (const f of files) {
  const name = f.replace(/\.jpe?g$/, '.png');
  await sharp(join(src, f)).resize(1000, 1500, { fit: 'cover' })
    .composite([{ input: logo, left: 40, top: 40 }])
    .png({ palette: true, quality: 95, colors: 256, dither: 1 }).toFile(join(out, name));
}
console.log(`prepared ${files.length} sheets in ${out}`);
