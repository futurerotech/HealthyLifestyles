// Converts the owner's logo image (white background) into scripts/pinterest/logo.png with a
// transparent background. Usage: node scripts/pinterest/v3/make-logo.mjs <source-image> <out.png>
import sharp from 'sharp';
const [src, out] = process.argv.slice(2);
const t = await sharp(src).trim({ threshold: 20 }).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
const { data, info } = t;
for (let i = 0; i < data.length; i += 4) {
  const m = Math.min(data[i], data[i+1], data[i+2]);
  // white -> transparent, antialiased edge keeps partial alpha
  const a = Math.max(0, Math.min(255, Math.round((255 - m) * 255 / 90)));
  data[i+3] = Math.min(data[i+3], a);
  if (a < 255 && a > 0) { data[i] = 22; data[i+1] = 197; data[i+2] = 84; }
}
await sharp(data, { raw: info }).png({ compressionLevel: 9 }).toFile(out);
const m = await sharp(out).metadata(); console.log(m.width, m.height);
