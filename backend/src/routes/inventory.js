const express = require("express");
const prisma = require("../lib/prisma");
const requireAuth = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

function badRequest(res, code, message) {
  return res.status(400).json({ error: { code, message } });
}

// Accepts "2026-12-10" or a full ISO date; returns a Date, null, or false if invalid
function parseDate(value) {
  if (value === undefined || value === null || value === "") return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? false : d;
}

// Only allow the fields in the API contract
function pickFields(body) {
  const data = {};
  if (body.name !== undefined) data.name = String(body.name).trim();
  if (body.quantity !== undefined) data.quantity = Number(body.quantity);
  if (body.unit !== undefined) data.unit = body.unit === null ? null : String(body.unit).trim();
  if (body.expiryDate !== undefined) data.expiryDate = parseDate(body.expiryDate);
  return data;
}

function validate(data, res, requireName) {
  if (requireName && !data.name) return badRequest(res, "MISSING_FIELDS", "name is required");
  if (data.name !== undefined && !data.name) return badRequest(res, "INVALID_FIELDS", "name cannot be empty");
  if (data.quantity !== undefined && (!Number.isFinite(data.quantity) || data.quantity <= 0)) {
    return badRequest(res, "INVALID_FIELDS", "quantity must be a number above 0");
  }
  if (data.expiryDate === false) return badRequest(res, "INVALID_FIELDS", "expiryDate must be a valid date");
  return null;
}

// Makes sure the item exists AND belongs to this user
async function findOwnItem(req, res) {
  const item = await prisma.inventoryItem.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!item) res.status(404).json({ error: { code: "NOT_FOUND", message: "Inventory item not found" } });
  return item;
}

// GET /api/inventory - soonest expiry first
router.get("/", async (req, res, next) => {
  try {
    const items = await prisma.inventoryItem.findMany({
      where: { userId: req.userId },
      orderBy: [{ expiryDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    });
    res.json(items);
  } catch (err) {
    next(err);
  }
});

// GET /api/inventory/expiring?days=2 - used by Person C for alerts (D7: 2 days ahead)
router.get("/expiring", async (req, res, next) => {
  try {
    const days = req.query.days === undefined ? 2 : Number(req.query.days);
    if (!Number.isInteger(days) || days < 0 || days > 30) {
      return badRequest(res, "INVALID_FIELDS", "days must be a whole number from 0 to 30");
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfWindow = new Date(startOfToday);
    endOfWindow.setDate(endOfWindow.getDate() + days);
    endOfWindow.setHours(23, 59, 59, 999);

    const items = await prisma.inventoryItem.findMany({
      where: { userId: req.userId, expiryDate: { gte: startOfToday, lte: endOfWindow } },
      orderBy: { expiryDate: "asc" },
    });
    res.json(items);
  } catch (err) {
    next(err);
  }
});

// POST /api/inventory
router.post("/", async (req, res, next) => {
  try {
    const data = pickFields(req.body);
    if (data.quantity === undefined) data.quantity = 1;
    if (validate(data, res, true)) return;

    const item = await prisma.inventoryItem.create({ data: { ...data, userId: req.userId } });
    res.status(201).json(item);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/inventory/:id
router.patch("/:id", async (req, res, next) => {
  try {
    if (!(await findOwnItem(req, res))) return;
    const data = pickFields(req.body);
    if (validate(data, res, false)) return;

    const item = await prisma.inventoryItem.update({ where: { id: req.params.id }, data });
    res.json(item);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/inventory/:id
router.delete("/:id", async (req, res, next) => {
  try {
    if (!(await findOwnItem(req, res))) return;
    await prisma.inventoryItem.delete({ where: { id: req.params.id } });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
