import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createUser, findUserByEmail, findUserById, updateLastLogin, logEvent } from "../store.js";
import { auth } from "../middleware/auth.js";
import { isAdmin } from "../admin.js";

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "telephonic-dev-secret";

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: isAdmin(user.email) ? "admin" : "user",
  };
}

function wrap(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (e) {
      console.error("[auth] error:", e.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  };
}

router.post(
  "/register",
  wrap(async (req, res) => {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email and password are required" });
    }
    if (await findUserByEmail(email)) {
      return res.status(400).json({ error: "Email already registered" });
    }
    const hashed = await bcrypt.hash(password, 10);
    const user = await createUser({ name, email: email.toLowerCase(), password: hashed });
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, user: publicUser(user) });
  })
);

router.post(
  "/login",
  wrap(async (req, res) => {
    const { email, password } = req.body;
    const user = await findUserByEmail(email);
    if (!user || !(await bcrypt.compare(password || "", user.password))) {
      return res.status(400).json({ error: "Invalid email or password" });
    }
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: "7d" });
    await updateLastLogin(user.id);
    await logEvent({ type: "user.login", userId: user.id, email: user.email });
    res.json({ token, user: publicUser(user) });
  })
);

router.get(
  "/me",
  auth,
  wrap(async (req, res) => {
    const user = await findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ user: publicUser(user) });
  })
);

export default router;
