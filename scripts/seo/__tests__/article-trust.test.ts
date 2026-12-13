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
    { type: 'p', text: '[Commercial link](https://shop.example.test/offer?ref=affiliate) [tracked](https://www.cdc.gov/x?utm_source=a) [blog](https://someblog.com/post)' },
    { type: 'p', text: '[Reviewed](https://journal.example.com/study)' },
  ] as never;
  const listed = [{ citation: 'Van Dongen 2003', url: 'https://pubmed.ncbi.nlm.nih.gov/12683469/' }];
  const out = articleSourcesWithBodyCitations(body, listed, new Set(['https://journal.example.com/study']));
  // Commercial, tracked and non-evidence links are never promoted into Sources.
  assert.deepEqual(out.map((s) => s.url), [
    'https://pubmed.ncbi.nlm.nih.gov/12683469/',
    'https://www.nih.gov/a',
    'https://www.cdc.gov/sleep/about/',
    'https://journal.example.com/study',
  ]);
  assert.equal(out[0].citation, 'Van Dongen 2003');
  assert.equal(out[2].citation, 'CDC (cdc.gov)');
});

test('article FAQ questions render as H3 headings and Sources use the merged list', () => {
  const src = read('src/components/ArticleBody.astro');
  assert.match(src, /<summary>\s*<h3 class="wh-paa__q">\{qa\.q\}<\/h3>/);
  assert.match(src, /articleSourcesWithBodyCitations\(article\.body, article\.sources, citationPolicy\.approvedCitationUrls\)/);
  assert.doesNotMatch(src, /article\.sources\.map/);
});

test('byline states plainly when no medical reviewer is assigned, without inventing one', () => {
  const src = read('src/components/Byline.astro');
  assert.match(src, /\{!r && \([\s\S]*Not medically reviewed/);
});

test('sleep debt: up to 3 minutes of shortfall is Well rested, more is debt; small values show minutes', () => {
  const src = read('src/islands/SleepCalculator.tsx');
  assert.match(src, /const debtMin = Math\.round\(\(T \* 7 - totalActual\) \* 60\);/);
  assert.match(src, /const WELL_RESTED_TOLERANCE_MIN = 3;/);
  assert.match(src, /const inDebt = debtMin > WELL_RESTED_TOLERANCE_MIN;/);
  assert.match(src, /Math\.abs\(debtMin\) < 6 \? `\$\{Math\.abs\(debtMin\)\} min`/);
});

test('robots.txt Sitemap line uses the canonical www host', () => {
  const lines = read('public/robots.txt').split(/\r?\n/).filter((l) => /^sitemap:/i.test(l));
  assert.deepEqual(lines, ['Sitemap: https://www.healthylifesstyles.com/sitemap-index.xml']);
});

test('JSON-LD text is the visible wording: no bold, italic or link Markdown', async () => {
  const { schemaText } = await import('../../../src/lib/text.ts');
  assert.equal(schemaText('A positive number is sleep *debt*. **Bold** [NIH](https://x.gov) and *two words*.'), 'A positive number is sleep debt. Bold NIH and two words.');
  assert.equal(schemaText('2*3*4 stays arithmetic'), '2*3*4 stays arithmetic');
  assert.match(read('src/pages/wellness-hub/[...path].astro'), /text: schemaText\(s\.text\)/);
  assert.match(read('src/lib/article-schema.ts'), /acceptedAnswer: \{ '@type': 'Answer', text: schemaText\(f\.a\) \}/);
});

test('tool pages fill guides from same-category tools when fewer than 3 cite the tool', () => {
  const src = read('src/lib/cms.ts');
  assert.match(src, /if \(direct\.length >= limit\) return direct\.slice\(0, limit\);/);
  assert.match(src, /t\.category === category && t\.slug !== toolSlug/);
  assert.match(src, /TOOL_GUIDE_PICKS\[toolSlug\]/);
  const picks = read('src/data/tool-guides.ts');
  for (const tool of ['water-intake-calculator', 'muscle-preservation-calculator', 'alcohol-calorie-calculator', 'ffmi-calculator', 'running-pace-calculator', 'vitamin-d-sun-calculator', 'diabetes-risk-calculator', 'lifestyle-age-test']) {
    assert.match(picks, new RegExp(`'${tool}': \['[a-z0-9-]+', '[a-z0-9-]+'\]`), tool);
  }
});

test('mobile article grid cannot be widened by an embedded calculator', () => {
  const css = read('src/styles/wellness-hub.css');
  assert.match(css, /\.wh-layout \{\s*\/\*[\s\S]*?\*\/\s*grid-template-columns: minmax\(0, 1fr\);/);
});
