# Newsletter flow audit (code only, 2026-12-13)

Scope: frontend `main` + this branch, and CMS `main` (`630dbf6`, CMS #80 merged 2026-11-25). Nothing was sent, subscribed or changed in any live system.

## Flow
Form (`Newsletter.astro`) → `POST /api/subscribe` (first-party Origin only) → CMS `POST /api/subscribers` with `x-internal-key` + `x-consent-capture: newsletter-form-v1` → CMS records `consentAt`, `consentNoticeVersion`, `consentMethod = form-single-opt-in`. Duplicate address: same answer, no re-enrolment, `unsubscribedAt` is kept.
Lead form (`LeadForm.tsx`) → `POST /api/lead` → CMS subscriber **without** consent capture (so it is ineligible for marketing per CMS #80) → fire-and-forget to the n8n webhook.
Unsubscribe: signed `v1.` token → `/unsubscribe` page → `POST /api/unsubscribe` → CMS `subscriber-unsubscribe` (idempotent, no status disclosure). CMS pre-send check endpoint for n8n returns a fresh unsubscribe link only for eligible addresses.

| Area | State | Gap | Action |
|---|---|---|---|
| Consent notice | Route attested notice `newsletter-form-v1`, but **no notice was shown** on the form (only "No spam") | Recorded consent referred to text the user never saw | **Fixed on this branch:** visible notice under the field ("occasional newsletter emails · unsubscribe any time · Privacy Policy") tagged `data-consent-notice="newsletter-form-v1"`, with a test that keeps route and form versions in sync |
| Lead form wording | "No spam" | Did not say what the email is used for | **Fixed:** "We use your email to send what you requested." The lead route never attests newsletter consent (tested) |
| Referer stored | Full Referer URL (query strings included) saved as `sourcePage` | Could store campaign tags or personal data from query strings | **Fixed:** path only (tested) |
| Confirmation (double opt-in) | None; `consentMethod` honestly says single opt-in, not mailbox-verified | Anyone can enter someone else's address; weaker proof of consent in EU/UK | **Open (CMS + email provider):** add a confirmation email with a signed token and send marketing only after `confirmedAt`. Needs an email sender decision |
| Unsubscribe | Signed tokens, idempotent, pre-send suppression check (CMS #80) | Depends on n8n calling the pre-send check and putting the link in every email; not verifiable from code | **Open (n8n):** owner confirms the n8n workflow calls the pre-send endpoint and includes the link plus a `List-Unsubscribe` header |
| Lead → n8n | Forwards email, offer and page to n8n directly | Bypasses the CMS eligibility check; any follow-up sequence would be marketing without recorded consent | **Open (n8n/CMS):** n8n must send only the requested offer, or call the pre-send check before any further email |
| Retention | Privacy policy says no fixed retention period | No purge of unsubscribed records or leads; no documented period | **Open (policy + CMS job):** decide a period (e.g. keep a suppression-only hash after unsubscribe, delete leads after N months), then implement a CMS job and update `/privacy` |
| Access / deletion | Privacy page: "contact us to ask about or delete a subscription" | Manual only | Acceptable at current volume; document a response window |

Tests added on this branch: `scripts/seo/__tests__/newsletter-consent.test.ts` (3 tests, in `test:seo`).
