export function createRingtone() {
  let ctx = null;
  let osc = null;
  let gain = null;
  let interval = null;

  function start() {
    stop();
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      osc = ctx.createOscillator();
      gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 620;
      gain.gain.value = 0.05;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      interval = setInterval(() => {
        gain.gain.value = gain.gain.value === 0.05 ? 0 : 0.05;
      }, 500);
    } catch (e) {
      /* ignore */
    }
  }

  function stop() {
    if (interval) clearInterval(interval);
    if (osc) {
      try { osc.stop(); } catch (e) { /* ignore */ }
    }
    if (ctx && ctx.close) ctx.close().catch(() => {});
    ctx = null;
    osc = null;
    gain = null;
    interval = null;
  }

  return { start, stop };
}
