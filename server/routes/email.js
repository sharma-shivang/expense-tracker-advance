import { Router } from "express";
import jwt from "jsonwebtoken";
import auth from "../middleware/auth.js";
import EmailLink from "../models/EmailLink.js";
import {
  buildAuthUrl,
  exchangeCode,
  gmailProfile,
} from "../services/gmail.js";
import { syncEmailAccount } from "../services/emailSync.js";

const router = Router();
const APP_ORIGIN = process.env.APP_ORIGIN || "http://localhost:5173";

router.get("/connect", auth, (req, res) => {
  try {
    const url = buildAuthUrl(jwt.sign({ id: req.userId }, process.env.JWT_SECRET, { expiresIn: "10m" }));
    res.json({ url });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get(
  "/callback",
  wrap(async (req, res) => {
    try {
      const { code, state } = req.query;
      if (!code || !state) return res.status(400).send("Missing code or state");

      const payload = jwt.verify(String(state), process.env.JWT_SECRET);
      const tokenData = await exchangeCode(String(code));
      const gmailEmail = await gmailProfile(tokenData.accessToken);

      await EmailLink.findOneAndUpdate(
        { user: payload.id },
        { user: payload.id, provider: "gmail", email: gmailEmail, refreshToken: tokenData.refreshToken, lastSyncedAt: null },
        { upsert: true, setDefaultsOnInsert: true }
      );

      res.redirect(`${APP_ORIGIN}/settings?email-connected=1`);
    } catch (err) {
      res.redirect(`${APP_ORIGIN}/settings?email-error=${encodeURIComponent(err.message)}`);
    }
  })
);

router.get(
  "/status",
  auth,
  wrap(async (req, res) => {
    const link = await EmailLink.findOne({ user: req.userId });
    res.json({ linked: !!link, email: link?.email ?? null, lastSyncedAt: link?.lastSyncedAt ?? null });
  })
);

router.post(
  "/sync",
  auth,
  wrap(async (req, res) => {
    const result = await syncEmailAccount(req.userId, {
      auto: req.body?.auto === true,
      rescan: req.body?.rescan === true || req.body?.force === true,
    });
    res.json(result);
  })
);

router.post(
  "/unlink",
  auth,
  wrap(async (req, res) => {
    await EmailLink.deleteOne({ user: req.userId });
    res.json({ ok: true });
  })
);

export default router;
