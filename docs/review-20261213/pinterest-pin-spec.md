# Pinterest pins: spec draft (offline; no account actions, no posting)

Status: draft for owner review. The owner confirms the 10 articles from Search Console data. Nothing is published.

## 1. Proposed 10 articles (existing, evidence-based, by topic)
Picked for evergreen Pinterest search intent (saved, how-to, chart-style content) and an attached calculator. Each article already cites CDC/NIH/AHA/ACOG-type sources.

| # | Topic | Article slug | Linked tool |
|---|---|---|---|
| 1 | Hydration | `how-much-water-should-you-drink-a-day` | Water intake |
| 2 | Protein | `how-much-protein-do-i-need` | Protein intake |
| 3 | Macros | `how-to-calculate-your-macros` | Macro calculator |
| 4 | Sleep timing | `what-time-should-you-go-to-bed-sleep-cycles-explained` | Sleep calculator |
| 5 | Naps | `how-long-should-you-nap-best-length-and-timing` | Nap calculator |
| 6 | Walking | `how-many-calories-burn-walking-10000-steps` | Steps to calories |
| 7 | Fasting | `intermittent-fasting-for-beginners` | Fasting schedule |
| 8 | Meal planning | `how-to-build-a-meal-plan` | Meal plan generator |
| 9 | Heart rate zones | `how-to-calculate-target-heart-rate-zones-karvonen` | Target heart rate |
| 10 | Strength | `how-to-build-a-four-week-strength-training-program` | Strength program builder |

Deliberately excluded for now: pregnancy, mental-health screeners (PHQ-9, GAD-7), diabetes/heart risk and blood pressure. These are sensitive health contexts where a short pin caption can mislead; revisit only after the medical-review gate.

## 2. Templates (1000 × 1500 px, 2:3, PNG, sRGB, < 1 MB)
Three layouts, all with the brand tokens already used by `/og/articles/*.png` (green primary, Plus Jakarta/Inter display font, white or mint-50 background).

- **T1 "Answer"**: headline question (top, ≤ 8 words, 72–84 px bold) · one-line answer with a number range (e.g. "Most adults: 7+ hours"), 48 px · 3 short bullets · footer bar with logo + `healthylifesstyles.com`.
- **T2 "Chart"**: headline · simple table or bars (max 5 rows) rebuilt from the article's own table, with the source abbreviation under it ("Source: CDC") · footer.
- **T3 "Steps"**: "How to … in 3 steps" · numbered steps · "Free calculator inside" chip · footer.

Rules for every pin:
- Safe zone: 60 px margins; keep text out of the bottom 200 px (the Pinterest UI overlays it).
- Text contrast ≥ 4.5:1. No before/after bodies, no weight-loss promises, no "doctor-approved" or reviewer claims (none exist).
- Every number must appear in the linked article and carry its source abbreviation.
- Alt text = headline + key number. Pin title ≤ 100 chars; description ≤ 500 chars with 2–4 plain keywords, no hashtag stuffing.
- Generation: reuse the existing build-time sharp SVG→PNG generator (`src/pages/og/articles/[slug].png.ts`) with a new 1000×1500 variant. Build-time only, so no new runtime endpoint.

## 3. UTM scheme
`https://www.healthylifesstyles.com/wellness-hub/<slug>?utm_source=pinterest&utm_medium=social&utm_campaign=pins_2027q1&utm_content=<slug>__<template>_<variant>`

- `utm_source=pinterest`, `utm_medium=social` (organic). Paid pins would use `utm_medium=paid_social` (not planned).
- `utm_campaign=pins_<yyyy>q<n>` for one campaign per quarter.
- `utm_content=<slug>__t1_a`: article, template (t1/t2/t3) and variant (a/b) for A/B testing.
- All lowercase, `_` within values, no personal data.
- The canonical tag is built from the pathname only (`src/components/SEO.astro`), so UTMs never create duplicate URLs. Check that `/api/vitals` and analytics do not store full query strings beyond the utm_* keys.

## 4. Before anything is posted (owner)
Confirm the 10 from Search Console (impressions/CTR by query) · approve the template mock-ups · create or connect the Pinterest business account and verify the domain (owner action) · then a separate "publish" approval.
