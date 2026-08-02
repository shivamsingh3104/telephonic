import express from "express";
import { auth } from "../middleware/auth.js";
import { isAdmin } from "../admin.js";
import { adminOverview, adminUsers, adminWidgets, adminEvents } from "../store.js";

const router = express.Router();

router.use(auth);
router.use((req, res, next) => {
  if (!isAdmin(req.user?.email)) {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
});

function wrap(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (e) {
      console.error("[admin] error:", e.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  };
}

router.get(
  "/overview",
  wrap(async (_req, res) => {
    res.json(await adminOverview());
  })
);

router.get(
  "/users",
  wrap(async (_req, res) => {
    res.json({ users: await adminUsers() });
  })
);

router.get(
  "/widgets",
  wrap(async (_req, res) => {
    res.json({ widgets: await adminWidgets() });
  })
);

router.get(
  "/events",
  wrap(async (_req, res) => {
    res.json({ events: await adminEvents() });
  })
);

export default router;
