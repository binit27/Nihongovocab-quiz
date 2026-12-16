// Small Web Audio feedback sounds (no audio files needed).
// app.js calls window.nihongoSfx.correct(streak), .wrong(), .finish(accuracy).
(() => {
  let audioCtx = null;

  function getCtx() {
    if (audioCtx) return audioCtx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      audioCtx = null;
    }
    return audioCtx;
  }

  function resume(ctx) {
    if (ctx.state === "suspended") {
      try {
        const pending = ctx.resume();
        if (pending && typeof pending.catch === "function") pending.catch(() => {});
      } catch {}
    }
  }

  function midi(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  function pluck(ctx, freq, start, duration, volume, type = "triangle") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.03);

    const harmonic = ctx.createOscillator();
    const harmonicGain = ctx.createGain();
    harmonic.type = "sine";
    harmonic.frequency.setValueAtTime(freq * 2, start);
    harmonicGain.gain.setValueAtTime(0.0001, start);
    harmonicGain.gain.exponentialRampToValueAtTime(volume * 0.26, start + 0.01);
    harmonicGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.62);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(ctx.destination);
    harmonic.start(start);
    harmonic.stop(start + duration + 0.03);
  }

  function correct(streak = 1) {
    const ctx = getCtx();
    if (!ctx) return;
    resume(ctx);
    try {
      // A short, bright win ding. The root and shape vary so repeats stay fresh.
      const now = ctx.currentTime + 0.015;
      const roots = [72, 74, 76, 79, 81, 84];
      const patterns = [
        [0, 7],
        [0, 4],
        [0, 4, 7],
        [0, 7, 12],
        [0, 2, 7],
        [0, 4, 12],
      ];
      const root = roots[Math.floor(Math.random() * roots.length)];
      const capRoot = Math.min(root, streak > 2 ? 79 : 81);
      const pattern = patterns[Math.floor(Math.random() * patterns.length)];
      pattern.forEach((interval, index) => {
        const last = index === pattern.length - 1;
        const start = now + index * 0.05;
        pluck(ctx, midi(capRoot + interval), start, last ? 0.34 : 0.19, last ? 0.085 : 0.065);
      });
      if (streak >= 4 && Math.random() < 0.6) {
        pluck(ctx, midi(capRoot + 12), now + 0.14, 0.3, 0.04, "sine");
      }
    } catch {}
  }

  function wrong() {
    const ctx = getCtx();
    if (!ctx) return;
    resume(ctx);
    try {
      const now = ctx.currentTime + 0.015;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(196, now);
      osc.frequency.exponentialRampToValueAtTime(146.83, now + 0.18);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
    } catch {}
  }

  function finish(accuracy = 0) {
    if (accuracy < 0.7) return;
    const ctx = getCtx();
    if (!ctx) return;
    resume(ctx);
    try {
      const now = ctx.currentTime + 0.02;
      const perfect = accuracy >= 0.999;
      const notes = perfect ? [72, 76, 79, 84, 88, 91, 96] : [72, 76, 79, 84];
      notes.forEach((note, index) => {
        const last = index === notes.length - 1;
        pluck(ctx, midi(note), now + index * 0.075, last ? 0.8 : 0.32, last ? 0.09 : 0.062);
      });
      if (perfect) {
        pluck(ctx, midi(100), now + 0.62, 0.6, 0.04, "sine");
        pluck(ctx, midi(103), now + 0.7, 0.65, 0.035, "sine");
      }
    } catch {}
  }

  window.nihongoSfx = { correct, wrong, finish };
})();
