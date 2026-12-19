// Small motion details. With reduced motion on, numbers simply show their final value.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bar = document.querySelector('.top');

  // top bar gets a hairline once the page scrolls
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { ticking = false; bar.classList.toggle('scrolled', scrollY > 6); });
  }, { passive: true });

  // numbers count up to their value
  window.countTo = (el, n) => {
    const from = Number(el.dataset.v ?? 0); el.dataset.v = n;
    if (reduce || from === n) { el.textContent = n; return; }
    const t0 = performance.now();
    const step = t => {
      const k = Math.min(1, (t - t0) / 600);
      el.textContent = Math.round(from + (n - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
})();
