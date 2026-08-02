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
