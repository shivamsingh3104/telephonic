import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load .env ONLY for local development. On Render (or any host where the
// file is absent) this is a no-op — env vars come from the platform.
const envFile = path.join(__dirname, "..", ".env");
if (fs.existsSync(envFile)) {
  dotenv.config({ path: envFile });
}

// Server
export const PORT = process.env.PORT || 5001;

// Auth — change JWT_SECRET in production (Render env var)
export const JWT_SECRET = process.env.JWT_SECRET || "telephonic-dev-secret";

// Admin account (single admin)
export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin11@gmail.com").toLowerCase();
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin@123";

// Public STUN servers. A STUN-only setup only works when both peers can reach
// each other directly (same network, no client/AP isolation). For calls
// across different networks/NAT — or on WiFi with device isolation — a TURN
// relay is REQUIRED or the call connects with no audio.
export const STUN_URLS = [
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
  "stun:stun.cloudflare.com:3478",
];

// Direct TURN relay config. Set these to your own relay (Metered paid,
// Twilio Network Traversal, Cloudflare Calls, or self-hosted coturn). Leave
// empty to rely on METERED_API_KEY or STUN-only.
export const TURN = {
  url: process.env.TURN_URL || "",
  tlsUrl: process.env.TURN_TLS_URL || "",
  username: process.env.TURN_USERNAME || "",
  credential: process.env.TURN_CREDENTIAL || "",
};

// Metered free/paid TURN. When METERED_APPNAME + METERED_API_KEY are set,
// the backend fetches fresh TURN credentials from Metered's REST API
// (https://<appname>.metered.live/api/v1/turn/credentials?apiKey=...) and
// serves them via /api/rtc — no manual credential management needed.
// Get both: https://dashboard.metered.ca/signup (free) -> TURN Server ->
// create credential. Copy the API key AND your Metered Domain/appname
// (the "<name>.metered.live" part, without the domain suffix).
// This is the recommended free option.
export const METERED_APPNAME = process.env.METERED_APPNAME || "";
export const METERED_API_KEY = process.env.METERED_API_KEY || "";

// Firebase web config (Firestore). These are public client keys — they ship
// with any web app — but are overridable per environment.
export const FIREBASE = {
  apiKey: process.env.FIREBASE_API_KEY || "AIzaSyDpdbR-v7lM-Eiwii6hBzmRXYRb8TNZFw4",
  authDomain: process.env.FIREBASE_AUTH_DOMAIN || "telephonic-d9981.firebaseapp.com",
  projectId: process.env.FIREBASE_PROJECT_ID || "telephonic-d9981",
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "telephonic-d9981.firebasestorage.app",
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "618754491793",
  appId: process.env.FIREBASE_APP_ID || "1:618754491793:web:35f6617e197dff21f44630",
  measurementId: process.env.FIREBASE_MEASUREMENT_ID || "G-DMJW04KHEX",
};
