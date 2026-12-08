const express = require("express");
const prisma = require("../lib/prisma");
const requireAuth = require("../middleware/auth");
const { publicUser } = require("./auth");

const router = express.Router();
router.use(requireAuth);

// GET /api/me
router.get("/", async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "User not found" } });
    }
    res.json(publicUser(user));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
