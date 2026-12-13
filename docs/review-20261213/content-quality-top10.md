# Top-10 article quality review (2026-12-13, drafts only, no CMS writes)

**Which 10:** no Search Console data yet, so these are the 10 evergreen calculator-linked guides proposed for Pinterest. The owner re-ranks them once GSC read-only access exists.

**Method:** the production build of `main` (live CMS content), the read-only local restore of today's prod dump, and a comparison of each article's numbers with its embedded calculator. "Body citations" counts distinct external evidence links in the text. "Sources" counts the visible Sources list after PR #71.

| Article | Words | H2 | Body cit. | Sources | Published / modified | Weak spots |
|---|---|---|---|---|---|---|
| how-much-protein-do-i-need | 540 | 4 | 4 | 3 | 2026-03-05 / 05-28 | **Thin.** Oldest date. **Mismatch:** says fat loss 1.6–2.4 g/kg, but the calculator's highest preset is 2.2 g/kg. No worked example beyond one line |
| how-to-build-a-meal-plan | 523 | 6 | **0** | 3 | 2026-05-22 / 06-17 | **Thin, no inline citations.** Cites *Dietary Guidelines 2020–2025*; check whether a newer edition now applies. No worked example |
| intermittent-fasting-for-beginners | 744 | 6 | 2 | 3 | 2026-05-08 / 06-18 | Thin. "Reviews … find similar weight loss" has no inline citation. **Safety gap:** no caution for people with an eating-disorder history or on glucose-lowering medication |
| how-much-water-should-you-drink-a-day | 1169 | 8 | 2 | 3 | 2026-07-01 | No worked example (calculator uses 35 ml/kg; the article never shows that arithmetic) |
| how-to-calculate-your-macros | 1090 | 8 | 2 | 3 | 2026-06-23 | Only 2 inline citations for many numeric claims |
| how-many-calories-burn-walking-10000-steps | 1798 | 12 | 2 | 5 | 2026-10-15 | Few inline citations. No explicit "worked example" label (numbers exist) |
| what-time-should-you-go-to-bed-sleep-cycles-explained | 3163 | 11 | 6 | 6 | 2026-10-17 / 10-24 | OK |
| how-long-should-you-nap-best-length-and-timing | 2861 | 11 | 8 | 8 | 2026-10-18 | OK |
| how-to-calculate-target-heart-rate-zones-karvonen | 3125 | 11 | 7 | 5 | 2026-10-17 | OK |
| how-to-build-a-four-week-strength-training-program | 2794 | 11 | 7 | 7 | 2026-10-17 | OK |

**Pattern:** the six guides written before October are thin and lightly cited; the October rewrites are strong. Priority: protein → IF (safety) → meal plan → water → macros → walking.

Concrete proposed edits are in `cms-article-corrections-top10.json` (before/after where the text exists, drafts where new text is needed). Each addition cites a primary source. Nothing promises a health outcome, and nothing claims a medical review. Every URL in the drafts must be opened and checked by the editor before publishing.
