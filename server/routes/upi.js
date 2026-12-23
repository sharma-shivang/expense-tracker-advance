import { Router } from "express";
import auth from "../middleware/auth.js";
import {
  dismissPendingUpi,
  getUpiState,
  ingestUpiTransaction,
  markUpiNotificationRead,
  savePendingUpi,
} from "../services/upi.js";

const router = Router();

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get(
  "/",
  auth,
  wrap(async (req, res) => {
    res.json(await getUpiState(req.userId));
  })
);

/** Accepts a UPI transaction alert (from share target, automation, or email sync). */
router.post(
  "/ingest",
  auth,
  wrap(async (req, res) => {
    const result = await ingestUpiTransaction(req.userId, req.body || {});
    res.status(result.autoSaved || result.pending ? 201 : 200).json(result);
  })
);

router.post(
  "/pending/:id/save",
  auth,
  wrap(async (req, res) => {
    const result = await savePendingUpi(req.userId, req.params.id, req.body?.category);
    res.json(result);
  })
);

router.post(
  "/pending/:id/dismiss",
  auth,
  wrap(async (req, res) => {
    const pending = await dismissPendingUpi(req.userId, req.params.id);
    res.json({ pending });
  })
);

router.post(
  "/notifications/:id/read",
  auth,
  wrap(async (req, res) => {
    const notification = await markUpiNotificationRead(req.userId, req.params.id);
    res.json({ notification });
  })
);

export default router;
