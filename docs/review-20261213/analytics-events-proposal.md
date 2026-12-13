# GA4 events proposal (privacy-respecting; no new third-party scripts)

**Current state (code, 2026-12-13):** GA4 (`src/components/Analytics.astro`, id in `src/consts.ts`) loads only after the visitor accepts analytics cookies, with `anonymize_ip`. The one custom event is `calculation_complete` with `tool_slug` (debounced 1.5 s after input inside `[data-tool]`).

**Rules:** fire events only through the existing consent-gated `gtag`; never send email addresses, free text, health inputs or results (weights, ages, scores); parameters are slugs and fixed enums only; no user IDs or fingerprinting.

| Event | When | Parameters | Why |
|---|---|---|---|
| `newsletter_signup` | `/api/subscribe` returns ok | `placement` (footer / inline) | Measures the consent-noticed form, not who signed up |
| `newsletter_confirm` | `/confirm` shows success | none | Double opt-in completion rate (once enabled) |
| `lead_request` | Lead form success | `tool_slug` | Lead CTA performance per tool |
| `share` (GA4 recommended) | Share bar / result share click | `method` (x, facebook, copy, download), `content_type` (tool / article), `item_id` (slug) | Viral share usage |
| `citation_click` | Click on an external link in the Sources list | `domain` (e.g. cdc.gov), `article_slug` | Whether readers use the citations |
| `toc_click` | Click in "On this page" | `article_slug` | Long-article navigation |
| `embed_copy` | Embed-code copy on a tool | `tool_slug` | Backlink potential |
| `calculation_complete` | (existing) | `tool_slug` | Keep as is |

Not proposed: scroll-depth on health pages (low value), any event carrying calculator values, session recording or heatmap tools (new third-party script, privacy risk).

Implementation sketch (owner approval first): one tiny `track(name, params)` helper in `Analytics.astro` that no-ops unless GA is loaded, called from the existing islands. Unit test: the helper drops any parameter that is not in an allow-list.
