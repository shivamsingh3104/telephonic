import dgram from "dgram";
import crypto from "crypto";
import { STUN_URLS, TURN, METERED_APPNAME, METERED_API_KEY } from "./config.js";

// Builds the ICE server list served to the widget + dashboard. Order of
// preference: custom TURN env config first, then Metered API-fetched creds,
// always on top of the public STUN servers.

let meteredCache = null; // { servers, expiresAt }

function normalizeMetered(d) {
  // Accepts both the plain array returned by the current Metered API
  // (https://<appname>.metered.live/api/v1/turn/credentials) and the older
  // { iceServers: [...] } envelope shape.
  const list = Array.isArray(d) ? d : d && Array.isArray(d.iceServers) ? d.iceServers : [];
  const out = [];
  for (const s of list) {
    if (!s || !s.urls) continue;
    out.push({ urls: s.urls, username: s.username, credential: s.credential });
  }
  return out;
}

function normalizeTurnUrl(url) {
  const u = String(url || "").trim();
  if (!u) return "";
  if (/^(turn|turns|stun|stuns):/i.test(u)) return u;
  return "turn:" + u;
}

async function meteredIceServers() {
  if (!METERED_API_KEY) return [];
  if (meteredCache && meteredCache.expiresAt > Date.now()) return meteredCache.servers;
  const url = METERED_APPNAME
    ? `https://${METERED_APPNAME}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(METERED_API_KEY)}`
    : `https://rtc.live.metered.ca/v1/turn/keys/${encodeURIComponent(METERED_API_KEY)}/credentials/generate`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const servers = normalizeMetered(data);
    if (!servers.length) throw new Error("no TURN servers in response");
    meteredCache = { servers, expiresAt: Date.now() + 60 * 60 * 1000 };
    console.log(`[rtc] Metered TURN credentials refreshed (${servers.length} servers, 1h ttl)`);
    return servers;
  } catch (e) {
    console.error("[rtc] Metered credential fetch failed:", e.message);
    return [];
  }
}

export async function getIceServers() {
  const servers = STUN_URLS.map((urls) => ({ urls }));

  const hasCustomCreds = TURN.url && TURN.username && TURN.credential;
  if (hasCustomCreds) {
    const custom = { urls: normalizeTurnUrl(TURN.url), username: TURN.username, credential: TURN.credential };
    servers.push(custom);
    if (TURN.tlsUrl) {
      servers.push({ urls: normalizeTurnUrl(TURN.tlsUrl), username: TURN.username, credential: TURN.credential });
    }
  }

  const metered = await meteredIceServers();
  metered.forEach((s) => servers.push(s));

  return servers;
}

export function turnInfo(iceServers) {
  const hasTurn = (iceServers || []).some((s) => {
    const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
    return urls.some((u) => /^turn:/i.test(u) || /^turns:/i.test(u));
  });
  if (METERED_API_KEY) {
    return {
      turn: hasTurn,
      provider: "metered",
      warning: hasTurn
        ? null
        : METERED_APPNAME
          ? "METERED_API_KEY is set but TURN credentials could not be fetched (check the API key / network)."
          : "METERED_API_KEY is set but METERED_APPNAME is missing — set both (e.g. METERED_APPNAME=demo, METERED_API_KEY=...) so the backend can call https://<appname>.metered.live.",
    };
  }
  if (TURN.url && TURN.username && TURN.credential) return { turn: hasTurn, provider: "custom", warning: null };
  return { turn: false, provider: "none", warning: "No TURN relay configured — cross-device calls may have no audio. Set METERED_API_KEY or TURN_* env vars." };
}

/* ---------------- reachability diagnostics (for /api/rtc/status) ---------------- */

function stunBindingProbe(host, port, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket("udp4");
    const txId = crypto.randomBytes(12).toString("hex");
    const h = Buffer.alloc(20);
    h.writeUInt16BE(0x0001, 0); // STUN Binding request
    h.writeUInt32BE(0x2112a442, 4);
    Buffer.from(txId, "hex").copy(h, 8);
    const timer = setTimeout(() => { sock.close(); resolve({ reachable: false, error: "timeout" }); }, timeoutMs);
    sock.on("message", (data) => {
      clearTimeout(timer);
      sock.close();
      resolve({ reachable: data.readUInt16BE(0) === 0x0101, error: null });
    });
    sock.on("error", (e) => {
      clearTimeout(timer);
      sock.close();
      resolve({ reachable: false, error: e.message });
    });
    sock.send(h, port, host, (e) => {
      if (e) {
        clearTimeout(timer);
        sock.close();
        resolve({ reachable: false, error: e.message });
      }
    });
  });
}

function tcpConnect(host, port, timeoutMs = 4000) {
  return new Promise((resolve) => {
    import("net").then(({ default: net }) => {
      const sock = net.connect({ host, port });
      const timer = setTimeout(() => { sock.destroy(); resolve({ reachable: false, error: "timeout" }); }, timeoutMs);
      sock.once("connect", () => { clearTimeout(timer); sock.destroy(); resolve({ reachable: true, error: null }); });
      sock.once("error", (e) => { clearTimeout(timer); sock.destroy(); resolve({ reachable: false, error: e.message }); });
    }).catch((e) => resolve({ reachable: false, error: e.message }));
  });
}

function parseUrl(url) {
  const isTls = /^turns:/i.test(url) || /^stuns:/i.test(url);
  const tcp = /[?&]transport=tcp/i.test(url);
  let rest = url.replace(/^turns:/i, "").replace(/^stuns:/i, "").replace(/^turn:/i, "").replace(/^stun:/i, "");
  const q = rest.indexOf("?");
  if (q !== -1) rest = rest.slice(0, q);
  let host = rest, port = "";
  const idx = rest.lastIndexOf(":");
  if (idx !== -1 && /^\d+$/.test(rest.slice(idx + 1))) {
    host = rest.slice(0, idx);
    port = rest.slice(idx + 1);
  }
  if (!host) return null;
  return { host, port: port || (isTls ? "443" : "3478"), tls: isTls, tcp };
}

export async function probeIceServers(servers) {
  const seen = new Set();
  const out = [];
  for (const s of servers) {
    const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
    for (const url of urls) {
      const p = parseUrl(url);
      if (!p || !p.host) { out.push({ url, reachable: false, error: "bad url" }); continue; }
      const key = p.host + ":" + p.port + (p.tcp ? ":tcp" : "");
      if (seen.has(key)) continue;
      seen.add(key);
      const r = p.tcp || p.tls ? await tcpConnect(p.host, Number(p.port)) : await stunBindingProbe(p.host, Number(p.port));
      out.push({ url, host: p.host, port: p.port, transport: p.tcp || p.tls ? "tcp" : "udp", reachable: r.reachable, error: r.error });
    }
  }
  return out;
}
