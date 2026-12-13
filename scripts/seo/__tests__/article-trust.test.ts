import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { articleSourcesWithBodyCitations } = await import('../../../src/lib/article-sources.ts');
const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

test('Sources list includes every external body citation, once, after the listed sources', () => {
  const body = [
    { type: 'p', text: 'See [NIH](https://www.nih.gov/a) and [our tool](/tools/sleep-calculator).' },
    { type: 'ul', items: ['[**CDC**](https://www.cdc.gov/sleep/about/)', '[again](https://www.nih.gov/a/)'] },
    { type: 'paa', items: [{ q: 'Q?', a: 'Per [PubMed](https://pubmed.ncbi.nlm.nih.gov/12683469/).' }] },
    { type: 'table', headers: ['h'], rows: [['[insecure](http://example.org)']] },
  ] as never;
  const listed = [{ citation: 'Van Dongen 2003', url: 'https://pubmed.ncbi.nlm.nih.gov/12683469/' }];
  const out = articleSourcesWithBodyCitations(body, listed);
  assert.deepEqual(out.map((s) => s.url), [
    'https://pubmed.ncbi.nlm.nih.gov/12683469/',
    'https://www.nih.gov/a',
    'https://www.cdc.gov/sleep/about/',
  ]);
  assert.equal(out[0].citation, 'Van Dongen 2003');
  assert.equal(out[2].citation, 'CDC (cdc.gov)');
});

test('article FAQ questions render as H3 headings and Sources use the merged list', () => {
  const src = read('src/components/ArticleBody.astro');
  assert.match(src, /<summary>\s*<h3 class="wh-paa__q">\{qa\.q\}<\/h3>/);
  assert.match(src, /articleSourcesWithBodyCitations\(article\.body, article\.sources\)/);
  assert.doesNotMatch(src, /article\.sources\.map/);
});

test('byline states plainly when no medical reviewer is assigned, without inventing one', () => {
  const src = read('src/components/Byline.astro');
  assert.match(src, /\{!r && \([\s\S]*Not medically reviewed/);
});

test('sleep debt: zero or negative is Well rested, any positive minute is debt', () => {
  const src = read('src/islands/SleepCalculator.tsx');
  assert.match(src, /const debtMin = Math\.round\(\(T \* 7 - totalActual\) \* 60\);/);
  assert.match(src, /const inDebt = debtMin > 0;/);
  assert.doesNotMatch(src, /debt > 0\.05/);
});

test('robots.txt Sitemap line uses the canonical www host', () => {
  const lines = read('public/robots.txt').split(/\r?\n/).filter((l) => /^sitemap:/i.test(l));
  assert.deepEqual(lines, ['Sitemap: https://www.healthylifesstyles.com/sitemap-index.xml']);
});
