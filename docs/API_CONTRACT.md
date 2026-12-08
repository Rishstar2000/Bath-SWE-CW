# Scran API Contract (v1)

Everyone codes against this file. To change it, open a pull request and tag Person A.

## Basics

- **Base URL (local):** `http://localhost:3000/api`
- **Auth:** every endpoint except register and login needs the header `Authorization: Bearer <token>`
- **Money:** whole pence as integers (`£2.50` → `250`)
- **Dates:** ISO 8601 strings (`"2026-12-08"` or `"2026-12-08T09:30:00.000Z"`)
- **Field names:** camelCase
- **Errors:** always this shape, with a matching HTTP status (400, 401, 404, 500):

```json
{ "error": { "code": "NOT_FOUND", "message": "Inventory item not found" } }
```

## Shared objects

These match the Prisma schema in `backend/prisma/schema.prisma`.

```json
// User (passwordHash is never returned)
{ "id": "clx1", "email": "sam@bath.ac.uk", "name": "Sam", "createdAt": "2026-12-08T09:30:00.000Z" }

// HealthProfile (stored separately from User - UK GDPR special-category data)
{ "allergies": ["peanuts", "milk"], "dietaryPreferences": ["vegetarian"], "consentGivenAt": "2026-12-08T09:30:00.000Z" }

// InventoryItem
{ "id": "clx2", "name": "Milk", "quantity": 1, "unit": "litre", "expiryDate": "2026-12-10", "createdAt": "2026-12-08T09:30:00.000Z" }

// Budget
{ "id": "clx3", "amountPence": 4000, "period": "WEEKLY", "startDate": "2026-12-07" }

// Transaction (spending)
{ "id": "clx4", "amountPence": 1250, "description": "Shopping list - Tesco", "createdAt": "2026-12-08T18:00:00.000Z" }

// Store
{ "id": "clx5", "name": "Tesco Express Kingsmead", "chain": "Tesco", "latitude": 51.3811, "longitude": -2.3624 }

// Price (every price shows source, date and whether it is an estimate)
{ "id": "clx6", "productId": "clx7", "chain": "Tesco", "pricePence": 145, "originalPricePence": 175,
  "isDiscount": true, "isEstimate": false, "source": "RapidAPI UK Supermarkets", "retrievedAt": "2026-12-08T08:00:00.000Z" }
```

## Person A endpoints

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/auth/register` | `{ email, password, name }` | `201 { token, user }` |
| POST | `/auth/login` | `{ email, password }` | `200 { token, user }` |
| GET | `/me` | - | `User` |
| DELETE | `/me` | - | `204` (deletes the account and all its data) |
| GET | `/me/health-profile` | - | `HealthProfile` or `404` |
| PUT | `/me/health-profile` | `{ allergies, dietaryPreferences, consent: true }` | `HealthProfile` |
| GET | `/inventory` | - | `InventoryItem[]` |
| GET | `/inventory/expiring?days=2` | - | `InventoryItem[]` expiring within `days` |
| POST | `/inventory` | `{ name, quantity, unit?, expiryDate? }` | `201 InventoryItem` |
| PATCH | `/inventory/:id` | any InventoryItem fields | `InventoryItem` |
| DELETE | `/inventory/:id` | - | `204` |
| GET | `/budget` | - | current `Budget` or `404` |
| PUT | `/budget` | `{ amountPence, period, startDate }` | `Budget` |
| GET | `/budget/summary` | - | `{ amountPence, spentPence, remainingPence, period, startDate }` |
| GET | `/transactions` | - | `Transaction[]` |
| POST | `/transactions` | `{ amountPence, description }` | `201 Transaction` |

## Person B endpoints (food and pricing)

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/products/search?q=milk` | - | `Product[]` |
| GET | `/prices?productId=clx7` | - | `Price[]` |
| GET | `/discounts?chain=Tesco` | - | `Price[]` where `isDiscount` is true |
| POST | `/shopping-list/generate` | `{ recipeIds?: string[], items?: string[] }` | see below |
| POST | `/shopping-list/mark-bought` | `{ totalPence, description }` | `201 Transaction` (calls A's `POST /transactions`) |

```json
// POST /shopping-list/generate response
{
  "items": [
    { "name": "Pasta 500g", "quantity": 1, "chain": "Aldi", "pricePence": 75,
      "source": "RapidAPI UK Supermarkets", "retrievedAt": "2026-12-08T08:00:00.000Z", "isEstimate": false }
  ],
  "totalPence": 75,
  "budgetRemainingPence": 2750,
  "withinBudget": true,
  "skippedInInventory": ["Milk"],
  "excluded": [{ "name": "Peanut butter", "reason": "ALLERGEN" }]
}
```

## Person C endpoints (location, notifications, dashboard)

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/stores/nearby?lat=51.38&lng=-2.36&radius=2000` | - | `Store[]`, each with extra `distanceMetres` |
| GET | `/route?fromLat=..&fromLng=..&storeId=clx5` | - | `{ distanceMetres, durationSeconds, polyline }` |
| POST | `/notifications/device` | `{ pushToken }` | `204` |
| GET | `/dashboard` | - | `{ budget: <budget summary>, expiringItems: InventoryItem[] }` |

## Internal module functions

Agreed signatures so B's and C's code fits together. All are `async`.

**Person B - `backend/src/services/food/`**

- `getPrices(productId)` → `Price[]`
- `getDiscounts(chain)` → `Price[]` (only discounted ones) - **C uses this for discount alerts; C never calls the pricing API directly**
- `getAllergens(productNameOrBarcode)` → `string[]`, or `null` if unknown. **`null` means exclude the item** (fail-closed safety filter, driver D1)
- `getRecipes(query)` → `Recipe[]`

**Person C - `backend/src/services/location/` and `backend/src/services/notifications/`**

- `findNearbyStores(lat, lng, radiusMetres)` → `Store[]` with `distanceMetres`
- `getRoute(from, storeId)` → `{ distanceMetres, durationSeconds, polyline }`
- `getExpiringItems(inventory, today, daysAhead = 2)` → `InventoryItem[]` (alerts go 2 days ahead, driver D7)
- `sendNotification(userId, title, body)` → `void`

## Rules

- Only Person B's module calls the pricing and food APIs.
- Only `POST /transactions` records spending; the dashboard only reads.
- Expiry dates live only on `InventoryItem`.
- Need a new table or field (e.g. C storing push tokens)? Open a PR changing `schema.prisma` and tag Person A. Don't edit the schema on your own branch without telling A.
