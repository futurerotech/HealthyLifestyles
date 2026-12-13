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

const key = (url: string) => url.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase();

/**
 * The editorial source list plus every external https citation linked in the body,
 * so the visible "Sources" list never omits a reference the article actually cites.
 * Listed sources keep their order and wording; body-only citations follow in order of
 * first appearance, labelled with their link text and publisher host. Internal links
 * (other tools/guides) are navigation, not citations, and are not added.
 */
export function articleSourcesWithBodyCitations(body: ArticleBlock[], sources: ArticleSource[]): ArticleSource[] {
  const merged = [...sources];
  const seen = new Set(sources.flatMap((s) => (s.url ? [key(s.url)] : [])));
  for (const block of body) {
    for (const text of blockTexts(block)) {
      for (const m of text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
        let url: URL;
        try { url = new URL(m[2], SITE_ORIGIN); } catch { continue; }
        if (url.protocol !== 'https:' || url.origin === SITE_ORIGIN || url.hostname.endsWith('healthylifesstyles.com')) continue;
        if (seen.has(key(m[2]))) continue;
        seen.add(key(m[2]));
        const label = m[1].replace(/\*\*/g, '').trim();
        merged.push({ citation: `${label} (${url.hostname.replace(/^www\./, '')})`, url: m[2] });
      }
    }
  }
  return merged;
}
