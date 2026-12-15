import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const TAG = '<meta name="p:domain_verify" content="f6c353cf8c6db481a7705d3127ba903b" />';
const count = (s: string) => s.split(TAG).length - 1;

test('BaseLayout carries the Pinterest domain verification tag exactly once', () => {
  assert.equal(count(readFileSync(new URL('../../../src/layouts/BaseLayout.astro', import.meta.url), 'utf8')), 1);
});

test('built homepage contains the Pinterest tag exactly once (when a build exists)', (t) => {
  const home = new URL('../../../dist/client/index.html', import.meta.url);
  if (!existsSync(home)) return t.skip('no build output');
  const html = readFileSync(home, 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.equal(html.split('name="p:domain_verify"').length - 1, 1);
  assert.match(head, /<meta name="p:domain_verify" content="f6c353cf8c6db481a7705d3127ba903b"\s*\/?>/);
});
