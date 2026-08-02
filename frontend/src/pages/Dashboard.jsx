import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api } from '../api.js';
import { createRingtone } from '../ringtone.js';

const iceConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};
let iceServersRef = iceConfig.iceServers;

const isPolite = true; // dashboard is the answerer -> polite in negotiation

const WB_W = 1200;
const WB_H = 700;

const I = {
  phone: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M3 5a2 2 0 012-2h2.5a1 1 0 01.9.55l1.1 2.2a1 1 0 01-.1 1.1L7.6 9a13 13 0 006.4 6.4l1.15-.8a1 1 0 011.1-.1l2.2 1.1a1 1 0 01.55.9V19a2 2 0 01-2 2h-1C9.7 21 3 14.3 3 6V5z"/></svg>',
  video: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.55-2.28A1 1 0 0121 8.62v6.76a1 1 0 01-1.45.9L15 14V10zM5 6h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z"/></svg>',
  grid: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="20" height="20"><path stroke-linecap="round" stroke-linejoin="round" d="M3 4a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H4a1 1 0 01-1-1V4zM13 4a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1h-6a1 1 0 01-1-1V4zM3 14a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H4a1 1 0 01-1-1v-6zM13 14a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1h-6a1 1 0 01-1-1v-6z"/></svg>',
  mute: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M19 11a7 7 0 01-14 0M12 18v3M8 21h8M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3z"/></svg>',
  unmute: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M9.6 4.7A3 3 0 0115 7v2M15 11a1 1 0 01-1 1H9M15 13.2V14a3 3 0 01-5 2.2M12 18v3M8 21h8"/></svg>',
  camOn: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.55-2.28A1 1 0 0121 8.62v6.76a1 1 0 01-1.45.9L15 14V10zM5 6h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z"/></svg>',
  camOff: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M15 10.5V10a2 2 0 00-2-2h-2M8.4 6H5a2 2 0 00-2 2v8a2 2 0 002 2h8a2 2 0 002-2v-.6M21 8.62v6.76a1 1 0 01-1.45.9L15 14V10l4.55-2.28A1 1 0 0121 8.62z"/></svg>',
  end: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="24" height="24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12.5c2.6-1.7 5.4-2.5 7-2.5s4.4.8 7 2.5M3 17.5c-1 0-1.5-1-.5-1.7C4.5 14 7.6 12 12 12s7.5 2 9.5 3.8c1 .7.5 1.7-.5 1.7h-2a1 1 0 01-.7-.3l-1.6-1.5a1 1 0 00-.7-.3h-4a1 1 0 00-.7.3l-1.6 1.5a1 1 0 01-.7.3H3z"/></svg>',
  share: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M4 5a2 2 0 012-2h12a2 2 0 012 2v9a2 2 0 01-2 2h-3l-3 4-3-4H6a2 2 0 01-2-2V5z"/></svg>',
  board: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4h16v12H4zM8 20h8M12 16v4"/></svg>',
  plus: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" width="18" height="18"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>',
};

function Icon({ name }) {
  return <span dangerouslySetInnerHTML={{ __html: I[name] }} />;
}

const WB_COLORS = ['#111827', '#dc2626', '#2563eb', '#16a34a', '#ca8a04', '#9333ea', '#ffffff'];

function Whiteboard({ dcRef, onClose }) {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const [color, setColor] = useState('#111827');
  const [width, setWidth] = useState(4);
  const drawingRef = useRef(false);
  const lastRef = useRef(null);
  const strokesRef = useRef([]);
  const pendingRef = useRef(false);

  function getPos(e) {
    const r = canvasRef.current.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * WB_W) / r.width,
      y: ((e.clientY - r.top) * WB_H) / r.height,
    };
  }

  function drawStroke(m, ctx) {
    ctx.strokeStyle = m.c;
    ctx.lineWidth = m.w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    m.p.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();
  }

  function drawAll() {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.clearRect(0, 0, WB_W, WB_H);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, WB_W, WB_H);
    strokesRef.current.forEach((m) => drawStroke(m, ctx));
  }

  function send(msg) {
    const dc = dcRef.current;
    if (dc && dc.readyState === 'open') {
      try { dc.send(JSON.stringify(msg)); } catch (e) {}
    }
  }

  useEffect(() => {
    const c = canvasRef.current;
    c.width = WB_W;
    c.height = WB_H;
    ctxRef.current = c.getContext('2d');
    drawAll();
    send({ t: 'sync-req' });
    pendingRef.current = true;
    const dc = dcRef.current;
    function onMsg(e) {
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.t === 'stroke') { strokesRef.current.push(m); if (pendingRef.current) drawAll(); }
      else if (m.t === 'clear') { strokesRef.current = []; if (pendingRef.current) drawAll(); }
      else if (m.t === 'sync') { strokesRef.current = m.strokes || []; if (pendingRef.current) drawAll(); }
      else if (m.t === 'sync-req') { send({ t: 'sync', strokes: strokesRef.current }); }
    }
    if (dc) dc.addEventListener('message', onMsg);
    return () => { if (dc) dc.removeEventListener('message', onMsg); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function down(e) {
    drawingRef.current = true;
    lastRef.current = getPos(e);
    try { canvasRef.current.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function move(e) {
    if (!drawingRef.current) return;
    const p = getPos(e);
    const m = { t: 'stroke', c: color, w: width, p: [lastRef.current, p] };
    strokesRef.current.push(m);
    drawStroke(m, ctxRef.current);
    send(m);
    lastRef.current = p;
  }

  function up() { drawingRef.current = false; }

  function clearAll() {
    strokesRef.current = [];
    drawAll();
    send({ t: 'clear' });
  }

  return (
    <div className="wb-overlay">
      <div className="wb-tool">
        {WB_COLORS.map((c) => (
          <button
            key={c}
            className={'wb-swatch' + (c === color ? ' sel' : '')}
            style={{ background: c }}
            onClick={() => { setColor(c); setWidth(c === '#ffffff' ? 22 : 4); }}
          />
        ))}
        <span className="wb-spacer" />
        <button className="wb-btn danger" onClick={clearAll}>Clear</button>
        <button className="wb-btn close" onClick={onClose}>Close</button>
      </div>
      <div className="wb-stage">
        <canvas
          ref={canvasRef}
          className="wb-canvas"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={up}
        />
      </div>
    </div>
  );
}

function WidgetModal({ initial, onSave, onClose }) {
  const [name, setName] = useState(initial?.name || '');
  const [audio, setAudio] = useState(initial ? initial.callTypes?.includes('audio') ?? true : true);
  const [video, setVideo] = useState(initial ? initial.callTypes?.includes('video') ?? true : true);
  const [err, setErr] = useState('');

  function submit(e) {
    e.preventDefault();
    if (!audio && !video) {
      setErr('Select at least one call type');
      return;
    }
    const types = [];
    if (audio) types.push('audio');
    if (video) types.push('video');
    onSave({ name: name.trim() || 'My Widget', callTypes: types });
  }

  return (
    <div className="modal-wrap" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>{initial ? 'Edit widget' : 'New widget'}</h2>
        <form onSubmit={submit}>
          <div className="field">
            <label>Widget name</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Support team" />
          </div>
          <div className="field">
            <label>Call types</label>
            <div className="toggle-row" onClick={() => setAudio(!audio)}>
              <div>
                <div className="label">Voice call</div>
                <div className="hint">Audio only — the visitor talks using their mic</div>
              </div>
              <div className={'switch' + (audio ? ' on' : '')} />
            </div>
            <div className="toggle-row" onClick={() => setVideo(!video)}>
              <div>
                <div className="label">Video call</div>
                <div className="hint">Audio + video — the visitor can use their camera too</div>
              </div>
              <div className={'switch' + (video ? ' on' : '')} />
            </div>
          </div>
          {err && <p style={{ color: '#dc2626', fontSize: 13, marginBottom: 12 }}>{err}</p>}
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary green">{initial ? 'Save' : 'Create widget'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Dashboard({ user: userProp }) {
  const navigate = useNavigate();
  const user = userProp || JSON.parse(localStorage.getItem('user') || '{}');

  const [widgets, setWidgets] = useState([]);
  const [modal, setModal] = useState(null); // { mode: 'create'|'edit', widget }
  const [copied, setCopied] = useState(null);
  const [connected, setConnected] = useState(false);
  const [micPrimed, setMicPrimed] = useState(false);
  const [incoming, setIncoming] = useState(null); // { callerName, callerId, mode }
  const [call, setCall] = useState({ state: 'idle', mode: 'audio', muted: false, camOff: false });
  const [loadErr, setLoadErr] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [remoteSharing, setRemoteSharing] = useState(false);
  const [wbOpen, setWbOpen] = useState(false);
  const [peerName, setPeerName] = useState('Visitor');
  const [iceDiag, setIceDiag] = useState('');

  const resumeAudioHandlerRef = useRef(null);
  const iceDiagTimerRef = useRef(null);

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const peerIdRef = useRef(null);
  const offerRef = useRef(null);
  const modeRef = useRef('audio');
  const ringRef = useRef(createRingtone());
  const audioRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localVideoRef = useRef(null);
  const widgetIdsRef = useRef([]);
  const pendingRemoteCandidatesRef = useRef([]);
  const remoteSetRef = useRef(false);
  const screenTrackRef = useRef(null);
  const cameraTrackRef = useRef(null);
  const dcRef = useRef(null);
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const canRenegotiateRef = useRef(false);

  const embed = (id) => `<script src="${api.origin}/widget.js" data-widget-id="${id}"><\/script>`;

  const formatTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  function joinWidgets(ids) {
    const s = socketRef.current;
    if (!s) return;
    ids.forEach((id) => s.emit('owner:join', { widgetId: id }));
  }

  function armAudioResume() {
    if (resumeAudioHandlerRef.current) return;
    const h = () => {
      const a = audioRef.current;
      if (a) a.play().catch(() => {});
      window.removeEventListener('pointerdown', h);
      window.removeEventListener('keydown', h);
      resumeAudioHandlerRef.current = null;
    };
    resumeAudioHandlerRef.current = h;
    window.addEventListener('pointerdown', h);
    window.addEventListener('keydown', h);
  }

  function pollIceDiag() {
    const pc = pcRef.current;
    if (!pc) return;
    pc.getStats()
      .then((stats) => {
        let pair = null;
        stats.forEach((r) => {
          if (r.type === 'candidate-pair' && r.state === 'succeeded') pair = r;
        });
        if (!pair) {
          setIceDiag(pc.iceConnectionState || '');
          return;
        }
        let local = null;
        let remote = null;
        stats.forEach((r) => {
          if (r.type === 'local-candidate' && r.id === pair.localCandidateId) local = r;
          if (r.type === 'remote-candidate' && r.id === pair.remoteCandidateId) remote = r;
        });
        const lc = local?.candidateType || '';
        const rc = remote?.candidateType || '';
        setIceDiag(lc === 'relay' || rc === 'relay' ? 'via relay (TURN)' : lc === 'host' || rc === 'host' ? 'direct (P2P)' : lc || rc || 'connecting');
      })
      .catch(() => {});
  }

  function cleanupCall() {
    if (resumeAudioHandlerRef.current) {
      window.removeEventListener('pointerdown', resumeAudioHandlerRef.current);
      window.removeEventListener('keydown', resumeAudioHandlerRef.current);
      resumeAudioHandlerRef.current = null;
    }
    if (iceDiagTimerRef.current) clearInterval(iceDiagTimerRef.current);
    iceDiagTimerRef.current = null;
    setIceDiag('');
    if (audioRef.current) {
      audioRef.current.srcObject = null;
      audioRef.current.pause();
      audioRef.current.remove();
      audioRef.current = null;
    }
    if (dcRef.current) {
      try { dcRef.current.close(); } catch (e) {}
      dcRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onnegotiationneeded = null;
      pcRef.current.ondatachannel = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    peerIdRef.current = null;
    offerRef.current = null;
    pendingRemoteCandidatesRef.current = [];
    remoteSetRef.current = false;
    screenTrackRef.current = null;
    cameraTrackRef.current = null;
    canRenegotiateRef.current = false;
    makingOfferRef.current = false;
    ignoreOfferRef.current = false;
    setElapsed(0);
    setSharing(false);
    setRemoteSharing(false);
    setWbOpen(false);
    setCall({ state: 'idle', mode: 'audio', muted: false, camOff: false });
  }

  async function toggleShare() {
    if (sharing) return stopShare();
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const st = stream.getVideoTracks()[0];
      const pc = pcRef.current;
      screenTrackRef.current = st;
      const sender = pc?.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (sender) {
        cameraTrackRef.current = sender.track;
        await sender.replaceTrack(st);
      } else {
        cameraTrackRef.current = null;
        pc.addTrack(st, stream);
      }
      setSharing(true);
      socketRef.current?.emit('call:screen', { to: peerIdRef.current, action: 'start' });
      st.onended = () => stopShare();
    } catch (e) {}
  }

  async function stopShare() {
    const pc = pcRef.current;
    const st = screenTrackRef.current;
    if (pc && st) {
      const sender = pc.getSenders().find((s) => s.track === st);
      if (sender) {
        if (cameraTrackRef.current) {
          await sender.replaceTrack(cameraTrackRef.current);
        } else {
          pc.removeTrack(sender);
        }
      }
    }
    screenTrackRef.current = null;
    cameraTrackRef.current = null;
    setSharing(false);
    socketRef.current?.emit('call:screen', { to: peerIdRef.current, action: 'stop' });
  }

  function flushRemoteCandidates() {
    const pc = pcRef.current;
    if (!pc) return;
    pendingRemoteCandidatesRef.current.forEach((c) => pc.addIceCandidate(c).catch(() => {}));
    pendingRemoteCandidatesRef.current = [];
  }

  const handleOffer = useCallback(({ from, offer, callerId, mode }) => {
    peerIdRef.current = callerId;
    offerRef.current = offer;
    modeRef.current = mode === 'video' ? 'video' : 'audio';
    setPeerName(from || 'Visitor');
    setIncoming({ callerName: from || 'Visitor', callerId, mode: modeRef.current });
    ringRef.current.start();
  }, []);

  const handleIce = useCallback(({ candidate, from }) => {
    const pc = pcRef.current;
    if (!pc || from !== peerIdRef.current) return;
    if (remoteSetRef.current) {
      pc.addIceCandidate(candidate).catch(() => {});
    } else {
      pendingRemoteCandidatesRef.current.push(candidate);
    }
  }, []);

  const handleEnd = useCallback(() => {
    ringRef.current.stop();
    setIncoming(null);
    cleanupCall();
  }, []);

  const handleRemoteScreen = useCallback(({ action }) => {
    setRemoteSharing(action === 'start');
  }, []);

  function setupDC(ch) {
    dcRef.current = ch;
    ch.onopen = () => {};
    ch.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        if (m.t === 'sync-req' && dcRef.current && dcRef.current.readyState === 'open') {
          // Whiteboard handles its own sync when open; nothing to do here.
        }
      } catch (err) {}
    };
    ch.onclose = () => { if (dcRef.current === ch) dcRef.current = null; };
  }

  const negotiate = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !peerIdRef.current || !canRenegotiateRef.current || makingOfferRef.current) return;
    makingOfferRef.current = true;
    try {
      await pc.setLocalDescription(await pc.createOffer());
      socketRef.current?.emit('call:renegotiate', { to: peerIdRef.current, offer: pc.localDescription });
    } catch (e) {
    } finally {
      makingOfferRef.current = false;
    }
  }, []);

  const handleRenegotiate = useCallback(async ({ from, offer }) => {
    const pc = pcRef.current;
    if (!pc || from !== peerIdRef.current || !offer) return;
    const collision = offer.type === 'offer' && (makingOfferRef.current || pc.signalingState !== 'stable');
    ignoreOfferRef.current = !isPolite && collision;
    if (ignoreOfferRef.current) return;
    try {
      await pc.setRemoteDescription(offer);
      await pc.setLocalDescription(await pc.createAnswer());
      socketRef.current?.emit('call:renegotiate:answer', { to: from, answer: pc.localDescription });
    } catch (e) {}
  }, []);

  const handleRenegotiateAnswer = useCallback(async ({ from, answer }) => {
    const pc = pcRef.current;
    if (!pc || from !== peerIdRef.current) return;
    try { await pc.setRemoteDescription(answer); } catch (e) {}
  }, []);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [call.state, call.mode]);

  useEffect(() => {
    if (call.state !== 'active') {
      setElapsed(0);
      return;
    }
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [call.state]);

  useEffect(() => {
    const s = io(api.serverUrl || undefined);
    socketRef.current = s;
    s.on('connect', () => {
      setConnected(true);
      joinWidgets(widgetIdsRef.current);
    });
    s.on('disconnect', () => setConnected(false));
    s.on('call:offer', handleOffer);
    s.on('call:ice', handleIce);
    s.on('call:end', handleEnd);
    s.on('call:cancel', handleEnd);
    s.on('call:renegotiate', handleRenegotiate);
    s.on('call:renegotiate:answer', handleRenegotiateAnswer);
    s.on('call:screen', handleRemoteScreen);
    loadWidgets();
    api.getRtcConfig()
      .then((d) => {
        if (d && Array.isArray(d.iceServers) && d.iceServers.length) iceServersRef = d.iceServers;
      })
      .catch(() => {});
    return () => {
      ringRef.current.stop();
      s.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadWidgets() {
    try {
      const { widgets } = await api.myWidgets();
      setWidgets(widgets);
      widgetIdsRef.current = widgets.map((w) => w.id);
      joinWidgets(widgetIdsRef.current);
    } catch (e) {
      if (e.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/login');
      } else {
        setLoadErr('Could not load your widgets. Make sure the backend is running, then refresh.');
      }
    }
  }

  async function saveWidget(payload) {
    try {
      if (modal?.mode === 'edit') {
        const { widget } = await api.updateWidget(modal.widget.id, payload);
        setWidgets((w) => w.map((x) => (x.id === widget.id ? widget : x)));
      } else {
        const { widget } = await api.createWidget(payload);
        setWidgets((w) => [...w, widget]);
        widgetIdsRef.current = [...widgetIdsRef.current, widget.id];
        socketRef.current?.emit('owner:join', { widgetId: widget.id });
      }
      setModal(null);
    } catch (err) {
      alert(err.message);
    }
  }

  async function primeMic() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicPrimed(true);
    } catch (e) {
      alert('Microphone/camera access required to receive calls: ' + e.message);
    }
  }

  async function acceptCall() {
    ringRef.current.stop();
    setIncoming(null);
    const callerId = peerIdRef.current;
    const mode = modeRef.current;
    if (!callerId || !offerRef.current) return cleanupCall();
    setCall({ state: 'connecting', mode, muted: false, camOff: false });
    try {
      const [stream] = await Promise.all([
        mode === 'video'
          ? navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true })
          : navigator.mediaDevices.getUserMedia({ audio: true }),
        api.getRtcConfig().then((d) => {
          if (d && Array.isArray(d.iceServers) && d.iceServers.length) iceServersRef = d.iceServers;
        }).catch(() => {}),
      ]);
      localStreamRef.current = stream;
      if (mode === 'video' && localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      const pc = new RTCPeerConnection({ iceServers: iceServersRef });
      window.__pc = pc;
      pcRef.current = pc;
      pc.onicecandidate = (e) => {
        if (e.candidate && peerIdRef.current) {
          socketRef.current.emit('call:ice', { to: peerIdRef.current, candidate: e.candidate });
        }
      };
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          alert('Call failed — network blocked. A TURN server is needed for strict NAT.');
          endCall();
          return;
        }
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          pollIceDiag();
        }
      };
      pc.ontrack = (e) => {
        const kind = e.track?.kind;
        if (kind === 'video') {
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = e.streams[0];
            remoteVideoRef.current.play().catch(() => {});
          }
          if (modeRef.current === 'audio') setRemoteSharing(true);
        } else if (kind === 'audio') {
          if (!audioRef.current) {
            const a = document.createElement('audio');
            a.autoplay = true;
            document.body.appendChild(a);
            audioRef.current = a;
          }
          audioRef.current.srcObject = e.streams[0];
          audioRef.current.play().catch(() => {});
          armAudioResume();
        }
      };
      pc.ondatachannel = (e) => setupDC(e.channel);
      pc.onnegotiationneeded = () => {
        if (!canRenegotiateRef.current || makingOfferRef.current) return;
        negotiate();
      };
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      await pc.setRemoteDescription(offerRef.current);
      remoteSetRef.current = true;
      flushRemoteCandidates();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socketRef.current.emit('call:answer', { callerId, answer: pc.localDescription });
      socketRef.current.emit('call:started', { to: callerId });
      canRenegotiateRef.current = true;
      iceDiagTimerRef.current = setInterval(pollIceDiag, 2000);
      setCall({ state: 'active', mode, muted: false, camOff: false });
    } catch (err) {
      alert('Could not start call: ' + err.message);
      cleanupCall();
    }
  }

  function rejectCall() {
    ringRef.current.stop();
    if (peerIdRef.current) socketRef.current.emit('call:reject', { to: peerIdRef.current });
    setIncoming(null);
  }

  function endCall() {
    if (peerIdRef.current) socketRef.current.emit('call:end', { to: peerIdRef.current });
    cleanupCall();
  }

  function toggleMute() {
    const muted = call.state === 'active' && !call.muted;
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    setCall((c) => ({ ...c, muted }));
  }

  function toggleCam() {
    const camOff = call.state === 'active' && !call.camOff;
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !camOff));
    setCall((c) => ({ ...c, camOff }));
  }

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  }

  const initials = (user.name || 'U').split(' ').map((s) => s[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-icon"><Icon name="phone" /></div>
          <div className="logo-name">Telephonic</div>
        </div>
        <div className="nav-item active"><Icon name="grid" /> Dashboard</div>
        {user.role === 'admin' && (
          <div className="nav-item" onClick={() => navigate('/admin')}><Icon name="users" /> Admin</div>
        )}
        <div className="side-footer">
          <div className="side-user">
            <div className="avatar">{initials}</div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{user.name}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>{user.email}</div>
            </div>
          </div>
          <button className="logout" onClick={logout}>Log out</button>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <div>
            <h1>Call widgets</h1>
            <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 4 }}>
              Create a widget, copy the JS code, and paste it on your website — visitor calls will ring here.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className={'conn ' + (connected ? 'on' : 'off')}>
              {connected ? '● Online' : '○ Connecting…'}
            </span>
            {!micPrimed ? (
              <button className="btn btn-primary green" onClick={primeMic}>Enable mic &amp; camera</button>
            ) : (
              <span className="conn on" style={{ background: '#f0fdf4' }}>✓ Calls ready</span>
            )}
            <button className="btn btn-primary" onClick={() => setModal({ mode: 'create' })}>
              <span style={{ display: 'inline-flex', verticalAlign: 'middle', marginRight: 6 }}><Icon name="plus" /></span>
              New widget
            </button>
          </div>
        </div>

        {loadErr && (
          <div className="empty">
            <p style={{ fontWeight: 700, color: '#dc2626' }}>{loadErr}</p>
            <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={loadWidgets}>Retry</button>
          </div>
        )}

        {!loadErr && widgets.length === 0 ? (
          <div className="empty">
            <div className="big">📞</div>
            <p style={{ fontWeight: 700, color: 'var(--text)' }}>No widgets yet</p>
            <p style={{ marginTop: 6 }}>Click "New widget" to create your first call widget — then add the embed code to your website.</p>
          </div>
        ) : (
          <div className="grid">
            {widgets.map((w) => (
              <div className="card" key={w.id}>
                <div className="card-head">
                  <div className="card-icon"><Icon name="phone" /></div>
                  <div>
                    <div className="card-title">{w.name}</div>
                    <div className="card-id">{w.id}</div>
                  </div>
                </div>
                <div className="pills">
                  {w.callTypes?.includes('audio') && <span className="pill audio">Voice call</span>}
                  {w.callTypes?.includes('video') && <span className="pill video">Video call</span>}
                </div>
                <textarea className="code" readOnly value={embed(w.id)} rows={2} />
                <div className="card-actions">
                  <button className="btn btn-ghost" onClick={() => { navigator.clipboard.writeText(embed(w.id)); setCopied(w.id); setTimeout(() => setCopied(null), 1500); }}>
                    {copied === w.id ? 'Copied!' : 'Copy code'}
                  </button>
                  <button className="btn btn-ghost" onClick={() => setModal({ mode: 'edit', widget: w })}>Settings</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {modal && (
        <WidgetModal
          initial={modal.mode === 'edit' ? modal.widget : null}
          onSave={saveWidget}
          onClose={() => setModal(null)}
        />
      )}

      {incoming && (
        <div className="toast">
          <div className="caller">
            <div className="ic">{incoming.mode === 'video' ? <Icon name="video" /> : <Icon name="phone" />}</div>
            <div>
              <div className="who">{incoming.callerName}</div>
              <div className="type">{incoming.mode === 'video' ? 'Incoming video call…' : 'Incoming voice call…'}</div>
            </div>
          </div>
          <div className="card-actions">
            <button className="btn btn-primary green" style={{ flex: 1 }} onClick={acceptCall}>Answer</button>
            <button className="btn btn-danger" style={{ flex: 1 }} onClick={rejectCall}>Decline</button>
          </div>
        </div>
      )}

      {call.state !== 'idle' && (
        <div className="call-overlay">
          <div className="call-window">
            <div className="call-top">
              <div className="call-avatar"><Icon name={call.mode === 'video' || remoteSharing ? 'video' : 'phone'} /></div>
              <div className="call-top-info">
                <div className="call-name">{peerName}</div>
                <div className="call-status">
                  {call.state === 'connecting' ? 'Connecting…' : formatTime(elapsed)}
                  {remoteSharing ? ' · viewing screen' : ''}
                  {iceDiag ? ` · ${iceDiag}` : ''}
                </div>
              </div>
              <div className="call-top-right">
                {sharing && <span className="sharing-badge">Sharing screen</span>}
              </div>
            </div>

            {call.mode === 'video' || remoteSharing ? (
              <div className="call-stage">
                <video ref={remoteVideoRef} autoPlay playsInline />
                <video ref={localVideoRef} autoPlay muted playsInline className="call-local" style={{ opacity: call.camOff ? 0.25 : 1 }} />
                {call.state === 'connecting' && (
                  <div className="call-connecting">
                    <div className="ring"><Icon name="phone" /></div>
                    <div style={{ fontWeight: 700 }}>Connecting…</div>
                    <div style={{ color: '#94a3b8', marginTop: 4, fontSize: 13 }}>Setting up your media…</div>
                  </div>
                )}
              </div>
            ) : (
              <div className="call-stage">
                <div className="call-audio-face">
                  <div className="ring"><Icon name="phone" /></div>
                  <div className="call-name">{peerName}</div>
                  <div className="call-timer">
                    {call.state === 'connecting' ? 'Connecting…' : formatTime(elapsed)}
                    {call.muted ? ' · muted' : ''}
                  </div>
                </div>
              </div>
            )}

            <div className="call-actions">
              <button className="call-btn" onClick={toggleMute} title={call.muted ? 'Unmute' : 'Mute'}>
                {call.muted ? <Icon name="unmute" /> : <Icon name="mute" />}
              </button>
              {call.mode === 'video' && (
                <button className="call-btn" onClick={toggleCam} title={call.camOff ? 'Camera on' : 'Camera off'}>
                  {call.camOff ? <Icon name="camOff" /> : <Icon name="camOn" />}
                </button>
              )}
              <button className={'call-btn' + (sharing ? ' on' : '')} onClick={toggleShare} title={sharing ? 'Stop sharing' : 'Share screen'}>
                <Icon name="share" />
              </button>
              <button className="call-btn" onClick={() => setWbOpen(true)} title="Whiteboard">
                <Icon name="board" />
              </button>
              <button className="call-btn end" onClick={endCall} title="End call"><Icon name="end" /></button>
            </div>
          </div>
        </div>
      )}

      {wbOpen && <Whiteboard dcRef={dcRef} onClose={() => setWbOpen(false)} />}
    </div>
  );
}
