import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  increment,
} from "firebase/firestore";
import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import * as jsonDb from "./db.js";
import { ADMIN_EMAIL } from "./admin.js";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDpdbR-v7lM-Eiwii6hBzmRXYRb8TNZFw4",
  authDomain: "telephonic-d9981.firebaseapp.com",
  projectId: "telephonic-d9981",
  storageBucket: "telephonic-d9981.firebasestorage.app",
  messagingSenderId: "618754491793",
  appId: "1:618754491793:web:35f6617e197dff21f44630",
  measurementId: "G-DMJW04KHEX",
};

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin@123";

let db = null;
let usingFirestore = false;
let ioRef = null;

export function setIo(io) {
  ioRef = io;
}

export function storeStatus() {
  return { usingFirestore, backend: usingFirestore ? "firestore" : "json" };
}

async function withFs(fn, fb) {
  if (!usingFirestore) return fb();
  try {
    return await fn();
  } catch (e) {
    console.warn("[store] Firestore op failed, using JSON fallback:", e.message);
    return fb();
  }
}

export async function initStore() {
  try {
    const app = initializeApp(FIREBASE_CONFIG);
    db = getFirestore(app);
    await getDoc(doc(db, "users", "probe-" + randomUUID()));
    usingFirestore = true;
    console.log("[store] Firestore connected for", FIREBASE_CONFIG.projectId);
    await seedFromJsonIfEmpty();
  } catch (e) {
    usingFirestore = false;
    console.warn("[store] Firestore unavailable — falling back to JSON db:", e.message);
  }
  await ensureAdmin();
  console.log("[store] using backend:", storeStatus().backend);
  return usingFirestore;
}

async function seedFromJsonIfEmpty() {
  const snap = await getDocs(query(collection(db, "users"), limit(1)));
  if (snap.empty) {
    const users = jsonDb.getAllUsers();
    for (const u of users) await setDoc(doc(db, "users", u.id), u);
    const widgets = jsonDb.getAllWidgets();
    for (const w of widgets) await setDoc(doc(db, "widgets", w.id), w);
    console.log(`[store] Seeded ${users.length} users and ${widgets.length} widgets into Firestore`);
  }
}

export async function ensureAdmin() {
  const existing = await findUserByEmail(ADMIN_EMAIL);
  if (existing) return existing;
  const hashed = await bcrypt.hash(ADMIN_PASSWORD, 10);
  return createUser({ name: "Admin", email: ADMIN_EMAIL, password: hashed });
}

export async function createUser({ name, email, password }) {
  const rec = {
    id: randomUUID(),
    name,
    email: email.toLowerCase(),
    password,
    createdAt: new Date().toISOString(),
  };
  if (usingFirestore) {
    try {
      await setDoc(doc(db, "users", rec.id), rec);
      await logEvent({ type: "user.register", userId: rec.id, name: rec.name, email: rec.email });
    } catch (e) {
      console.warn("[store] Firestore createUser failed:", e.message);
    }
  }
  if (!jsonDb.findUserByEmail(rec.email)) jsonDb.createUser({ ...rec });
  return rec;
}

export async function findUserByEmail(email) {
  const norm = email.toLowerCase();
  return withFs(
    async () => {
      const snap = await getDocs(query(collection(db, "users"), where("email", "==", norm)));
      return snap.empty ? null : snap.docs[0].data();
    },
    () => jsonDb.findUserByEmail(norm)
  );
}

export async function findUserById(id) {
  return withFs(
    async () => {
      const snap = await getDoc(doc(db, "users", id));
      return snap.exists() ? snap.data() : null;
    },
    () => jsonDb.findUserById(id)
  );
}

export async function updateLastLogin(userId) {
  const at = new Date().toISOString();
  if (usingFirestore) {
    try {
      await updateDoc(doc(db, "users", userId), { lastLoginAt: at, loginCount: increment(1) });
    } catch (e) {
      /* json mirror below */
    }
  }
  jsonDb.updateLastLogin(userId, at);
}

export async function createWidget({ ownerId, name, callTypes }) {
  const rec = {
    id: randomUUID().replace(/-/g, "").slice(0, 20),
    ownerId,
    name: name || "My Widget",
    callTypes: Array.isArray(callTypes) && callTypes.length ? callTypes : ["audio", "video"],
    createdAt: new Date().toISOString(),
  };
  if (usingFirestore) {
    try {
      await setDoc(doc(db, "widgets", rec.id), rec);
      await logEvent({ type: "widget.create", widgetId: rec.id, name: rec.name, ownerId: rec.ownerId });
    } catch (e) {
      console.warn("[store] Firestore createWidget failed:", e.message);
    }
  }
  jsonDb.createWidget({ ...rec });
  return rec;
}

export async function findWidgetById(id) {
  return withFs(
    async () => {
      const snap = await getDoc(doc(db, "widgets", id));
      return snap.exists() ? snap.data() : null;
    },
    () => jsonDb.findWidgetById(id)
  );
}

export async function findWidgetsByUserId(ownerId) {
  return withFs(
    async () => {
      const snap = await getDocs(query(collection(db, "widgets"), where("ownerId", "==", ownerId)));
      return snap.docs.map((d) => d.data());
    },
    () => jsonDb.findWidgetsByUserId(ownerId)
  );
}

export async function updateWidget(id, patch) {
  const clean = {};
  if (typeof patch.name === "string" && patch.name.trim()) clean.name = patch.name.trim();
  if (Array.isArray(patch.callTypes) && patch.callTypes.length) clean.callTypes = patch.callTypes;
  if (usingFirestore) {
    try {
      await updateDoc(doc(db, "widgets", id), clean);
      const snap = await getDoc(doc(db, "widgets", id));
      return snap.exists() ? snap.data() : null;
    } catch (e) {
      console.warn("[store] Firestore updateWidget failed:", e.message);
    }
  }
  return jsonDb.updateWidget(id, clean);
}

export async function logEvent(data) {
  const evt = { type: data.type, at: new Date().toISOString() };
  for (const k of Object.keys(data)) {
    if (k !== "type") evt[k] = data[k];
  }
  if (usingFirestore) {
    try {
      await addDoc(collection(db, "events"), evt);
    } catch (e) {
      /* activity log is best-effort */
    }
  }
  if (ioRef) ioRef.emit("admin:event", evt);
  return evt;
}

export async function adminOverview() {
  const [users, widgets, events] = await Promise.all([adminUsers(1000), adminWidgets(1000), adminEvents(500)]);
  const calls = events.filter((e) => e.type === "call.end");
  const today = new Date().toISOString().slice(0, 10);
  const totalLogins = users.reduce((n, u) => n + (u.loginCount || 0), 0);
  return {
    users: users.length,
    widgets: widgets.length,
    calls: calls.length,
    callsToday: calls.filter((e) => (e.at || "").slice(0, 10) === today).length,
    registrations: events.filter((e) => e.type === "user.register").length,
    totalLogins,
    store: storeStatus(),
  };
}

export async function adminUsers(max = 500) {
  const [users, widgets] = await Promise.all([
    withFs(
      async () => {
        const snap = await getDocs(query(collection(db, "users"), orderBy("createdAt", "desc"), limit(max)));
        return snap.docs.map((d) => d.data());
      },
      () => jsonDb.getAllUsers().slice().reverse()
    ),
    withFs(
      async () => (await getDocs(query(collection(db, "widgets"), limit(2000)))).docs.map((d) => d.data()),
      () => jsonDb.getAllWidgets()
    ),
  ]);
  const widgetCount = new Map();
  for (const w of widgets) widgetCount.set(w.ownerId, (widgetCount.get(w.ownerId) || 0) + 1);
  return users.map((u) => ({
    ...u,
    widgetCount: widgetCount.get(u.id) || 0,
    loginCount: u.loginCount || 0,
  }));
}

export async function adminWidgets(max = 500) {
  return withFs(
    async () => {
      const snap = await getDocs(query(collection(db, "widgets"), orderBy("createdAt", "desc"), limit(max)));
      return snap.docs.map((d) => d.data());
    },
    () => jsonDb.getAllWidgets().slice().reverse()
  );
}

export async function adminEvents(max = 300) {
  const events = await withFs(
    async () => {
      const snap = await getDocs(query(collection(db, "events"), orderBy("at", "desc"), limit(max)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    () => []
  );
  return annotateEvents(events);
}

async function annotateEvents(events) {
  if (!events.length) return events;
  const [widgets, users] = await Promise.all([
    withFs(
      async () => (await getDocs(query(collection(db, "widgets"), limit(2000)))).docs.map((d) => d.data()),
      () => jsonDb.getAllWidgets()
    ),
    withFs(
      async () => (await getDocs(query(collection(db, "users"), limit(2000)))).docs.map((d) => d.data()),
      () => jsonDb.getAllUsers()
    ),
  ]);
  const ownerByWidget = new Map(widgets.map((w) => [w.id, w.ownerId]));
  const emailById = new Map(users.map((u) => [u.id, u.email]));
  return events.map((e) => {
    const ownerId = e.widgetId ? ownerByWidget.get(e.widgetId) : undefined;
    return {
      ...e,
      ownerEmail: ownerId ? emailById.get(ownerId) : undefined,
      userEmail: e.userId ? emailById.get(e.userId) : undefined,
    };
  });
}
