#!/usr/bin/env bash
# Takes a RapidAPI key from the clipboard and stores it for local runs (backend/.env) and for the
# Vercel project (production and preview), without printing it.
set -euo pipefail
K="$(pbpaste | tr -d '[:space:]')"
if ! [[ "$K" =~ ^[A-Za-z0-9]{10}msh[A-Za-z0-9]{20,60}$ ]]; then echo "The clipboard doesn't hold a RapidAPI key." >&2; exit 1; fi
ENV=backend/.env
touch "$ENV"
grep -v '^RAPIDAPI_KEY=' "$ENV" > "$ENV.tmp" || true
echo "RAPIDAPI_KEY=$K" >> "$ENV.tmp" && mv "$ENV.tmp" "$ENV"
for target in production preview; do
  npx -y vercel env rm RAPIDAPI_KEY "$target" -y >/dev/null 2>&1 || true
  printf '%s' "$K" | npx -y vercel env add RAPIDAPI_KEY "$target" >/dev/null
done
echo "Key saved to $ENV and Vercel (production, preview). Length ${#K}."
