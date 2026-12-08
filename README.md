# Scran

Meal planning for students on a budget. Scran plans a week of meals around what's already in your fridge, never includes what you're allergic to, prices the shopping list across nine UK supermarkets, shows the nearest shops with a walking route and warns you two days before food goes off.

**Live preview:** https://scran-two.vercel.app (demo account: `demo@scran.app` / `scran-demo-2026`, or tap "Try the demo account")

## What's in it

| Screen | What it does | Spec |
|---|---|---|
| Sign up, onboarding | Budget, meals a day, cook once eat twice, shop. Diet and allergies with explicit consent | D1, D3 |
| Today | Money left this week, today's meals, food to use up | |
| Plan | A 7-day plan in under 3 s. Shows how many recipes were ruled out and why. Swap any meal | D1, D4 |
| Recipe | Ingredients, allergens found, method | D1 |
| List | Everything to buy, priced at each chain, with source, date and an estimate label. Tick items to add them to the pantry and the budget | D2, D6 |
| Pantry | Add food (with Open Food Facts lookup), use-by dates, "used it", "+2 days", "froze it" | D7 |
| Shops | Nearby supermarkets from OpenStreetMap, what your list costs at each, walking or cycling route | |
| Budget | Weekly limit, spending, 8-week history | |
| Alerts | Web push two days before food goes off, plus deals on your list at your usual shop | D7 |
| You | Edit everything, download your data, delete your account | D3 |

Every screen keeps a copy on the device, so it still opens offline (D5).

## Running it locally

Needs Node 20+.

```bash
npm run install:all
cp backend/.env.example backend/.env    # then fill in JWT_SECRET and HEALTH_DATA_KEY
npm run vapid --prefix backend           # prints push keys for .env
npm run dev:api                          # API on http://localhost:4000
npm run dev:web                          # app on http://localhost:8081
npm test                                 # backend tests (vitest + supertest)
```

With no `DATABASE_URL`, the API uses PGlite, which is real Postgres compiled to WebAssembly, stored in `PGLITE_DIR`. The demo user is seeded into an empty database. For the phone app, run `npx expo start` in `mobile/` with `EXPO_PUBLIC_API_URL` set to your machine's LAN address.

## Architecture

A modular monolith (decision 1 in the design doc): one Express API, one Expo app.

```
backend/src
  routes/            HTTP only. Validates with zod, calls a domain module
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

- Only `services/food/prices.js` knows where prices come from. Swap the adapter with `setPriceAdapter()`. The live adapter switches on when `RAPIDAPI_KEY` is set (D6): it lays stored shelf prices from `services/food/livePrices.js` over the sample prices, item by item and shop by shop.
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
GET|POST /plan        POST /plan/swap         GET /recipes/:id
GET /shopping-list?chain=   POST /shopping-list/bought
GET /food/products?q=  GET /food/prices?item=  GET /food/discounts?chains=
GET /stores/nearby?lat=&lng=&radius=   GET /stores/route?fromLat=&fromLng=&toLat=&toLng=&mode=foot|bike
GET /notifications  POST /notifications/read|subscribe|unsubscribe|check|test  GET /notifications/vapid
GET /dashboard      GET /cron/daily (Bearer CRON_SECRET)   GET /health
```

## Deploying

`vercel.json` builds the Expo web export into `public/` and serves the API as one serverless function (`api/index.js`). A Vercel cron calls `/api/cron/daily` at 07:00 UTC for expiry alerts. Required environment variables are `JWT_SECRET`, `HEALTH_DATA_KEY`, `CRON_SECRET` and the three `VAPID_*` keys.

The live site uses **Neon Postgres** (free plan, London, `lhr1`), connected through the Vercel integration, which sets `DATABASE_URL`. Recipes, price lookups and accounts persist, so a cold start only connects to the database. Without `DATABASE_URL` the API falls back to in-memory PGlite, which suits a quick preview but loses data when an instance restarts.

Run `npm run e2e -- https://scran-two.vercel.app` to walk a throwaway account through the whole week on the live site (27 steps, about 15 s).

## Where it differs from the plan

- Plain `pg` and PGlite instead of Prisma. One SQL schema, no generator step, and tests run against real Postgres semantics with no server.
- `bcryptjs` instead of `bcrypt`, so there are no native builds on serverless.
- Web first. The Expo app runs on iOS and Android too, but the map is a placeholder on native and push is web push only.
