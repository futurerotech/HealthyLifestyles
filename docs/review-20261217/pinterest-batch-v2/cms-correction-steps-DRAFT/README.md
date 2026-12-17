# DRAFT CMS correction: steps article 4.39 mi -> 4.38 mi (NOT APPLIED)

- Article: `how-many-calories-burn-walking-10000-steps` (CMS id 45), FAQ "How far is 10,000 steps in miles?".
- One string changes: "4.39 miles" -> "4.38 miles". Nothing else (7.06 km stays).
- Why: 170 cm x 0.415 = 70.55 cm stride; 10,000 steps = 7.055 km = 4.384 mi. The article converted the rounded 7.06 km. Pins use 4.38 (owner decision on PR #77).
- Guard: apply only if live `updatedAt` and the answer's sha256 equal the values in `corrections.json`; otherwise stop and re-read.
- Status: prepared from a read-only public GET on 2026-12-17. No CMS/DB write was made. Needs the owner's explicit go.
