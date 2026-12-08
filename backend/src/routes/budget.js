const express = require("express");
const prisma = require("../lib/prisma");
const requireAuth = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

const PERIODS = ["WEEKLY", "MONTHLY"];

function badRequest(res, code, message) {
  return res.status(400).json({ error: { code, message } });
}

// Finds the current week/month window, counting forward from the budget's start date
function currentWindow(budget, now = new Date()) {
  const next = (d) => {
    const n = new Date(d);
    if (budget.period === "WEEKLY") n.setDate(n.getDate() + 7);
    else n.setMonth(n.getMonth() + 1);
    return n;
  };
  let start = new Date(budget.startDate);
  let end = next(start);
  while (end <= now) {
    start = end;
    end = next(start);
  }
  return { start, end };
}

// The user's current budget is their most recent one
function latestBudget(userId) {
  return prisma.budget.findFirst({ where: { userId }, orderBy: { startDate: "desc" } });
}

// GET /api/budget
router.get("/", async (req, res, next) => {
  try {
    const budget = await latestBudget(req.userId);
    if (!budget) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "No budget set yet" } });
    }
    res.json(budget);
  } catch (err) {
    next(err);
  }
});

// PUT /api/budget - creates the budget, or updates the current one
router.put("/", async (req, res, next) => {
  try {
    const amountPence = Number(req.body.amountPence);
    const period = String(req.body.period || "").toUpperCase();
    const startDate = req.body.startDate ? new Date(req.body.startDate) : new Date();

    if (!Number.isInteger(amountPence) || amountPence <= 0) {
      return badRequest(res, "INVALID_FIELDS", "amountPence must be a whole number above 0");
    }
    if (!PERIODS.includes(period)) {
      return badRequest(res, "INVALID_FIELDS", "period must be WEEKLY or MONTHLY");
    }
    if (isNaN(startDate.getTime())) {
      return badRequest(res, "INVALID_FIELDS", "startDate must be a valid date");
    }

    const data = { amountPence, period, startDate };
    const existing = await latestBudget(req.userId);
    const budget = existing
      ? await prisma.budget.update({ where: { id: existing.id }, data })
      : await prisma.budget.create({ data: { ...data, userId: req.userId } });

    res.json(budget);
  } catch (err) {
    next(err);
  }
});

// GET /api/budget/summary - spent and remaining in the current week or month
router.get("/summary", async (req, res, next) => {
  try {
    const budget = await latestBudget(req.userId);
    if (!budget) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "No budget set yet" } });
    }

    const { start, end } = currentWindow(budget);
    const total = await prisma.transaction.aggregate({
      _sum: { amountPence: true },
      where: { userId: req.userId, createdAt: { gte: start, lt: end } },
    });
    const spentPence = total._sum.amountPence || 0;

    res.json({
      amountPence: budget.amountPence,
      spentPence,
      remainingPence: budget.amountPence - spentPence,
      period: budget.period,
      startDate: start,
      endDate: end,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.currentWindow = currentWindow;
