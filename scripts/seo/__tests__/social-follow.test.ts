import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
// Third-party accounts the owner confirmed are not theirs (2026-12-15).
const REMOVED = ['https://www.facebook.com/healthylifestyles', 'https://www.pinterest.com/healthylifestyles'];

test('code fallback for "Follow us" lists no third-party account', () => {
  const consts = read('src/consts.ts');
  const follow = consts.slice(consts.indexOf('export const SOCIAL_FOLLOW'), consts.indexOf('];', consts.indexOf('export const SOCIAL_FOLLOW')));
  for (const url of REMOVED) assert.ok(!follow.includes(`'${url}'`), url);
  assert.doesNotMatch(follow, /network: 'facebook'/);
});

test('built homepage: no removed account in footer links or Organization sameAs (when a build exists)', (t) => {
  const home = new URL('../../../dist/client/index.html', import.meta.url);
  if (!existsSync(home)) return t.skip('no build output');
  const html = readFileSync(home, 'utf8');
  for (const url of REMOVED) {
    assert.ok(!html.includes(`href="${url}"`), `footer still links ${url}`);
    assert.ok(!html.includes(`"${url}"`), `JSON-LD still lists ${url}`);
  }
});
