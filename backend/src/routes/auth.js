const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const prisma = require("../lib/prisma");

const router = express.Router();

// Never send the password hash back
function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt };
}

function makeToken(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "7d" });
}

// POST /api/auth/register
router.post("/register", async (req, res, next) => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password || !name) {
      return res.status(400).json({ error: { code: "MISSING_FIELDS", message: "email, password and name are required" } });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: { code: "WEAK_PASSWORD", message: "Password must be at least 8 characters" } });
    }

    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (existing) {
      return res.status(409).json({ error: { code: "EMAIL_TAKEN", message: "An account with this email already exists" } });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { email: email.toLowerCase(), passwordHash, name },
    });

    res.status(201).json({ token: makeToken(user.id), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = email ? await prisma.user.findUnique({ where: { email: email.toLowerCase() } }) : null;

    if (!user || !password || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Wrong email or password" } });
    }

    res.json({ token: makeToken(user.id), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

module.exports = { router, publicUser };
