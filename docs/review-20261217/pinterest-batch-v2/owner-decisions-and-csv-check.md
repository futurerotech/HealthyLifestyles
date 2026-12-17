# PR #77 owner decisions (2026-12-17) and official CSV check

## Owner decisions
1. Ready-made Flow photo pins (13–15 px first-line headlines at 236 px): accepted as is. Readability warnings stay in review.md.
2. Protein photo pin: the four ranges + upper-bound note in the description are enough.
3. Steps: pins keep 4.38 mi. CMS correction 4.39 -> 4.38 prepared as a DRAFT in `cms-correction-steps-DRAFT/` (not applied).
4. Video polish done: centered layout, full protein safety sentence, animated range bars, domain 64 px, bottom-right kept clear (all text above y=1660).

## Official sample vs our CSV
Source: https://s.pinimg.com/sub/helpcenter/assets/pinterest-bulk-upload-sample.csv (linked from help.pinterest.com/en/business/article/bulk-upload-video-pins), downloaded 2026-12-17.
- Headers: identical, same order (`Title,Media URL,Pinterest board,Thumbnail,Description,Link,Publish date,Keywords`).
- Only difference: line endings (sample CRLF, ours LF). No BOM in either.
- Format notes (not header differences): our Thumbnail is an image URL (the help article allows mm:ss, seconds, or an image URL); Publish date `YYYY-MM-DDTHH:MM:SS` UTC as in the help article; titles ≤ 100 and descriptions ≤ 500 chars.
