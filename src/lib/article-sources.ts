import type { ArticleBlock, ArticleSource } from '../data/articles';
import { SITE_ORIGIN } from './site-routes.ts';

/** Every inline text an article body can carry a Markdown link in. */
function blockTexts(block: ArticleBlock): string[] {
  switch (block.type) {
    case 'p':
    case 'callout':
      return [block.text];
    case 'ul':
    case 'ol':
      return block.items;
    case 'table':
      return [...block.headers, ...block.rows.flat(), ...(block.caption ? [block.caption] : [])];
    case 'paa':
      return block.items.map((qa) => qa.a);
    default:
      return [];
  }
}

/**
 * Hosts whose links are evidence (government, academic, public-health bodies, journals,
 * clinical societies). A body link is listed as a source only when it is on one of these
 * or is a reviewed citation for the article; anything else (shops, affiliates, blogs) is
 * never promoted into "Sources".
 */
const CITATION_HOST =
  /(\.gov|\.gov\.[a-z]{2}|\.gc\.ca|\.edu|\.ac\.[a-z]{2}|\.nhs\.uk|\.europa\.eu|(^|\.)(who\.int|nice\.org\.uk|cochrane\.org|doi\.org|heart\.org|acog\.org|asrm\.org|bhf\.org\.uk|clevelandclinic\.org|mayoclinic\.org|uspreventiveservicestaskforce\.org|pacompendium\.com|diabetes\.org|cancer\.org|aasm\.org|sleepfoundation\.org|acsm\.org|eatright\.org|bmj\.com|thelancet\.com|nejm\.org|jamanetwork\.com|nature\.com|sciencedirect\.com|springer\.com|wiley\.com|academic\.oup\.com))$/i;
const TRACKING_PARAM = /^(ref|aff|affiliate|tag|utm_.+|irclickid|clickid)$/i;

const key = (url: string) => url.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase();

/**
 * The editorial source list plus every external https citation linked in the body,
 * so the visible "Sources" list never omits a reference the article actually cites.
 * Listed sources keep their order and wording; body-only citations follow in order of
 * first appearance, labelled with their link text and publisher host. Internal links
 * (other tools/guides) are navigation, not citations, and commercial links are never added.
 */
export function articleSourcesWithBodyCitations(
  body: ArticleBlock[],
  sources: ArticleSource[],
  reviewedCitationUrls: ReadonlySet<string> = new Set(),
): ArticleSource[] {
  const merged = [...sources];
  const seen = new Set(sources.flatMap((s) => (s.url ? [key(s.url)] : [])));
  for (const block of body) {
    for (const text of blockTexts(block)) {
      for (const m of text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
        let url: URL;
        try { url = new URL(m[2], SITE_ORIGIN); } catch { continue; }
        if (url.protocol !== 'https:' || url.origin === SITE_ORIGIN || url.hostname.endsWith('healthylifesstyles.com')) continue;
        const evidence = reviewedCitationUrls.has(m[2]) ||
          (CITATION_HOST.test(url.hostname) && ![...url.searchParams.keys()].some((k) => TRACKING_PARAM.test(k)));
        if (!evidence || seen.has(key(m[2]))) continue;
        seen.add(key(m[2]));
        const label = m[1].replace(/\*\*/g, '').trim();
        merged.push({ citation: `${label} (${url.hostname.replace(/^www\./, '')})`, url: m[2] });
      }
    }
  }
  return merged;
}
