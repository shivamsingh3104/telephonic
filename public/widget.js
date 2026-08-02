/* Telephonic call widget — tawk.to style (audio + video, screen share, whiteboard) */
(function () {
  "use strict";

  var SCRIPT = document.currentScript;
  var WIDGET_ID = SCRIPT && SCRIPT.getAttribute("data-widget-id");
  if (WIDGET_ID) {
    WIDGET_ID = WIDGET_ID.replace(/[<>]/g, "").trim();
  }
  if (!WIDGET_ID) {
    console.error("Telephonic: missing data-widget-id attribute");
    return;
  }

  var SERVER_URL = new URL(SCRIPT.src).origin;
  var iceServers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ];

  /* ---------------- state ---------------- */
  var state = "idle"; // idle | panel | connecting | calling | inCall
  var mode = "audio"; // audio | video
  var socket = null;
  var pc = null;
  var localStream = null;
  var remoteStream = null;
  var peerId = null;
  var audioEl = null;
  var toneCtx = null;
  var ringbackTimer = null;
  var callTimeoutTimer = null;
  var muted = false;
  var camOff = false;
  var soundBlocked = false;
  var iceDiag = "";
  var iceDiagTimer = null;
  var ownerOnline = false;
  var statusHandler = null;
  var widgetName = "Telephonic";
  var callTypes = ["audio", "video"];
  var pendingLocalCandidates = [];
  var pendingRemoteCandidates = [];
  var remoteSet = false;
  var lastStatus = null;

  // call session extras
  var timerSec = 0;
  var timerInterval = null;
  var sharing = false;
  var remoteVideoMode = false; // peer shares screen during an audio call
  var fullscreen = false;
  var dc = null; // whiteboard data channel
  var screenTrack = null;
  var cameraVideoTrack = null;

  // perfect negotiation flags (widget is the caller -> impolite)
  var isPolite = false;
  var makingOffer = false;
  var ignoreOffer = false;
  var canRenegotiate = false;

  // whiteboard
  var wbOpen = false;
  var wbCanvas = null;
  var wbCtx = null;
  var wbStrokes = [];
  var wbColor = "#111827";
  var wbWidth = 4;
  var wbDrawing = false;
  var wbLast = null;
  var wbCW = 1200;
  var wbCH = 700;

  var host, elFab, elPanel, elHeaderTitle, elStatusDot, elStatusText, elNameInput,
    elBtnAudio, elBtnVideo, elNameRow, elButtonsRow, elOfflineMsg, elCallView,
    elStatusCall, elTimer, elVideoRemote, elVideoLocal, elCtrls, elMuteBtn, elCamBtn,
    elShareBtn, elWbBtn, elEndBtn, elCancelBtn, elExpandBtn, elCallIcon, elWbWrap,
    elWbTool, elIceStatus, elSoundBtn;

  /* ---------------- helpers ---------------- */
  function formatTime(s) {
    var m = Math.floor(s / 60);
    var ss = s % 60;
    return (m < 10 ? "0" + m : m) + ":" + (ss < 10 ? "0" + ss : ss);
  }

  function setState(s) {
    state = s;
    render();
  }

  function render() {
    elFab.style.display = state === "inCall" ? "none" : "flex";
    var panelOpen = state === "panel" || state === "connecting" || state === "calling" || state === "inCall";
    elPanel.style.display = panelOpen ? "flex" : "none";
    elPanel.classList.toggle("open", panelOpen);

    var choosing = state === "panel";
    elNameRow.style.display = choosing ? "flex" : "none";
    elButtonsRow.style.display = choosing ? "flex" : "none";
    elOfflineMsg.style.display = choosing && !ownerOnline ? "block" : "none";
    if (choosing) {
      var showAudio = callTypes.indexOf("audio") !== -1;
      var showVideo = callTypes.indexOf("video") !== -1;
      elBtnAudio.style.display = showAudio ? "flex" : "none";
      elBtnVideo.style.display = showVideo ? "flex" : "none";
    }

    elCallView.style.display = state === "connecting" || state === "calling" || state === "inCall" ? "flex" : "none";

    if (state === "connecting") {
      elStatusCall.textContent = "Connecting...";
      elCallIcon.innerHTML = ICONS.spinner;
      elTimer.textContent = "";
      elVideoRemote.style.display = "none";
      elVideoLocal.style.display = "none";
      elCtrls.style.display = "none";
      elCancelBtn.style.display = "none";
    } else if (state === "calling") {
      elStatusCall.textContent = "Ringing...";
      elCallIcon.innerHTML = mode === "video" ? ICONS.video : ICONS.phone;
      elTimer.textContent = "";
      elVideoRemote.style.display = "none";
      elVideoLocal.style.display = "none";
      elCtrls.style.display = "none";
      elCancelBtn.style.display = "block";
    } else if (state === "inCall") {
      elStatusCall.textContent = mode === "video" ? "Video call" : "Voice call";
      elCallIcon.innerHTML = mode === "video" ? ICONS.video : ICONS.phone;
      elTimer.textContent = formatTime(timerSec);
      var videoShown = mode === "video" || remoteVideoMode;
      elVideoRemote.style.display = videoShown ? "block" : "none";
      elVideoLocal.style.display = videoShown ? "block" : "none";
      elCtrls.style.display = "flex";
      elCancelBtn.style.display = "none";
      if (elIceStatus) {
        elIceStatus.textContent = iceDiag;
        elIceStatus.style.display = iceDiag ? "block" : "none";
      }
      if (elSoundBtn) elSoundBtn.style.display = soundBlocked ? "flex" : "none";
      elMuteBtn.innerHTML = muted ? ICONS.unmute : ICONS.mute;
      if (elCamBtn) elCamBtn.innerHTML = camOff ? ICONS.camOff : ICONS.camOn;
      elShareBtn.classList.toggle("active", sharing);
      elShareBtn.title = sharing ? "Stop sharing" : "Share screen";
      if (elWbBtn) elWbBtn.title = "Whiteboard";
    }
  }

  function updatePresence(online) {
    ownerOnline = online;
    lastStatus = online ? "online" : "offline";
    elFab.classList.toggle("offline", !online);
    elStatusDot.classList.toggle("off", !online);
    elStatusText.textContent = online
      ? "We're online — call us"
      : "We're offline right now";
    if (state === "panel") render();
  }

  /* ---------------- tones ---------------- */
  function startRingback() {
    try {
      toneCtx = new (window.AudioContext || window.webkitAudioContext)();
      var osc = toneCtx.createOscillator();
      var gain = toneCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = 425;
      gain.gain.value = 0.05;
      osc.connect(gain);
      gain.connect(toneCtx.destination);
      osc.start();
      ringbackTimer = setInterval(function () {
        gain.gain.value = gain.gain.value === 0.05 ? 0 : 0.05;
      }, 400);
      toneCtx._osc = osc;
    } catch (e) {}
  }

  function stopRingback() {
    if (ringbackTimer) clearInterval(ringbackTimer);
    ringbackTimer = null;
    if (toneCtx) {
      try { toneCtx._osc && toneCtx._osc.stop(); } catch (e) {}
      toneCtx.close && toneCtx.close();
    }
    toneCtx = null;
  }

  /* ---------------- remote audio playback ----------------
     Browsers block audio autoplay unless there was a recent user gesture.
     On the visitor's site the click happened minutes earlier, so the first
     play() can be rejected and the remote audio would be silent. We retry on
     the next user interaction to guarantee the call is audible. */
  var resumeAudioHandler = null;
  function playRemoteAudio() {
    if (!audioEl || !remoteStream) return Promise.resolve(true);
    var p = audioEl.play();
    if (!p || !p.then) return Promise.resolve(true);
    return p.then(
      function () { return true; },
      function () { return false; }
    );
  }
  function pollIceDiag() {
    if (!pc || state !== "inCall") return;
    pc.getStats().then(function (stats) {
      var pair = null;
      stats.forEach(function (r) {
        if (r.type === "candidate-pair" && r.state === "succeeded") pair = r;
      });
      if (!pair) {
        iceDiag = pc.iceConnectionState || "";
        if (state === "inCall") render();
        return;
      }
      var local = null, remote = null;
      stats.forEach(function (r) {
        if (r.type === "local-candidate" && r.id === pair.localCandidateId) local = r;
        if (r.type === "remote-candidate" && r.id === pair.remoteCandidateId) remote = r;
      });
      var lc = local && local.candidateType ? local.candidateType : "";
      var rc = remote && remote.candidateType ? remote.candidateType : "";
      iceDiag = lc === "relay" || rc === "relay"
        ? "via relay (TURN)"
        : (lc === "host" || rc === "host" ? "direct (P2P)" : (lc || rc || "connecting"));
      if (state === "inCall") render();
    }).catch(function () {});
  }
  function armAudioResume() {
    if (resumeAudioHandler) return;
    resumeAudioHandler = function () {
      playRemoteAudio();
      document.removeEventListener("pointerdown", resumeAudioHandler);
      document.removeEventListener("keydown", resumeAudioHandler);
      resumeAudioHandler = null;
    };
    document.addEventListener("pointerdown", resumeAudioHandler);
    document.addEventListener("keydown", resumeAudioHandler);
  }

  /* ---------------- webrtc ---------------- */
  function createPC() {
    var pc = new RTCPeerConnection({ iceServers: iceServers });
    window.__tpPc = pc;
    pc.onicecandidate = function (ev) {
      if (!ev.candidate) return;
      if (peerId) {
        socket.emit("call:ice", { to: peerId, candidate: ev.candidate });
      } else {
        pendingLocalCandidates.push(ev.candidate);
      }
    };
    pc.oniceconnectionstatechange = function () {
      if (pc.iceConnectionState === "failed") {
        cleanup();
        showToast("Call failed (network blocked)");
        return;
      }
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        pollIceDiag();
      }
    };
    pc.ontrack = function (ev) {
      remoteStream = ev.streams[0];
      var kind = ev.track && ev.track.kind;
      if (kind === "video") {
        remoteVideoMode = true;
        elVideoRemote.srcObject = remoteStream;
        elVideoRemote.play().catch(function () {});
      } else {
        if (!audioEl) {
          audioEl = document.createElement("audio");
          audioEl.autoplay = true;
          document.body.appendChild(audioEl);
        }
        audioEl.srcObject = remoteStream;
        playRemoteAudio().then(function (ok) {
          soundBlocked = !ok;
          if (state === "inCall") render();
        });
        armAudioResume();
      }
      if (state === "inCall") render();
    };
    pc.onnegotiationneeded = function () {
      if (!canRenegotiate || makingOffer || !socket || !peerId) return;
      makingOffer = true;
      pc.createOffer()
        .then(function (offer) { return pc.setLocalDescription(offer); })
        .then(function () {
          socket.emit("call:renegotiate", { to: peerId, offer: pc.localDescription });
        })
        .catch(function () {})
        .then(function () { makingOffer = false; });
    };
    pc.ondatachannel = function (ev) {
      setupDC(ev.channel);
    };
    return pc;
  }

  function setupDC(ch) {
    dc = ch;
    ch.onopen = function () {
      if (wbStrokes.length) sendWB({ t: "sync", strokes: wbStrokes });
    };
    ch.onmessage = function (e) {
      try { applyWB(JSON.parse(e.data)); } catch (err) {}
    };
    ch.onclose = function () {
      if (dc === ch) dc = null;
    };
  }

  function sendWB(msg) {
    if (dc && dc.readyState === "open") {
      try { dc.send(JSON.stringify(msg)); } catch (e) {}
    }
  }

  function cleanup() {
    stopRingback();
    if (resumeAudioHandler) {
      document.removeEventListener("pointerdown", resumeAudioHandler);
      document.removeEventListener("keydown", resumeAudioHandler);
      resumeAudioHandler = null;
    }
    if (iceDiagTimer) clearInterval(iceDiagTimer);
    iceDiagTimer = null;
    iceDiag = "";
    soundBlocked = false;
    if (callTimeoutTimer) clearTimeout(callTimeoutTimer);
    callTimeoutTimer = null;
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
    timerSec = 0;
    pendingLocalCandidates = [];
    pendingRemoteCandidates = [];
    remoteSet = false;
    canRenegotiate = false;
    makingOffer = false;
    ignoreOffer = false;
    sharing = false;
    remoteVideoMode = false;
    fullscreen = false;
    elCallView.classList.remove("full");
    if (dc) { try { dc.close(); } catch (e) {} }
    dc = null;
    screenTrack = null;
    cameraVideoTrack = null;
    if (audioEl) {
      audioEl.srcObject = null;
      audioEl.pause();
      audioEl.remove();
      audioEl = null;
    }
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onnegotiationneeded = null;
      pc.ondatachannel = null;
      pc.close();
      pc = null;
    }
    if (localStream) {
      localStream.getTracks().forEach(function (t) { t.stop(); });
      localStream = null;
    }
    remoteStream = null;
    peerId = null;
    muted = false;
    camOff = false;
    elVideoRemote.srcObject = null;
    elVideoLocal.srcObject = null;
    if (wbOpen) closeWB(false);
    setState("panel");
  }

  function endCall() {
    if (socket && peerId) socket.emit("call:end", { to: peerId });
    cleanup();
  }

  function flushLocalCandidates() {
    if (!socket || !peerId) return;
    pendingLocalCandidates.forEach(function (c) {
      socket.emit("call:ice", { to: peerId, candidate: c });
    });
    pendingLocalCandidates = [];
  }

  function flushRemoteCandidates() {
    if (!pc) return;
    pendingRemoteCandidates.forEach(function (c) {
      pc.addIceCandidate(new RTCIceCandidate(c)).catch(function () {});
    });
    pendingRemoteCandidates = [];
  }

  /* ---------------- socket ---------------- */
  function ensureSocket(cb) {
    if (socket) return cb();
    if (!window.io) {
      var s = document.createElement("script");
      s.src = SERVER_URL + "/socket.io/socket.io.js";
      s.onload = function () { connectSocket(cb); };
      s.onerror = function () { showToast("Could not connect to call server"); };
      document.head.appendChild(s);
      return;
    }
    connectSocket(cb);
  }

  function connectSocket(cb) {
    var s = (socket = io(SERVER_URL));
    s.on("connect", function () {
      socket.emit("visitor:join", { widgetId: WIDGET_ID });
    });
    s.on("owner:status", function (d) {
      ownerOnline = d.online;
      if (lastStatus !== (d.online ? "online" : "offline")) updatePresence(d.online);
      if (statusHandler) statusHandler(d);
    });
    s.on("call:answer", function (d) {
      stopRingback();
      if (callTimeoutTimer) clearTimeout(callTimeoutTimer);
      callTimeoutTimer = null;
      peerId = d.ownerId;
      canRenegotiate = true;
      if (pc) {
        pc.setRemoteDescription(new RTCSessionDescription(d.answer))
          .then(function () {
            remoteSet = true;
            flushRemoteCandidates();
          })
          .catch(function () {});
      }
      flushLocalCandidates();
      timerSec = 0;
      timerInterval = setInterval(function () {
        timerSec++;
        if (state === "inCall") elTimer.textContent = formatTime(timerSec);
      }, 1000);
      iceDiagTimer = setInterval(pollIceDiag, 2000);
      socket.emit("call:started", { to: d.ownerId });
      setState("inCall");
    });
    s.on("call:ice", function (d) {
      if (!pc || d.from !== peerId) return;
      if (remoteSet) {
        pc.addIceCandidate(new RTCIceCandidate(d.candidate)).catch(function () {});
      } else {
        pendingRemoteCandidates.push(d.candidate);
      }
    });
    s.on("call:renegotiate", function (d) {
      if (!pc || d.from !== peerId || !d.offer) return;
      var collision = d.offer.type === "offer" && (makingOffer || pc.signalingState !== "stable");
      ignoreOffer = !isPolite && collision;
      if (ignoreOffer) return;
      pc.setRemoteDescription(new RTCSessionDescription(d.offer))
        .then(function () { return pc.createAnswer(); })
        .then(function (answer) { return pc.setLocalDescription(answer); })
        .then(function () {
          socket.emit("call:renegotiate:answer", { to: peerId, answer: pc.localDescription });
        })
        .catch(function () {});
    });
    s.on("call:renegotiate:answer", function (d) {
      if (!pc || d.from !== peerId) return;
      pc.setRemoteDescription(new RTCSessionDescription(d.answer)).catch(function () {});
    });
    s.on("call:screen", function (d) {
      remoteVideoMode = d.action === "start";
      if (state === "inCall") render();
    });
    s.on("call:end", function () {
      cleanup();
      showToast("Call ended");
    });
    s.on("call:reject", function () {
      cleanup();
      showToast("Call declined");
    });
    s.on("disconnect", function () {
      if (state === "inCall" || state === "calling" || state === "connecting") {
        cleanup();
        showToast("Disconnected");
      }
    });
    cb();
  }

  function startCall(selectedMode) {
    mode = selectedMode;
    var name = (elNameInput && elNameInput.value.trim()) || "Guest";
    ensureSocket(function () {
      setState("connecting");
      socket.emit("visitor:join", { widgetId: WIDGET_ID });
      var settled = false;
      var timeout = setTimeout(function () { settle(ownerOnline); }, 4000);
      statusHandler = function (d) { settle(d.online); };
      function settle(online) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        statusHandler = null;
        if (!online) {
          cleanup();
          showToast("Owner is offline right now");
          return;
        }
        beginMedia(name);
      }
    });
  }

  function beginMedia(name) {
    if (!window.isSecureContext) {
      cleanup();
      showToast("Mic blocked: this page must be served over HTTPS");
      return;
    }
    var media = mode === "video"
      ? navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true })
      : navigator.mediaDevices.getUserMedia({ audio: true });
    var ice = fetch(SERVER_URL + "/api/rtc")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && Array.isArray(d.iceServers) && d.iceServers.length) iceServers = d.iceServers;
      })
      .catch(function () {});
    Promise.all([media, ice])
      .then(function (results) {
        localStream = results[0];
        if (mode === "video") {
          elVideoLocal.srcObject = localStream;
          elVideoLocal.play().catch(function () {});
        }
        pc = createPC();
        localStream.getTracks().forEach(function (t) { pc.addTrack(t, localStream); });
        try { setupDC(pc.createDataChannel("wb")); } catch (e) {}
        return pc.createOffer();
      })
      .then(function (offer) { return pc.setLocalDescription(offer); })
      .then(function () {
        socket.emit("call:offer", { to: WIDGET_ID, from: name, offer: pc.localDescription, mode: mode });
        setState("calling");
        startRingback();
        callTimeoutTimer = setTimeout(function () {
          cleanup();
          showToast("No answer. Try again later.");
        }, 60000);
      })
      .catch(function (err) {
        cleanup();
        showToast("Permission needed: " + err.message);
      });
  }

  /* ---------------- screen share ---------------- */
  function toggleShare() {
    if (sharing) return stopShare();
    navigator.mediaDevices.getDisplayMedia({ video: true })
      .then(function (stream) {
        var st = stream.getVideoTracks()[0];
        screenTrack = st;
        var sender = pc.getSenders().find(function (s) { return s.track && s.track.kind === "video"; });
        if (sender) {
          cameraVideoTrack = sender.track;
          return sender.replaceTrack(st).then(function () { return st; });
        }
        cameraVideoTrack = null;
        pc.addTrack(st, stream);
        return Promise.resolve(st);
      })
      .then(function (st) {
        sharing = true;
        render();
        if (socket && peerId) socket.emit("call:screen", { to: peerId, action: "start" });
        st.onended = stopShare;
      })
      .catch(function () {});
  }

  function stopShare() {
    var st = screenTrack;
    var sender = pc && st && pc.getSenders().find(function (s) { return s.track === st; });
    var p;
    if (sender && cameraVideoTrack) {
      p = sender.replaceTrack(cameraVideoTrack);
    } else if (sender && pc) {
      p = Promise.resolve(pc.removeTrack(sender));
    } else {
      p = Promise.resolve();
    }
    p.then(function () {
      screenTrack = null;
      cameraVideoTrack = null;
      sharing = false;
      render();
      if (socket && peerId) socket.emit("call:screen", { to: peerId, action: "stop" });
    });
  }

  /* ---------------- whiteboard ---------------- */
  function wbPos(e) {
    var r = wbCanvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (wbCW / r.width),
      y: (e.clientY - r.top) * (wbCH / r.height),
    };
  }

  function drawWBAll() {
    var ctx = wbCtx;
    ctx.clearRect(0, 0, wbCW, wbCH);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, wbCW, wbCH);
    wbStrokes.forEach(function (m) {
      if (m.t === "stroke") drawWBStroke(m, ctx);
    });
  }

  function drawWBStroke(m, ctx) {
    ctx.strokeStyle = m.c;
    ctx.lineWidth = m.w;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    m.p.forEach(function (pt, i) {
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
  }

  function applyWB(m) {
    if (!m) return;
    if (m.t === "stroke") {
      wbStrokes.push(m);
      if (wbOpen) drawWBAll();
    } else if (m.t === "clear") {
      wbStrokes = [];
      if (wbOpen) drawWBAll();
    } else if (m.t === "sync") {
      wbStrokes = m.strokes || [];
      if (wbOpen) drawWBAll();
    } else if (m.t === "sync-req") {
      sendWB({ t: "sync", strokes: wbStrokes });
    }
  }

  function openWB() {
    wbOpen = true;
    elWbWrap.style.display = "flex";
    wbCanvas.width = wbCW;
    wbCanvas.height = wbCH;
    wbCtx = wbCanvas.getContext("2d");
    drawWBAll();
    sendWB({ t: "sync-req" });
  }

  function closeWB(redraw) {
    wbOpen = false;
    elWbWrap.style.display = "none";
  }

  function buildWBTool() {
    elWbTool = document.createElement("div");
    elWbTool.className = "wbtool";
    var colors = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#ca8a04", "#9333ea", "#ffffff"];
    colors.forEach(function (c) {
      var sw = document.createElement("button");
      sw.className = "wbs" + (c === wbColor ? " sel" : "");
      sw.style.background = c;
      sw.addEventListener("click", function () {
        wbColor = c;
        wbWidth = c === "#ffffff" ? 22 : 4;
        elWbTool.querySelectorAll(".wbs").forEach(function (b) { b.classList.remove("sel"); });
        sw.classList.add("sel");
      });
      elWbTool.appendChild(sw);
    });
    var clr = document.createElement("button");
    clr.className = "wbclear";
    clr.textContent = "Clear";
    clr.addEventListener("click", function () {
      wbStrokes = [];
      drawWBAll();
      sendWB({ t: "clear" });
    });
    elWbTool.appendChild(clr);
    var close = document.createElement("button");
    close.className = "wbclose";
    close.textContent = "Close";
    close.addEventListener("click", function () { closeWB(); });
    elWbTool.appendChild(close);
  }

  function showToast(msg) {
    var t = document.createElement("div");
    t.textContent = msg;
    t.style.cssText = "position:fixed;bottom:100px;right:20px;background:#111827;color:#fff;padding:10px 16px;border-radius:8px;font:14px sans-serif;z-index:2147483001;box-shadow:0 6px 20px rgba(0,0,0,.3);";
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3000);
  }

  /* ---------------- icons ---------------- */
  var ICONS = {
    phone: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 5a2 2 0 012-2h2.5a1 1 0 01.9.55l1.1 2.2a1 1 0 01-.1 1.1L7.6 9a13 13 0 006.4 6.4l1.15-.8a1 1 0 011.1-.1l2.2 1.1a1 1 0 01.55.9V19a2 2 0 01-2 2h-1C9.7 21 3 14.3 3 6V5z"/></svg>',
    video: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.55-2.28A1 1 0 0121 8.62v6.76a1 1 0 01-1.45.9L15 14V10zM5 6h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z"/></svg>',
    mute: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 11a7 7 0 01-14 0M12 18v3M8 21h8M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3z"/></svg>',
    unmute: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M9.6 4.7A3 3 0 0115 7v2M15 11a1 1 0 01-1 1H9M15 13.2V14a3 3 0 01-5 2.2M12 18v3M8 21h8"/></svg>',
    camOn: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.55-2.28A1 1 0 0121 8.62v6.76a1 1 0 01-1.45.9L15 14V10zM5 6h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z"/></svg>',
    camOff: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M15 10.5V10a2 2 0 00-2-2h-2M8.4 6H5a2 2 0 00-2 2v8a2 2 0 002 2h8a2 2 0 002-2v-.6M21 8.62v6.76a1 1 0 01-1.45.9L15 14V10l4.55-2.28A1 1 0 0121 8.62z"/></svg>',
    share: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 5a2 2 0 012-2h12a2 2 0 012 2v9a2 2 0 01-2 2h-3l-3 4-3-4H6a2 2 0 01-2-2V5z"/></svg>',
    board: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4h16v12H4zM8 20h8M12 16v4"/></svg>',
    expand: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
    shrink: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 4v5H4M15 4v5h5M20 15h-5v5M9 20v-5H4"/></svg>',
    end: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12.5c2.6-1.7 5.4-2.5 7-2.5s4.4.8 7 2.5M3 17.5c-1 0-1.5-1-.5-1.7C4.5 14 7.6 12 12 12s7.5 2 9.5 3.8c1 .7.5 1.7-.5 1.7h-2a1 1 0 01-.7-.3l-1.6-1.5a1 1 0 00-.7-.3h-4a1 1 0 00-.7.3l-1.6 1.5a1 1 0 01-.7.3H3z"/></svg>',
    spinner: '<div class="spin"></div>',
  };

  /* ---------------- build UI ---------------- */
  var host = document.createElement("div");
  host.style.cssText = "all:initial;";
  var shadow = host.attachShadow({ mode: "open" });
  var style = document.createElement("style");
  style.textContent = [
    "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap');",
    "*{box-sizing:border-box;font-family:'Inter',sans-serif;}",
    ":host{all:initial;}",
    ":host *{box-sizing:border-box;}",

    /* FAB */
    ".fab{position:fixed;bottom:20px;right:20px;z-index:2147483000;width:62px;height:62px;border-radius:50%;background:linear-gradient(135deg,#16a34a,#22c55e);color:#fff;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(22,163,74,.45);transition:transform .15s;}",
    ".fab:hover{transform:scale(1.06);}",
    ".fab.offline{background:#9ca3af;box-shadow:0 8px 24px rgba(0,0,0,.2);}",
    ".fab svg{width:26px;height:26px;}",
    ".fab .pulse{position:absolute;inset:0;border-radius:50%;background:rgba(34,197,94,.4);animation:pulse 2s infinite;}",
    ".fab.offline .pulse{display:none;}",
    "@keyframes pulse{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.6);opacity:0}}",

    /* panel */
    ".panel{position:fixed;bottom:94px;right:20px;z-index:2147483000;width:340px;max-width:calc(100vw - 40px);max-height:calc(100vh - 120px);display:none;flex-direction:column;background:#fff;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.25);overflow:hidden;transform-origin:bottom right;animation:pop .18s ease;}",
    "@keyframes pop{from{transform:scale(.9);opacity:0}to{transform:scale(1);opacity:1}}",
    ".head{background:linear-gradient(135deg,#15803d,#22c55e);color:#fff;padding:16px;display:flex;align-items:center;gap:10px;}",
    ".head .avatar{width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;}",
    ".head .avatar svg{width:20px;height:20px;}",
    ".head .tt{font-weight:700;font-size:15px;}",
    ".head .st{font-size:12px;opacity:.95;display:flex;align-items:center;gap:6px;}",
    ".dot{width:8px;height:8px;border-radius:50%;background:#86efac;flex:none;}",
    ".dot.off{background:#fecaca;}",
    ".body{flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px;}",
    ".body label{font-size:12px;color:#6b7280;font-weight:600;text-transform:uppercase;letter-spacing:.04em;}",
    ".body input{border:1px solid #e5e7eb;border-radius:10px;padding:12px;font-size:14px;outline:none;width:100%;}",
    ".body input:focus{border-color:#16a34a;box-shadow:0 0 0 3px rgba(22,163,74,.12);}",
    ".callbtn{display:flex;align-items:center;justify-content:center;gap:10px;padding:14px;border-radius:12px;border:none;font-size:15px;font-weight:600;cursor:pointer;transition:filter .1s;}",
    ".callbtn:hover{filter:brightness(1.05);}",
    ".callbtn:disabled{opacity:.5;cursor:not-allowed;}",
    ".callbtn svg{width:20px;height:20px;}",
    ".callbtn.audio{background:#f0fdf4;color:#15803d;border:1.5px solid #16a34a;}",
    ".callbtn.video{background:linear-gradient(135deg,#16a34a,#22c55e);color:#fff;}",
    ".offmsg{background:#fef3c7;color:#92400e;font-size:13px;padding:10px 12px;border-radius:10px;}",
    ".mini{font-size:12px;color:#9ca3af;text-align:center;}",

    /* call view */
    ".callview{flex:1;display:none;position:relative;flex-direction:column;background:#0f172a;min-height:300px;}",
    ".callview.full{position:fixed;inset:0;z-index:2147483100;border-radius:0;min-height:100vh;animation:none;}",
    ".callmeta{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;color:#fff;gap:10px;}",
    ".callmeta .meta-center{display:flex;align-items:center;gap:10px;justify-content:center;flex:1;}",
    ".callmeta .ic{width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;flex:none;}",
    ".callmeta .ic svg{width:22px;height:22px;}",
    ".callmeta .txt{font-weight:700;font-size:15px;}",
    ".callmeta .tm{font-size:13px;color:#94a3b8;font-variant-numeric:tabular-nums;}",
    ".callmeta .meta-btn{width:34px;height:34px;border-radius:50%;border:none;background:rgba(255,255,255,.1);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none;}",
    ".icestatus{position:absolute;left:14px;top:56px;z-index:3;background:rgba(15,23,42,.75);color:#a5f3fc;font-size:11px;padding:3px 8px;border-radius:999px;font-weight:600;letter-spacing:.02em;pointer-events:none;}",
    ".soundbtn{position:absolute;left:50%;bottom:90px;transform:translateX(-50%);z-index:5;background:#16a34a;color:#fff;border:none;padding:10px 18px;border-radius:999px;font-weight:700;font-size:13px;cursor:pointer;font-family:inherit;box-shadow:0 6px 20px rgba(0,0,0,.35);}",
    ".soundbtn:hover{background:#15803d;}",
    ".callmeta .meta-btn svg{width:16px;height:16px;}",
    ".vwrap{position:relative;flex:1;background:#000;display:flex;min-height:0;}",
    ".vwrap video{width:100%;height:100%;object-fit:cover;}",
    ".vwrap .local{position:absolute;right:10px;bottom:10px;width:112px;height:82px;border-radius:10px;border:2px solid rgba(255,255,255,.6);object-fit:cover;background:#1e293b;z-index:2;}",
    ".callview.full .vwrap video{object-fit:contain;}",
    ".callview.full .vwrap .local{width:240px;height:180px;right:24px;bottom:90px;border-width:3px;}",
    ".ctrls{display:flex;justify-content:center;gap:14px;padding:14px;}",
    ".callview.full .ctrls{padding:20px;gap:18px;}",
    ".ctrl{width:46px;height:46px;border-radius:50%;border:none;background:rgba(255,255,255,.12);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .15s;}",
    ".ctrl svg{width:20px;height:20px;}",
    ".ctrl.active{background:#16a34a;}",
    ".ctrl.end{background:#dc2626;}",
    ".ctrl.cancel{padding:0 18px;border-radius:999px;background:#334155;}",
    ".spin{width:22px;height:22px;border:3px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:rot .8s linear infinite;display:inline-block;}",
    "@keyframes rot{to{transform:rotate(360deg)}}",

    /* whiteboard */
    ".wbwrap{position:fixed;inset:0;z-index:2147483200;background:#fff;display:none;flex-direction:column;font-size:14px;}",
    ".wbtool{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#0f172a;flex-wrap:wrap;}",
    ".wbtool .wbs{width:30px;height:30px;border-radius:50%;border:2px solid rgba(255,255,255,.4);cursor:pointer;}",
    ".wbtool .wbs.sel{border-color:#fff;box-shadow:0 0 0 3px rgba(34,197,94,.6);}",
    ".wbtool button:not(.wbs){border:none;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer;font-size:13px;font-family:inherit;}",
    ".wbtool .wbclear{background:#fee2e2;color:#b91c1c;}",
    ".wbtool .wbclose{background:#1e293b;color:#fff;margin-left:auto;}",
    ".wbcanvaswrap{flex:1;overflow:hidden;display:flex;align-items:stretch;}",
    ".wbcanvas{cursor:crosshair;width:100%;height:100%;touch-action:none;}",

    "@media (max-width:420px){.panel{right:10px;bottom:86px;width:calc(100vw - 20px);}}",
  ].join("\n");
  shadow.appendChild(style);

  /* FAB */
  elFab = document.createElement("button");
  elFab.className = "fab";
  elFab.title = "Call us";
  elFab.innerHTML = ICONS.phone + '<span class="pulse"></span>';
  elFab.addEventListener("click", function () {
    if (state === "inCall" || state === "calling" || state === "connecting") return;
    if (state === "panel") { setState("idle"); return; }
    setState("panel");
  });
  shadow.appendChild(elFab);

  /* panel */
  elPanel = document.createElement("div");
  elPanel.className = "panel";

  var head = document.createElement("div");
  head.className = "head";
  var avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.innerHTML = ICONS.phone;
  var headTxt = document.createElement("div");
  elHeaderTitle = document.createElement("div");
  elHeaderTitle.className = "tt";
  elHeaderTitle.textContent = widgetName;
  elStatusText = document.createElement("div");
  elStatusText.className = "st";
  elStatusDot = document.createElement("span");
  elStatusDot.className = "dot";
  elStatusText.appendChild(elStatusDot);
  elStatusText.appendChild(document.createTextNode("We're online — call us"));
  headTxt.appendChild(elHeaderTitle);
  headTxt.appendChild(elStatusText);
  head.appendChild(avatar);
  head.appendChild(headTxt);
  elPanel.appendChild(head);

  var body = document.createElement("div");
  body.className = "body";

  var lbl = document.createElement("label");
  lbl.textContent = "Choose how to reach us";
  body.appendChild(lbl);

  elButtonsRow = document.createElement("div");
  elButtonsRow.style.cssText = "display:flex;flex-direction:column;gap:8px;";
  elBtnAudio = document.createElement("button");
  elBtnAudio.className = "callbtn audio";
  elBtnAudio.innerHTML = ICONS.phone + "Voice call";
  elBtnAudio.addEventListener("click", function () { startCall("audio"); });
  elBtnVideo = document.createElement("button");
  elBtnVideo.className = "callbtn video";
  elBtnVideo.innerHTML = ICONS.video + "Video call";
  elBtnVideo.addEventListener("click", function () { startCall("video"); });
  elButtonsRow.appendChild(elBtnAudio);
  elButtonsRow.appendChild(elBtnVideo);
  body.appendChild(elButtonsRow);

  elOfflineMsg = document.createElement("div");
  elOfflineMsg.className = "offmsg";
  elOfflineMsg.textContent = "We're offline right now. Please try again later.";
  body.appendChild(elOfflineMsg);

  elNameRow = document.createElement("div");
  elNameRow.style.cssText = "display:flex;flex-direction:column;gap:6px;margin-top:4px;";
  elNameInput = document.createElement("input");
  elNameInput.placeholder = "Your name (optional)";
  elNameRow.appendChild(elNameInput);
  body.appendChild(elNameRow);

  var mini = document.createElement("div");
  mini.className = "mini";
  mini.textContent = "Calls are end-to-end encrypted";
  body.appendChild(mini);

  elPanel.appendChild(body);

  /* call view */
  elCallView = document.createElement("div");
  elCallView.className = "callview";

  var meta = document.createElement("div");
  meta.className = "callmeta";
  var metaLeft = document.createElement("span");
  metaLeft.className = "meta-btn";
  metaLeft.style.visibility = "hidden";
  var metaCenter = document.createElement("div");
  metaCenter.className = "meta-center";
  elCallIcon = document.createElement("span");
  elCallIcon.className = "ic";
  elStatusCall = document.createElement("span");
  elStatusCall.className = "txt";
  elTimer = document.createElement("span");
  elTimer.className = "tm";
  metaCenter.appendChild(elCallIcon);
  metaCenter.appendChild(elStatusCall);
  metaCenter.appendChild(elTimer);
  elExpandBtn = document.createElement("button");
  elExpandBtn.className = "meta-btn";
  elExpandBtn.innerHTML = ICONS.expand;
  elExpandBtn.title = "Fullscreen";
  elExpandBtn.addEventListener("click", function () {
    fullscreen = !fullscreen;
    elCallView.classList.toggle("full", fullscreen);
    elExpandBtn.innerHTML = fullscreen ? ICONS.shrink : ICONS.expand;
  });
  meta.appendChild(metaLeft);
  meta.appendChild(metaCenter);
  meta.appendChild(elExpandBtn);
  elCallView.appendChild(meta);

  elIceStatus = document.createElement("div");
  elIceStatus.className = "icestatus";
  elIceStatus.style.display = "none";
  elCallView.appendChild(elIceStatus);

  var vwrap = document.createElement("div");
  vwrap.className = "vwrap";
  elVideoRemote = document.createElement("video");
  elVideoRemote.autoplay = true;
  elVideoRemote.playsInline = true;
  elVideoLocal = document.createElement("video");
  elVideoLocal.autoplay = true;
  elVideoLocal.muted = true;
  elVideoLocal.playsInline = true;
  elVideoLocal.className = "local";
  vwrap.appendChild(elVideoRemote);
  vwrap.appendChild(elVideoLocal);
  elCallView.appendChild(vwrap);

  elSoundBtn = document.createElement("button");
  elSoundBtn.className = "soundbtn";
  elSoundBtn.textContent = "Tap for sound";
  elSoundBtn.style.display = "none";
  elSoundBtn.addEventListener("click", function () {
    playRemoteAudio().then(function (ok) {
      soundBlocked = !ok;
      if (state === "inCall") render();
    });
  });
  elCallView.appendChild(elSoundBtn);

  elCtrls = document.createElement("div");
  elCtrls.className = "ctrls";
  elMuteBtn = document.createElement("button");
  elMuteBtn.className = "ctrl";
  elMuteBtn.title = "Mute";
  elMuteBtn.innerHTML = ICONS.mute;
  elMuteBtn.addEventListener("click", function () {
    muted = !muted;
    if (localStream) localStream.getAudioTracks().forEach(function (t) { t.enabled = !muted; });
    elMuteBtn.innerHTML = muted ? ICONS.unmute : ICONS.mute;
  });
  elCamBtn = document.createElement("button");
  elCamBtn.className = "ctrl";
  elCamBtn.title = "Camera";
  elCamBtn.innerHTML = ICONS.camOn;
  elCamBtn.addEventListener("click", function () {
    camOff = !camOff;
    if (localStream) localStream.getVideoTracks().forEach(function (t) { t.enabled = !camOff; });
    elVideoLocal.style.opacity = camOff ? "0.25" : "1";
    elCamBtn.innerHTML = camOff ? ICONS.camOff : ICONS.camOn;
  });
  elShareBtn = document.createElement("button");
  elShareBtn.className = "ctrl";
  elShareBtn.title = "Share screen";
  elShareBtn.innerHTML = ICONS.share;
  elShareBtn.addEventListener("click", toggleShare);
  elWbBtn = document.createElement("button");
  elWbBtn.className = "ctrl";
  elWbBtn.title = "Whiteboard";
  elWbBtn.innerHTML = ICONS.board;
  elWbBtn.addEventListener("click", openWB);
  elEndBtn = document.createElement("button");
  elEndBtn.className = "ctrl end";
  elEndBtn.title = "End call";
  elEndBtn.innerHTML = ICONS.end;
  elEndBtn.addEventListener("click", endCall);
  elCtrls.appendChild(elMuteBtn);
  elCtrls.appendChild(elCamBtn);
  elCtrls.appendChild(elShareBtn);
  elCtrls.appendChild(elWbBtn);
  elCtrls.appendChild(elEndBtn);
  elCallView.appendChild(elCtrls);

  elCancelBtn = document.createElement("button");
  elCancelBtn.className = "ctrl cancel";
  elCancelBtn.textContent = "Cancel";
  elCancelBtn.style.display = "none";
  elCancelBtn.addEventListener("click", function () {
    if (socket && peerId) socket.emit("call:cancel", { to: peerId });
    cleanup();
  });
  elCallView.appendChild(elCancelBtn);

  elPanel.appendChild(elCallView);
  shadow.appendChild(elPanel);

  /* whiteboard */
  elWbWrap = document.createElement("div");
  elWbWrap.className = "wbwrap";
  buildWBTool();
  var wbCanvasWrap = document.createElement("div");
  wbCanvasWrap.className = "wbcanvaswrap";
  wbCanvas = document.createElement("canvas");
  wbCanvas.className = "wbcanvas";
  wbCanvasWrap.appendChild(wbCanvas);
  elWbWrap.appendChild(elWbTool);
  elWbWrap.appendChild(wbCanvasWrap);
  shadow.appendChild(elWbWrap);

  wbCanvas.addEventListener("pointerdown", function (e) {
    wbDrawing = true;
    wbLast = wbPos(e);
    try { wbCanvas.setPointerCapture(e.pointerId); } catch (err) {}
  });
  wbCanvas.addEventListener("pointermove", function (e) {
    if (!wbDrawing) return;
    var p = wbPos(e);
    var m = { t: "stroke", c: wbColor, w: wbWidth, p: [wbLast, p] };
    wbStrokes.push(m);
    drawWBStroke(m, wbCtx);
    sendWB(m);
    wbLast = p;
  });
  wbCanvas.addEventListener("pointerup", function () { wbDrawing = false; });
  wbCanvas.addEventListener("pointerleave", function () { wbDrawing = false; });

  document.body.appendChild(host);

  /* ---------------- init ---------------- */
  if (!window.isSecureContext) {
    console.warn("Telephonic: getUserMedia (mic/camera) requires HTTPS. Serving this page over HTTPS is required for calls to carry audio/video.");
  }

  fetch(SERVER_URL + "/api/rtc")
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (d && Array.isArray(d.iceServers) && d.iceServers.length) {
        iceServers = d.iceServers;
      }
    })
    .catch(function () {});

  fetch(SERVER_URL + "/api/widgets/public/" + WIDGET_ID)
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (d.widget) {
        widgetName = d.widget.name || widgetName;
        callTypes = d.widget.callTypes || callTypes;
        elHeaderTitle.textContent = widgetName;
        render();
      }
    })
    .catch(function () {});

  ensureSocket(function () {
    socket.emit("visitor:join", { widgetId: WIDGET_ID });
  });
  render();
})();
