# Scran

Budget meal planning app for students (CM22007, Group 18).

Meal planning for students on a budget. Scran plans a week of meals around what's already in your fridge, never includes what you're allergic to, prices the shopping list across nine UK supermarkets, shows the nearest shops with a walking route and warns you two days before food goes off.

**Live preview:** https://scran-two.vercel.app (demo account: `demo@scran.app` / `scran-demo-2026`, or tap "Try the demo account")

## What's in it

| Screen | What it does | Spec |
|---|---|---|
| Sign up, onboarding | Budget, meals a day, cook once eat twice, shop. Diet and allergies with explicit consent | D1, D3 |
| Today | Money left this week, today's meals, food to use up | |
| Plan | A 7-day plan in under 3 s. Shows how many recipes were ruled out and why. Swap any meal. Daily nutrition from the planned meals | D1, D4, FR-1.1 |
| Recipe | Ingredients, allergens found, method, estimated nutrition per serving, "Liked it" / "Not for me" (disliked recipes are never planned again, liked ones come up more) | D1 |
| Nutrition | Daily targets for calories, protein and fibre (UK reference intakes by default), the week's plan against them, what you actually cooked, and a week-by-week table | FR-1.1, FR-1.2 |
| List | Everything to buy, priced at each chain, with source, date and an estimate label. Tick items to add them to the pantry and the budget. "Compare shop trips": one shop against a split between two nearby, with walking or bus fares counted and ranked by what you care about most, plus a multi-stop route. Flags things a flatmate already bought and items out of stock online | D2, D6, FR-4.2, FR-5.1 |
| Pantry | Add food (with Open Food Facts lookup and the price paid), scan a barcode (camera, a photo, or typed; works on iPhone too), scan a receipt (photo read on the phone, or pasted text) into a checklist that also logs the spend. The receipt reader copes with common OCR misreads and won't log a total the receipt doesn't back up. Sort by use-by date or A to Z. Share items with your household | D7, FR-3.1, FR-3.2 |
| Shops | Nearby supermarkets from OpenStreetMap, what your list costs at each, walking or cycling route | |
| Budget | Weekly limit, spending, 8-week history | |
| Alerts | Web push two days before food goes off, with recipes that use it up, plus deals on your list at your usual shop. Optional "deals near you" when you're within 400 m of a shop with an offer on your list (location is never stored) | D7, FR-3.3, FR-4.4 |
| You | Edit everything, households (join with a code), deals near you, text size and high contrast, download your data, delete your account | D3, NFR-5 |

Every screen that recommends food carries a short "guidance, not medical advice" note (NFR-4).

Every screen keeps a copy on the device, so it still opens offline (D5).

## Running it locally

Needs Node 20+.

```bash
npm run install:all
cp backend/.env.example backend/.env    # then fill in JWT_SECRET and HEALTH_DATA_KEY
npm run vapid --prefix backend           # prints push keys for .env
npm run dev:api                          # API on http://localhost:4000
npm run dev:web                          # app on http://localhost:8081
npm test                                 # backend tests (vitest + supertest), offline
npm run coverage --prefix backend        # the same with coverage; fails under 90% of lines (NFR-6)
```

Browser tests (Playwright) live in `ui-tests/`: plan in under 10 seconds (D4), offline (D5), barcode and receipt photos, the iPhone install steps and startup speed, on an Android phone (Chromium) and an iPhone (WebKit):

```bash
cd ui-tests && npm install && npx playwright install chromium webkit
npx playwright test                                   # against the live site
BASE_URL=http://localhost:4000 npx playwright test    # against a local build (see CI)
```

GitHub Actions (`.github/workflows/ci.yml`) runs the API tests with coverage, a type check and web build of the app, then the browser tests against that build, on every push.

With no `DATABASE_URL`, the API uses PGlite, which is real Postgres compiled to WebAssembly, stored in `PGLITE_DIR`. The demo user is seeded into an empty database. For the phone app, run `npx expo start` in `mobile/` with `EXPO_PUBLIC_API_URL` set to your machine's LAN address.

## Architecture

A modular monolith (decision 1 in the design doc): one Express API, one Expo app.

```
backend/src
  routes/            HTTP only. Validates with zod, calls domain modules (simple reads may go to services or db)
  domain/            profile, inventory, budget, plan, recipes, daily check
  services/food/     catalogue, prices (Price Source Adapter), allergens (Safety Filter),
                     planner, shoppingList, mealdb, openFoodFacts
  services/location/ stores (Overpass, then Nominatim), route (OSRM)
  services/notifications/ expiry rules, web push
  db/                schema.sql, PGlite or Postgres behind query(sql, params)
mobile/src
  app/               expo-router screens
  components/        ui kit, nav, map (Leaflet on web)
  lib/               api client with offline cache, auth, formatting
```

Rules from the dev plan that the code keeps to:

- No module imports a layer above it: routes, then domain, then services, then db (`lib/` is shared helpers). Routes may skip down a layer (layer bridging). `npm run lint` in `backend/` checks this in CI, along with the two rules below about safety and pricing.
- The Safety Filter (`services/food/allergens.js`) imports only the food catalogue (D1).
- Only `services/food/prices.js` knows where prices come from, and nothing else imports `livePrices.js`. Swap the adapter with `setPriceAdapter()`. The live adapter switches on when `RAPIDAPI_KEY` is set (D6): it lays stored shelf prices from `services/food/livePrices.js` over the sample prices, item by item and shop by shop.
- Spending is written only through `domain/budget.js`.
- Money is integer pence, dates are ISO `YYYY-MM-DD` in Europe/London, and JSON is camelCase.
- Diet and allergies live in `health_profiles`, encrypted with AES-256-GCM, stored only with consent and deleted with the account (D3).
- The Safety Filter fails closed. If an ingredient can't be classified and you have any restriction, the recipe is left out (D1).

### External services

| Service | Used for | Key needed |
|---|---|---|
| TheMealDB | ~790 recipes, cached in the database | No |
| Open Food Facts | Product lookup and allergen tags | No |
| OpenStreetMap Overpass and Nominatim | Nearby supermarkets | No |
| OSRM (routing.openstreetmap.de) | Walking and cycling routes | No |
| OpenStreetMap tiles with Leaflet | Map | No |
| Web Push (VAPID) | Expiry and deal alerts | Generated keys |
| [UK Supermarket Prices](https://rapidapi.com/highbrowfame/api/uk-supermarket-prices-tesco-sainsburys-asda-morrisons) on RapidAPI | Live shelf prices at Aldi, Sainsbury's, Morrisons, Lidl, Tesco and Asda (optional) | Yes, free plan: 50 calls a month |

Without a RapidAPI key, prices come from Scran's labelled sample dataset (constraint C1). Each price says "Scran sample prices, 1 Dec 2026, estimate".

With a key, live prices are never fetched while someone waits. One call is one search at one shop, and the free plan allows 50 a month, so the daily cron spends one call (`RAPIDAPI_DAILY_CALLS`) on the stalest price for the ingredient most used in current plans, and stops at `RAPIDAPI_MONTHLY_CALLS` (45). Each answer is matched to a catalogue item (the product must file under the same item in Scran's own matcher, plain fresh products beat tinned or UHT, nearest pack size wins), then stored in `api_cache` with the 20 search results, so matching can be re-run without spending calls. A stored price is shown for 45 days with its shop, source and date and no "estimate" label; every other item and shop keeps its sample price. `GET /api/prices/status` shows coverage and this month's calls. `POST /api/cron/prices?max=3` (with `CRON_SECRET`) tops up by hand, and `scripts/set-rapid-key.sh` stores a key from the clipboard in `backend/.env` and Vercel without printing it.

## API

All routes are under `/api`. Everything except auth, health and meta needs `Authorization: Bearer <token>`.

```
POST /auth/signup  POST /auth/login  GET /auth/me
GET|PUT|DELETE /profile         GET /profile/export
GET|POST /inventory   PATCH|DELETE /inventory/:id   GET /inventory/expiring
GET|PUT /budget       POST /budget/spending   DELETE /budget/spending/:id
GET|POST /plan        POST /plan/swap   POST /plan/cooked   GET /recipes/:id   POST /recipes/warm
GET /shopping-list?chain=   POST /shopping-list/bought
GET /food/products?q=  GET /food/prices?item=  GET /food/discounts?chains=
GET /stores/nearby?lat=&lng=&radius=   GET /stores/route?fromLat=&fromLng=&toLat=&toLng=&mode=foot|bike
GET /notifications  POST /notifications/read|subscribe|unsubscribe|check|test  GET /notifications/vapid
GET /dashboard      GET /cron/daily (Bearer CRON_SECRET)   GET /health   GET /meta (allergens, diets, chains)
GET /nutrition      PUT /me/nutrition-targets   GET /recipes/:id/nutrition
GET /feedback       PUT /recipes/:id/feedback {liked: true|false|null}
GET /products/barcode/:code   POST /inventory/receipt {text}   POST /inventory/batch
GET|PUT /me/route-prefs   GET /shopping-list/options?lat=&lng=   GET /stores/route/multi?fromLat=&fromLng=&stops=lat,lng;lat,lng
GET /deals/nearby?lat=&lng=
GET|POST|DELETE /household   POST /household/join {code}
```

## Deploying

`vercel.json` builds the Expo web export into `public/` and serves the API as one serverless function (`api/index.js`). A Vercel cron calls `/api/cron/daily` at 07:00 UTC for expiry alerts. Required environment variables are `JWT_SECRET`, `HEALTH_DATA_KEY`, `CRON_SECRET` and the three `VAPID_*` keys.

The live site uses **Neon Postgres** (free plan, London, `lhr1`), connected through the Vercel integration, which sets `DATABASE_URL`. Recipes, price lookups and accounts persist, so a cold start only connects to the database. Without `DATABASE_URL` the API falls back to in-memory PGlite, which suits a quick preview but loses data when an instance restarts.

Run `npm run e2e -- https://scran-two.vercel.app` to walk a throwaway account through the whole week on the live site (33 steps, about 20 s).

## Where it differs from the plan

- Plain `pg` and PGlite instead of Prisma. One SQL schema, no generator step, and tests run against real Postgres semantics with no server.
- `bcryptjs` instead of `bcrypt`, so there are no native builds on serverless.
- Coverage is measured with Vitest's V8 provider rather than Coverage.py (the backend is JavaScript). The 90% target in NFR-6 is enforced on lines.
- Nutrition is an estimate from a per-100 g table of typical UK values for the 134 catalogue ingredients. TheMealDB doesn't give servings, so they come from the recipe's weight (about 350 g a portion, 2 to 10 servings).
- Shop trips use straight-line distance plus a third for streets, 4.8 km/h walking, 15 minutes in each shop and a £2 bus fare per journey. A two-shop split is only called cheaper if it still is after travel (AT-02C).
- Scanning works in every browser. Barcodes use the browser's own reader where it has one and ZXing compiled to WebAssembly elsewhere (iPhone Safari, Firefox, Chrome on Windows). Receipts are read on the phone with Tesseract.js and the 3 MB English model. Both readers are served by Scran itself from `/vendor/<package>-<version>/` (copied by `scripts/vendor-assets.mjs` at build time), load only when someone scans, and are then kept by the service worker for offline use. Only the text reaches the server. The app's own startup bundle is unchanged by them.
- Install it as an app: Android and desktop Chrome get an "Install" button on Today. iPhones get the Add to Home Screen steps, on Today and on Alerts, because iOS only allows web push for Home Screen apps (iOS 16.4+).
- Not possible on the web, installed or not: alerts based on your location while Scran is closed. "Deals near you" works while it is open. Background alerts would need a native build with geofencing.
- FR-2.3 (adjusting food for prescriptions and diagnoses) is left out on purpose: it would need clinical data and advice Scran cannot give safely. Diet and the 14 allergens cover FR-2.1, and every recommendation says it is not medical advice (NFR-4).
- Web first. The Expo app runs on iOS and Android too, but the map is a placeholder on native and push is web push only.

## Team base and API contract

The team's first backend (Prisma, port 3000, `feature/a-base`, merged in PR #1) is kept in this repo's history. Scran replaced it with its own Express backend, as the team agreed, and still serves the routes in `docs/API_CONTRACT.md` (see `backend/src/routes/contract.js`). Work on your own branch, open a PR into `main`, and never commit `.env`.

