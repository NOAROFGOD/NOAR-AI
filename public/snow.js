// Falling snow behind the page. Off when the user asks for reduced motion.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.getElementById('snow'), g = c.getContext('2d');
  let w, h, flakes;
  const flake = y => ({ x: Math.random() * w, y, r: 0.8 + Math.random() * 2.4, p: Math.random() * 7 });
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
    flakes = Array.from({ length: Math.min(140, Math.round(w / 7)) }, () => flake(Math.random() * h));
  }
  let last = 0;
  function draw(t) {
    const k = Math.min(3, (t - last) / 16.7); last = t;
    g.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.y += f.r * 0.45 * k; f.x += Math.sin(t / 1400 + f.p) * 0.35 * k;
      if (f.y > h + 4) Object.assign(f, flake(-4));
      g.fillStyle = `rgba(235,255,246,${0.25 + f.r / 5})`;
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill();
    }
    requestAnimationFrame(draw);
  }
  addEventListener('resize', size);
  size(); requestAnimationFrame(draw);
})();
