const express = require("express");
const prisma = require("../lib/prisma");
const requireAuth = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

// GET /api/transactions - newest first
router.get("/", async (req, res, next) => {
  try {
    const transactions = await prisma.transaction.findMany({
      where: { userId: req.userId },
      orderBy: { createdAt: "desc" },
    });
    res.json(transactions);
  } catch (err) {
    next(err);
  }
});

// POST /api/transactions - the ONLY place spending is recorded (B's "mark as bought" calls this)
router.post("/", async (req, res, next) => {
  try {
    const amountPence = Number(req.body.amountPence);
    const description = String(req.body.description || "").trim();

    if (!Number.isInteger(amountPence) || amountPence <= 0) {
      return res.status(400).json({ error: { code: "INVALID_FIELDS", message: "amountPence must be a whole number above 0" } });
    }
    if (!description) {
      return res.status(400).json({ error: { code: "MISSING_FIELDS", message: "description is required" } });
    }

    const transaction = await prisma.transaction.create({
      data: { amountPence, description, userId: req.userId },
    });
    res.status(201).json(transaction);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
