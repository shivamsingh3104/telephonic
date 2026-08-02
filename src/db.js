import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, "..", "data", "db.json");

let data = { users: [], widgets: [] };

function load() {
  try {
    if (fs.existsSync(DB_PATH)) {
      data = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
      data.users = data.users || [];
      const widgets = (data.widgets || []).map((w) => {
        const callTypes = Array.isArray(w.callTypes) && w.callTypes.length ? w.callTypes : ["audio", "video"];
        return { ...w, callTypes };
      });
      if (JSON.stringify(widgets) !== JSON.stringify(data.widgets)) {
        data.widgets = widgets;
        save();
      } else {
        data.widgets = widgets;
      }
    }
  } catch (err) {
    console.error("Failed to load db, starting fresh", err.message);
  }
}

function save() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

export function createUser({ id, name, email, password }) {
  const user = {
    id: id || randomUUID(),
    name,
    email,
    password,
    createdAt: new Date().toISOString(),
  };
  data.users.push(user);
  save();
  return user;
}

export function findUserByEmail(email) {
  return data.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
}

export function findUserById(id) {
  return data.users.find((u) => u.id === id);
}

export function createWidget({ id, ownerId, name, callTypes }) {
  const widget = {
    id: id || randomUUID().replace(/-/g, "").slice(0, 20),
    ownerId,
    name: name || "My Widget",
    callTypes: Array.isArray(callTypes) && callTypes.length ? callTypes : ["audio", "video"],
    createdAt: new Date().toISOString(),
  };
  data.widgets.push(widget);
  save();
  return widget;
}

export function updateWidget(id, patch) {
  const widget = data.widgets.find((w) => w.id === id);
  if (!widget) return null;
  if (typeof patch.name === "string" && patch.name.trim()) widget.name = patch.name.trim();
  if (Array.isArray(patch.callTypes) && patch.callTypes.length) widget.callTypes = patch.callTypes;
  save();
  return widget;
}

export function findWidgetById(id) {
  return data.widgets.find((w) => w.id === id);
}

export function findWidgetsByUserId(ownerId) {
  return data.widgets.filter((w) => w.ownerId === ownerId);
}

export function updateLastLogin(userId, at) {
  const user = data.users.find((u) => u.id === userId);
  if (user) {
    user.lastLoginAt = at;
    user.loginCount = (user.loginCount || 0) + 1;
    save();
  }
}

export function getAllUsers() {
  return data.users;
}

export function getAllWidgets() {
  return data.widgets;
}

load();
