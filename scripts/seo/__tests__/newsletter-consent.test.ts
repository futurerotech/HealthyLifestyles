import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

test('the consent notice version attested to the CMS is the one shown next to the newsletter button', () => {
  const route = read('src/pages/api/subscribe.ts');
  const form = read('src/components/Newsletter.astro');
  const attested = route.match(/'x-consent-capture': '([^']+)'/)?.[1];
  assert.ok(attested, 'subscribe route must attest a notice version');
  assert.match(form, new RegExp(`data-consent-notice="${attested}"`));
  assert.match(form, /receive occasional newsletter emails/);
  assert.match(form, /Unsubscribe any time/);
  assert.match(form, /href="\/privacy"/);
});

test('the lead form never attests newsletter consent', () => {
  assert.doesNotMatch(read('src/pages/api/lead.ts'), /x-consent-capture/);
});

test('the signup stores only the referring page path, never its query string', () => {
  const route = read('src/pages/api/subscribe.ts');
  assert.match(route, /sourcePage: pagePath\(request\.headers\.get\('referer'\)\)/);
  assert.match(route, /new URL\(referer\)\.pathname/);
});
