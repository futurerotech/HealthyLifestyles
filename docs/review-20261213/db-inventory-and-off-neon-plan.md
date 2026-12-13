# CMS database: local inventory and off-Neon plan (2026-12-13)

Read-only work. No restore retries, no recreate, no Neon queries, no purchases. Nothing in §3 has run.

## 1. Local Docker inventory (`hls-pg18`, Postgres 18, `127.0.0.1:5433`)

Every query ran inside `BEGIN TRANSACTION READ ONLY … ROLLBACK`.

| Database | Size | Tables | Content | Migration ledger |
|---|---|---|---|---|
| `hls_public_copy_20261125_213612_576a62b9` | 22 MB | 157 | 60 published articles, 70 published tools, 19 categories, 28 tags, 2 authors, 63 media rows; 28 tables non-empty | 17 rows, all batch 1, last `seo-audit-fix` |
| `hls_cms_lab` | 19 MB | 157 | Schema only: every table empty except `payload_migrations` | Same 17 rows |
| `hls_test`, `hls_restore_test` | ~7.6 MB | 1 each | Test scratch, no Payload schema | none |
| `postgres` | 7.7 MB | — | default | — |

Populated tables in the public copy (rows): articles 60, articles_blocks_text 1476, articles_texts 1753, articles_blocks_list_items 385, articles_blocks_table_rows 338, articles_rels 562, articles_semantic_entities 329, articles_sources 250, articles_blocks_people_also_ask_items 213, articles_takeaways 111, articles_faq 100, articles_blocks_table 81, articles_blocks_list 78, articles_blocks_callout 67, articles_locales 64, articles_blocks_tool_embed 58, articles_blocks_people_also_ask 47, tools 70, tools_texts 287, tools_rels 85, tools_semantic_entities 14, categories 19, categories_texts 4, tags 28, media 63, authors 2, authors_links 6, payload_migrations 17.

### Is public content complete? **No.**
- **Articles:** the live sitemap (2026-12-13) has 68 article URLs; the copy has 60. Missing from the copy (all published on live, e.g. CMS id 70, datePublished 2026-11-25): `box-breathing-how-to-do-it-and-why-it-calms-you`, `burnout-signs-how-to-spot-it-and-what-to-do`, `what-does-your-gad-7-anxiety-score-mean`, `what-does-your-healthspan-score-mean`, `what-does-your-phq-9-score-mean`, `what-does-your-sleep-quality-score-mean`, `what-does-your-stress-level-score-mean`, `what-does-your-who-5-well-being-score-mean`. Newest `articles.updated_at` in the copy is 2026-10-28.
- **Tools:** all 68 live tool URLs exist in the copy. The copy also has 2 published legacy slugs (`body-fat-percentage-calculator`, `how-much-protein-do-i-need`) that live serves as redirects (vercel.json). Expected, not a gap.
- **Schema:** the CMS `main` migration index has 18 entries. The copy lacks `20261111_230000_indexnow_attempts` and `20261115_120000_subscriber_consent_fields` (shipped with CMS #80), and carries `seo-audit-fix`, which is no longer in `main`'s index. Running the current CMS against this copy would need those two migrations first.
- **Not checked:** subscribers, leads, push and users tables (private data, and empty in the copy anyway), and media binaries (the rows point at object storage).

**Conclusion:** the copy is useful for rehearsals. It is **not** a valid source for production: a migration must dump from Neon again (a backup branch), not from this copy.

## 2. Hosting options Hostinger can reach (verify current terms before choosing; no purchase made)

Facts from the 2026-11-25 plan: production DB is about 59 MB on the Neon free plan. Network transfer stood at 86.5% of the allowance, which is why we are moving. The owner's PC (`hls-pg18`) is not reachable from Hostinger and is not an option.

| Option | Cost | Strengths | Trade-offs |
|---|---|---|---|
| A. Supabase free | $0 | Managed standard Postgres, TLS, Payload/drizzle compatible, pooler | Pauses after ~1 week idle (a live site keeps it awake); free-tier size/egress caps; no backups on free, so we keep our own dumps |
| B. Aiven free Postgres | $0 | Managed, standard Postgres | Single small node, low connection limit, may power off when idle; check region latency |
| C. Oracle Cloud Always Free VM + Postgres (Docker) | $0 (card for identity check) | Generous compute, full control, no egress anxiety | We operate it: patches, backups, firewall, TLS, monitoring; account approval can be slow |
| D. Hostinger VPS (smallest) + Postgres (Docker) | low monthly, **purchase** | Same provider as the CMS, low latency, no third-party egress caps | Paid; we operate backups and updates |
| E. Stay on Neon, paid tier | low monthly, **purchase** | Zero migration risk, branching and snapshots | Recurring cost; vendor unchanged |
| Not viable | — | Owner PC via tunnel (uptime; Hostinger can't run the tunnel client), Render free Postgres (expires), CockroachDB (Payload adapter unsupported) | |

**Recommendation:** A as the $0 target (the DB is small). D or E as the paid fallback when size or traffic grows. Keep the Neon backup branch for 14 days after cutover.

## 3. Procedure (each step needs the owner's go)
1. Owner creates the target DB (A) and stores its connection string only in Hostinger env / a password manager. Claude never sees or prints it.
2. Rehearsal (local, safe): restore a **fresh** dump into a new local database next to the existing ones (never over them). Run the CMS `main` migrations (expect +2). Build the frontend against it with `CMS_URL` pointed at a local CMS. Compare counts with the live sitemap (68 articles, 68 tools).
3. Dump once from the Neon backup branch (`pg_dump --format=custom --no-owner --no-privileges`), run by the owner. About 60 MB of transfer.
4. Restore into the target. Run migrations. Check counts against step 2 and the live sitemap, plus private-table counts (subscribers, users).
5. Cutover window (~10 min): freeze CMS edits, swap only `DATABASE_URI` on Hostinger, redeploy the same CMS commit, then smoke-test admin login, article read and an article save on a draft.
6. Rollback: restore the old `DATABASE_URI` and redeploy. Neon is untouched after the freeze.
7. After 14 clean days: export a final Neon dump to offline storage, then (owner) delete or downgrade Neon.
