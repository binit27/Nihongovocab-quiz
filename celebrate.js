// Lightweight paper-confetti celebration for completed sessions.
// Loaded before app.js; app.js calls window.nihongoCelebrate(accuracy) on finish.
(() => {
  const paletteLight = ["#b5412a", "#d06a4a", "#b38346", "#2b6e4c", "#f2ebde", "#211b14"];
  const paletteDark = ["#e2765a", "#f08a6f", "#d4a56a", "#7cc49a", "#f2eadf", "#1b1814"];

  function prefersReducedMotion() {
    try {
      return typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }

  window.nihongoCelebrate = function celebrate(accuracy) {
    const score = Number(accuracy) || 0;
    if (score < 0.8) return;
    if (prefersReducedMotion()) return;
    if (typeof document === "undefined" || !document.body) return;

    let canvas;
    let ctx;
    try {
      canvas = document.createElement("canvas");
      canvas.className = "confetti-layer";
      canvas.setAttribute("aria-hidden", "true");
      document.body.append(canvas);
      ctx = canvas.getContext("2d");
    } catch {
      if (canvas && canvas.parentNode) canvas.remove();
      return;
    }
    if (!ctx) {
      if (canvas && canvas.parentNode) canvas.remove();
      return;
    }

    const isDark = (() => {
      try {
        const theme = document.documentElement.dataset.theme;
        if (theme === "dark") return true;
        if (theme === "light") return false;
        return typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-color-scheme: dark)").matches;
      } catch {
        return false;
      }
    })();
    const palette = isDark ? paletteDark : paletteLight;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth || 1024;
    let height = window.innerHeight || 768;

    function resize() {
      width = window.innerWidth || width;
      height = window.innerHeight || height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    try {
      resize();
    } catch {
      canvas.remove();
      return;
    }

    const perfect = score >= 0.999;
    const count = perfect ? 150 : 84;
    const particles = [];
    for (let i = 0; i < count; i += 1) {
      const fromLeft = i % 2 === 0;
      const angle = (fromLeft ? -Math.PI / 3 : (-Math.PI * 2) / 3) + (Math.random() - 0.5) * 0.8;
      const speed = (perfect ? 9.5 : 7.2) + Math.random() * (perfect ? 6 : 4.4);
      particles.push({
        x: fromLeft ? width * 0.04 : width * 0.96,
        y: height * (0.78 + Math.random() * 0.06),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        w: 5 + Math.random() * 6,
        h: 3 + Math.random() * 4,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.28,
        color: palette[Math.floor(Math.random() * palette.length)],
        life: 1,
      });
    }

    let frame = 0;
    let raf = 0;
    const maxFrames = 190;

    function draw() {
      frame += 1;
      ctx.clearRect(0, 0, width, height);
      let alive = 0;

      for (const p of particles) {
        if (p.life <= 0) continue;
        alive += 1;
        p.vy += 0.16;
        p.vx *= 0.992;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        if (frame > maxFrames * 0.55) p.life -= 0.018;
        if (p.y > height + 24 || p.life <= 0) {
          p.life = 0;
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      if (alive > 0 && frame < maxFrames) {
        raf = window.requestAnimationFrame(draw);
      } else {
        canvas.remove();
      }
    }

    try {
      raf = window.requestAnimationFrame(draw);
    } catch {
      canvas.remove();
      return;
    }

    window.addEventListener("resize", resize, { passive: true });
    window.setTimeout(() => {
      window.removeEventListener("resize", resize);
      if (raf) window.cancelAnimationFrame(raf);
      if (canvas.parentNode) canvas.remove();
    }, 4200);
  };
})();
