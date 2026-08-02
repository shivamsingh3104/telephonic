import "./config.js";
import express from "express";
import http from "http";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Server } from "socket.io";
import authRoutes from "./routes/auth.js";
import widgetRoutes from "./routes/widgets.js";
import adminRoutes from "./routes/admin.js";
import { setupSocket } from "./socket.js";
import { initStore, setIo } from "./store.js";
import { getIceServers, probeIceServers, turnInfo } from "./rtc.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true }));

// Public RTC config: widget + dashboard both fetch this so ICE servers
// (STUN + TURN relay) stay in sync from one place. TURN comes from the
// METERED_API_KEY or TURN_* env vars — STUN alone only works when both peers
// are directly reachable (same network without isolation).
app.get("/api/rtc", async (_req, res) => {
  const iceServers = await getIceServers();
  res.json({ iceServers, ...turnInfo(iceServers) });
});

// Diagnostics: probes every configured STUN/TURN server so you can instantly
// see in a browser whether the relay is reachable from the server's network.
// e.g. open https://YOURAPP.onrender.com/api/rtc/status
app.get("/api/rtc/status", async (_req, res) => {
  const iceServers = await getIceServers();
  const servers = await probeIceServers(iceServers);
  res.json({ ...turnInfo(iceServers), servers });
});

app.use("/api/auth", authRoutes);
app.use("/api/widgets", widgetRoutes);
app.use("/api/admin", adminRoutes);
app.use(express.static(path.join(__dirname, "..", "public")));

// Serve the built React app from the same origin so the widget embed code
// automatically uses the server's real domain (works on Render too).
const frontendDist = path.join(__dirname, "..", "frontend", "dist");
if (fs.existsSync(path.join(frontendDist, "index.html"))) {
  app.use(express.static(frontendDist));
  app.use((req, res, next) => {
    if (req.method !== "GET") return next();
    if (req.path.startsWith("/api") || req.path.startsWith("/socket.io")) return next();
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

await initStore();
setIo(io);
setupSocket(io);

const PORT = process.env.PORT || 5001;
server.listen(PORT, () => {
  console.log(`Telephonic backend running on http://localhost:${PORT}`);
});