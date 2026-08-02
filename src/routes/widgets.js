import express from "express";
import { createWidget, findWidgetById, findWidgetsByUserId, updateWidget } from "../store.js";
import { auth } from "../middleware/auth.js";

const router = express.Router();

const VALID_TYPES = ["audio", "video"];

function wrap(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (e) {
      console.error("[widgets] error:", e.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  };
}

router.get(
  "/public/:id",
  wrap(async (req, res) => {
    const widget = await findWidgetById(req.params.id);
    if (!widget) return res.status(404).json({ error: "Widget not found" });
    res.json({ widget: { id: widget.id, name: widget.name, callTypes: widget.callTypes } });
  })
);

router.use(auth);

router.post(
  "/",
  wrap(async (req, res) => {
    const { name, callTypes } = req.body;
    const types = Array.isArray(callTypes) ? callTypes.filter((t) => VALID_TYPES.includes(t)) : undefined;
    const widget = await createWidget({ ownerId: req.user.id, name, callTypes: types });
    res.json({ widget });
  })
);

router.get(
  "/",
  wrap(async (req, res) => {
    res.json({ widgets: await findWidgetsByUserId(req.user.id) });
  })
);

router.get(
  "/:id",
  wrap(async (req, res) => {
    const widget = await findWidgetById(req.params.id);
    if (!widget || widget.ownerId !== req.user.id) {
      return res.status(404).json({ error: "Widget not found" });
    }
    res.json({ widget });
  })
);

router.put(
  "/:id",
  wrap(async (req, res) => {
    const widget = await findWidgetById(req.params.id);
    if (!widget || widget.ownerId !== req.user.id) {
      return res.status(404).json({ error: "Widget not found" });
    }
    const { name, callTypes } = req.body;
    const patch = {};
    if (name !== undefined) patch.name = name;
    if (callTypes !== undefined) {
      patch.callTypes = callTypes.filter((t) => VALID_TYPES.includes(t));
      if (!patch.callTypes.length) return res.status(400).json({ error: "Select at least one call type" });
    }
    res.json({ widget: await updateWidget(req.params.id, patch) });
  })
);

export default router;
