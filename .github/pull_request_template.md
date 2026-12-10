## What this changes

<!-- One or two sentences, and the requirement, driver or test case it serves (e.g. FR-4.2, D6, TC-15). -->

## Reviewer checklist (CM22007 W11: review before merge)

- [ ] CI is green: lint, API tests with 90% line coverage, type check, browser tests
- [ ] New behaviour has a test, written before or with the code, and named after its requirement or AT
- [ ] No module imports a layer above it, and nothing outside pricing imports `livePrices.js` (lint checks this)
- [ ] Allergen and health-data code (D1, D3) reviewed by its owner in Section 2
- [ ] README or the API contract updated if a route or setup step changed
