-- Scran schema. Prices in pence (integers), dates ISO 8601, ids UUID.
-- Health data (diet, allergies) lives in its own table, encrypted at rest (D3).

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  weekly_budget_pence integer NOT NULL DEFAULT 4000,
  shopping_trips_per_week integer NOT NULL DEFAULT 1,
  meals_per_day integer NOT NULL DEFAULT 2,
  preferred_chain text,
  cook_once_eat_twice boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Special-category data, isolated and encrypted (AES-256-GCM).
CREATE TABLE IF NOT EXISTS health_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data_enc text NOT NULL,
  consent_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  quantity numeric NOT NULL DEFAULT 1,
  unit text NOT NULL DEFAULT 'item',
  category text NOT NULL DEFAULT 'other',
  expiry_date date,
  added_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inventory_user_idx ON inventory_items(user_id);

CREATE TABLE IF NOT EXISTS spending (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_pence integer NOT NULL CHECK (amount_pence > 0),
  description text NOT NULL,
  chain text,
  spent_on date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spending_user_idx ON spending(user_id, spent_on);

-- One Store model (A): C fills in locations, B attaches prices by chain.
CREATE TABLE IF NOT EXISTS stores (
  id text PRIMARY KEY,
  name text NOT NULL,
  chain text,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  address text,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS recipes (
  id text PRIMARY KEY,
  name text NOT NULL,
  category text,
  area text,
  thumb text,
  instructions text,
  ingredients jsonb NOT NULL,
  source text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ingredient_allergens (
  name text PRIMARY KEY,
  allergens jsonb NOT NULL,
  status text NOT NULL,
  source text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS meal_plans (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_start)
);

CREATE TABLE IF NOT EXISTS shopping_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  item_key text NOT NULL,
  bought_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start, item_key)
);

CREATE TABLE IF NOT EXISTS api_cache (
  key text PRIMARY KEY,
  data jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  keys jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  dedupe_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (user_id, dedupe_key)
);

-- ---------- Added for FR-1.1/1.2, FR-3.1/3.2, meal feedback and households ----------
-- Daily nutrition targets (not health data: no diagnosis, just goals the user picks).
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS kcal_target integer;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS protein_target integer;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS fibre_target integer;
-- Shop-mix preferences (FR-4.2): how the user ranks price, number of shops and distance.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS route_prefs jsonb;

-- What an item cost, where it came from, and whether flatmates may use it (FR-3.1).
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS price_pence integer;
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS shared boolean NOT NULL DEFAULT false;

-- Meals eaten, with their estimated nutrition, so weeks can be compared (FR-1.2).
CREATE TABLE IF NOT EXISTS meal_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  eaten_on date NOT NULL,
  slot text NOT NULL,
  recipe_id text NOT NULL,
  name text NOT NULL,
  kcal integer NOT NULL,
  protein integer NOT NULL,
  carbs integer NOT NULL,
  fat integer NOT NULL,
  fibre integer NOT NULL,
  UNIQUE (user_id, eaten_on, slot)
);
CREATE INDEX IF NOT EXISTS meal_log_user_idx ON meal_log(user_id, eaten_on);

-- Likes and dislikes steer next week's plan.
CREATE TABLE IF NOT EXISTS recipe_feedback (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id text NOT NULL,
  liked boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, recipe_id)
);

-- Shared households: flatmates see each other's shared pantry items and this week's purchases.
CREATE TABLE IF NOT EXISTS households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS household_members (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now()
);
