import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
const PROFILE = 'https://www.pinterest.com/healthylifesstyles_com/';

test('footer: only the Pinterest link claims ownership with rel="me"', () => {
  const footer = read('src/components/Footer.astro');
  assert.match(footer, /rel=\{s\.network === 'pinterest' \? 'noopener noreferrer me' : 'noopener noreferrer'\}/);
  assert.match(footer, /target="_blank"/);
});

test('code fallback points to the owner\'s Pinterest profile, not the old third-party account', () => {
  const consts = read('src/consts.ts');
  assert.ok(consts.includes(`href: '${PROFILE}'`));
  assert.doesNotMatch(consts, /pinterest\.com\/healthylifestyles['/]/);
});

test('built homepage footer links to the Pinterest profile with rel "me" (when a build exists)', (t) => {
  const home = new URL('../../../dist/client/index.html', import.meta.url);
  if (!existsSync(home)) return t.skip('no build output');
  const tags = [...readFileSync(home, 'utf8').matchAll(/<a [^>]*class="social-btn[^"]*"[^>]*>/g)].map((m) => m[0]);
  const pin = tags.filter((a) => a.includes(`href="${PROFILE}"`));
  assert.equal(pin.length, 1);
  assert.match(pin[0], /rel="noopener noreferrer me"/);
  assert.match(pin[0], /target="_blank"/);
  for (const a of tags.filter((x) => !x.includes('pinterest.com'))) assert.doesNotMatch(a, /\bme"/);
});
