import { logEvent } from "./store.js";

const ownerCount = new Map(); // widgetId -> number of connected owner sockets

function safeLog(promise) {
  promise.catch(() => {});
}

export function setupSocket(io) {
  io.on("connection", (socket) => {
    socket.on("owner:join", ({ widgetId }) => {
      if (!widgetId) return;
      socket.join(`widget:${widgetId}`);
      socket.data.widgetId = widgetId;
      socket.data.role = "owner";
      ownerCount.set(widgetId, (ownerCount.get(widgetId) || 0) + 1);
      io.to(`widget:${widgetId}`).emit("owner:status", {
        widgetId,
        online: true,
        count: ownerCount.get(widgetId),
      });
    });

    socket.on("visitor:join", ({ widgetId }) => {
      if (!widgetId) return;
      socket.join(`widget:${widgetId}`);
      socket.data.widgetId = widgetId;
      socket.data.role = "visitor";
      const count = ownerCount.get(widgetId) || 0;
      socket.emit("owner:status", { widgetId, online: count > 0, count });
    });

    // Visitor -> owner. Server routes to all owner sockets in the widget room.
    socket.on("call:offer", ({ to, from, offer, mode }) => {
      if (!socket.data.widgetId) return;
      socket.to(`widget:${to}`).emit("call:offer", {
        from,
        offer,
        mode: mode === "video" ? "video" : "audio",
        callerId: socket.id,
      });
      safeLog(logEvent({ type: "call.offer", widgetId: to, callerName: from || "Visitor", mode: mode === "video" ? "video" : "audio" }));
    });

    // Owner -> specific caller.
    socket.on("call:answer", ({ callerId, answer }) => {
      io.to(callerId).emit("call:answer", { answer, ownerId: socket.id });
    });

    // Owner -> specific caller (reject).
    socket.on("call:reject", ({ callerId }) => {
      io.to(callerId).emit("call:reject", { ownerId: socket.id });
      safeLog(logEvent({ type: "call.reject", widgetId: socket.data.widgetId }));
    });

    // Either side: ICE candidates routed to the specific peer socket.
    socket.on("call:ice", ({ to, candidate }) => {
      io.to(to).emit("call:ice", { candidate, from: socket.id });
    });

    // Either side signals the call went live (after answer). Used for duration tracking.
    socket.on("call:started", ({ to }) => {
      socket.data.callStart = Date.now();
      io.to(to).emit("call:started", { from: socket.id });
    });

    // Either side hangs up / ends the call.
    socket.on("call:end", ({ to }) => {
      const durationSec = socket.data.callStart
        ? Math.round((Date.now() - socket.data.callStart) / 1000)
        : 0;
      safeLog(logEvent({ type: "call.end", widgetId: socket.data.widgetId, role: socket.data.role, durationSec }));
      io.to(to).emit("call:end", { from: socket.id });
    });

    // Renegotiation (track add/remove for screen share etc).
    socket.on("call:renegotiate", ({ to, offer }) => {
      io.to(to).emit("call:renegotiate", { from: socket.id, offer });
    });

    socket.on("call:renegotiate:answer", ({ to, answer }) => {
      io.to(to).emit("call:renegotiate:answer", { from: socket.id, answer });
    });

    // Screen-share status signal.
    socket.on("call:screen", ({ to, action }) => {
      io.to(to).emit("call:screen", { from: socket.id, action });
      safeLog(logEvent({ type: "call.screenShare", widgetId: socket.data.widgetId, action }));
    });

    // Visitor cancels while it is still ringing.
    socket.on("call:cancel", ({ to }) => {
      io.to(to).emit("call:cancel", { from: socket.id });
      safeLog(logEvent({ type: "call.cancel", widgetId: socket.data.widgetId }));
    });

    socket.on("disconnect", () => {
      const widgetId = socket.data.widgetId;
      if (widgetId && socket.data.role === "owner") {
        const count = (ownerCount.get(widgetId) || 1) - 1;
        if (count <= 0) {
          ownerCount.delete(widgetId);
          io.to(`widget:${widgetId}`).emit("owner:status", {
            widgetId,
            online: false,
            count: 0,
          });
        } else {
          ownerCount.set(widgetId, count);
        }
      }
    });
  });
}
