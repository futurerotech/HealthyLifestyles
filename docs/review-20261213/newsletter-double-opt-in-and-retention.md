# Newsletter: double opt-in, unsubscribe in n8n, retention (2026-12-13)

Supersedes the "Open" rows of `newsletter-flow-audit.md` for confirmation and retention. **No email was sent.** The local CMS had no email adapter, and the test address used `example.test`.

## Implemented (review branches; not deployed)
- **CMS** `review/newsletter-double-opt-in-20261213` @ `b554608` (CI mirror `codex/newsletter-double-opt-in-20261213`):
  - Purpose-separated signed confirmation tokens, valid 7 days.
  - `POST /api/subscriber-confirm`: public; the token is the only credential; idempotent; gives the same answer whatever the subscriber's state.
  - `POST /api/subscriber-confirmation-link`: `x-sync-secret`; returns a link only for consented, unsuppressed, unconfirmed signups; sends nothing itself.
  - `subscribers.confirmedAt`: set only via the confirm endpoint; admin edits and imports cannot set or clear it.
  - Additive migration `20261213_120000_subscriber_confirmed_at`.
  - `REQUIRE_CONFIRMED_OPT_IN = false`.
  - Tests: 351/351, tsc clean.
- **Frontend** (this branch): `/confirm` page (button press required, so link scanners cannot confirm; token removed from the address bar; noindex) and the `/api/confirm` proxy (first-party Origin, token shape check, no upstream text echoed). Test added to `test:api`.

## Local end-to-end result (schema-only copy of prod, local CMS + Astro dev)
subscribe → consent recorded (`form-single-opt-in`) → confirmation link minted → confirm → `confirmedAt` set → confirm again (same answer, no write) → link after confirm: `sendable:false` → tampered token rejected → confirm token rejected by unsubscribe → send-check gives unsubscribe + one-click links → unsubscribe → `unsubscribedAt` set → send-check `sendable:false` → resubscribing the same address: same `ok` answer, still suppressed. **All 11 steps behaved as designed.**

## Owner and n8n steps before turning it on (in order)
1. Deploy the CMS branch (migration adds one nullable column), then the frontend.
2. n8n "new subscriber" workflow: call `subscriber-confirmation-link` and email `confirmUrl` only when `sendable` is true.
3. n8n newsletter workflow: before **every** send, call `subscriber-send-check`. Send only when `sendable` is true. Put `unsubscribeUrl` in the body and `oneClickUrl` in `List-Unsubscribe` with `List-Unsubscribe-Post: List-Unsubscribe=One-Click`. This cannot be verified from code; the owner confirms it in n8n.
4. Change the form's success text to "Check your inbox to confirm", then set `REQUIRE_CONFIRMED_OPT_IN = true` (owner and legal decision).

## Retention policy (proposal; not enforced by code yet)
| Record | Keep | Then |
|---|---|---|
| Signup never confirmed (once double opt-in is on) | 30 days | Delete the record |
| Active subscriber | While subscribed | — |
| Unsubscribed | Email kept only as a suppression entry (so they are never re-added) | Keep `email` + `unsubscribedAt`; drop name, interests and metadata after 30 days |
| Leads (offer requests) | 12 months | Delete |
| Push subscriptions | Until the browser endpoint returns 404/410 | Delete on first failed send |

`/privacy` still says no fixed retention period is promised. It changes only when the owner approves a policy **and** a scheduled CMS job enforces it; publishing a period the code does not enforce would be untrue.
