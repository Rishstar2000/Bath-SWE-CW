# Scran

Budget meal planning app for students (CM22007, Group 18).

## Run the backend
1. `cd backend` then `npm install`
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL` (ask Person A) and any `JWT_SECRET`
3. `npx prisma generate`
4. `npm run seed` (demo login: demo@scran.dev / password123)
5. `npm run dev` then open http://localhost:3000/api/health

## Where things go
- `backend/src/services/food/` - Person B
- `backend/src/services/location/` and `backend/src/services/notifications/` - Person C
- API contract: `docs/API_CONTRACT.md`

## Rules
Work on your own branch, open a PR into `main`, never commit `.env`. Use Prisma 6 (ignore the "update to 8" message).
