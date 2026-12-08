const express = require("express");
const prisma = require("../lib/prisma");
const requireAuth = require("../middleware/auth");
const { publicUser } = require("./auth");

const router = express.Router();
router.use(requireAuth);

// Lowercase, trim and de-duplicate a list of strings
function cleanList(list) {
  return [...new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean))];
}

function publicHealthProfile(p) {
  return { allergies: p.allergies, dietaryPreferences: p.dietaryPreferences, consentGivenAt: p.consentGivenAt };
}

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

// DELETE /api/me - deletes the account; cascade rules remove all linked data (D3)
router.delete("/", async (req, res, next) => {
  try {
    await prisma.user.delete({ where: { id: req.userId } });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// GET /api/me/health-profile
router.get("/health-profile", async (req, res, next) => {
  try {
    const profile = await prisma.healthProfile.findUnique({ where: { userId: req.userId } });
    if (!profile) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "No health profile yet" } });
    }
    res.json(publicHealthProfile(profile));
  } catch (err) {
    next(err);
  }
});

// PUT /api/me/health-profile - requires explicit consent (UK GDPR special-category data)
router.put("/health-profile", async (req, res, next) => {
  try {
    const { allergies, dietaryPreferences, consent } = req.body;

    if (consent !== true) {
      return res.status(400).json({ error: { code: "CONSENT_REQUIRED", message: "Consent is needed to store allergy and diet information" } });
    }
    if (!Array.isArray(allergies) || !Array.isArray(dietaryPreferences)) {
      return res.status(400).json({ error: { code: "INVALID_FIELDS", message: "allergies and dietaryPreferences must be lists" } });
    }

    const data = { allergies: cleanList(allergies), dietaryPreferences: cleanList(dietaryPreferences) };
    const profile = await prisma.healthProfile.upsert({
      where: { userId: req.userId },
      update: data,
      create: { ...data, userId: req.userId, consentGivenAt: new Date() },
    });

    res.json(publicHealthProfile(profile));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
