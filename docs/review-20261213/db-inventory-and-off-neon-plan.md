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

**Conclusion:** the 2026-11-25 copy is incomplete. **Superseded 2026-12-13** by a complete read-only dump of Neon `production` (one pg_dump, PG 18.7 client and server, direct endpoint, `-Fc --no-owner --no-privileges`, 2,115,624 bytes, `pg_restore -l` 160 table-data entries, restored without errors into the new local DB `hls_prod_dump_20261213`): 68 published articles, 70 tools, 19 ledger rows incl. both #80 migrations (batch 15, applied 2026-11-25 12:25:09 UTC). The dump file stays local (scratchpad) and is not committed. The old `prod-snapshot.dump` in the main checkout is 0 bytes (a failed earlier attempt).

## 2. Hosting options Hostinger can reach (refined 2026-12-13, official docs; no purchase made)

**What actually limits us is egress, not storage.** Prod is about 62 MB (branch logical size 61.8 MB on 2026-12-13). Last cycle the network transfer reached 4.73 GB, 86.5% of Neon Free's allowance. Neon Free gives **5 GB public transfer per project per month**; once that is used up the compute is suspended and requests fail, i.e. the CMS and every frontend build go down. Likely drivers (to confirm): every Vercel build reads the whole catalogue through the CMS (there were 42 pending deploys and 17 deploy-log rows on 2026-11-25), plus admin use. Cutting rebuild frequency lowers egress on any host.

| Option | Cost | Verified limits (source, read 2026-12-13) | Fit |
|---|---|---|---|
| A. Neon **Launch** (stay, upgrade) | pay-as-you-go, no monthly minimum: $0.106/CU-hour, $0.35/GB-month storage | 500 GB transfer per project included, then $0.09/GB; no hard size limit ([neon.com/docs/introduction/plans](https://neon.com/docs/introduction/plans)) | Zero migration risk. Cost depends on active compute hours; storage is cents. **Purchase: owner decision** |
| B. Aiven Free Postgres | $0, no card | 1 node, 1 CPU, 1 GB RAM, **1 GB disk**, **max_connections 20**, backups included; may power off if idle (notified first); Aiven may change region/provider at any time ([pg-free-tier](https://aiven.io/docs/products/postgresql/concepts/pg-free-tier), [free-plan](https://aiven.io/docs/platform/concepts/free-plan)) | No egress cap is stated. Risks: no region choice (latency to Hostinger unknown), 20 connections (set the Payload pool to ≤ 5), idle power-off |
| C. Supabase Free | $0 | **500 MB DB, 5 GB egress**, 2 free projects, paused after 1 week of inactivity (email warning first) ([billing](https://supabase.com/docs/guides/platform/billing-on-supabase), [pausing FAQ](https://supabase.com/kb/faqs/platform/free-project-pausing)); free direct connections are IPv6-only, IPv4 must use the shared pooler | **Same 5 GB egress cap as Neon Free, so it does not solve the problem.** The 2026-11-25 recommendation of Supabase is withdrawn |
| D. Hostinger VPS + Postgres (Docker) | low monthly, **purchase** | Not verified this session (check current Hostinger plan page) | Same provider, no third-party egress; we run backups and updates |
| Not viable | — | Owner PC / `hls-pg18` (not reachable from Hostinger); Render free Postgres (expires); CockroachDB (Payload adapter unsupported). Oracle Always Free not re-verified this session | |

**Recommendation (owner decides):**
1. First, cut egress without moving: build only on publish (debounce the CMS → Vercel deploy hook) and stop no-op rebuilds. This is code-only and free.
2. If the cap is still at risk: **A (Neon Launch)** is the safest; it keeps backups and branches and needs no migration. **B (Aiven Free)** is the $0 alternative if its region latency to Hostinger measures acceptably in a read-only test.
3. Keep `backup-before-release-20261125` (archived, created 2026-11-25 12:03 UTC) and today's local dump until any change has run cleanly for 14 days.

## 3. Procedure (each step needs the owner's go)
1. Owner creates the target DB (A) and stores its connection string only in Hostinger env / a password manager. Claude never sees or prints it.
2. Rehearsal (local, safe): restore a **fresh** dump into a new local database next to the existing ones (never over them). Run the CMS `main` migrations (expect +2). Build the frontend against it with `CMS_URL` pointed at a local CMS. Compare counts with the live sitemap (68 articles, 68 tools).
3. Dump once from the Neon backup branch (`pg_dump --format=custom --no-owner --no-privileges`), run by the owner. About 60 MB of transfer.
4. Restore into the target. Run migrations. Check counts against step 2 and the live sitemap, plus private-table counts (subscribers, users).
5. Cutover window (~10 min): freeze CMS edits, swap only `DATABASE_URI` on Hostinger, redeploy the same CMS commit, then smoke-test admin login, article read and an article save on a draft.
6. Rollback: restore the old `DATABASE_URI` and redeploy. Neon is untouched after the freeze.
7. After 14 clean days: export a final Neon dump to offline storage, then (owner) delete or downgrade Neon.
