// Small motion details. Everything here is optional: with reduced motion on, the page just shows its final state.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  const bar = document.querySelector('.top');

  // glass bar gets a hairline once the page scrolls, and the background orb drifts slowly
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { ticking = false; bar.classList.toggle('scrolled', scrollY > 6); if (!reduce) root.style.setProperty('--sy', scrollY); });
  }, { passive: true });

  // blocks fade up as they enter the screen
  const io = !reduce && 'IntersectionObserver' in window
    ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.06 })
    : null;
  for (const e of document.querySelectorAll('.rv')) io ? io.observe(e) : e.classList.add('in');

  // numbers count up to their value
  window.countTo = (el, n) => {
    const from = Number(el.dataset.v ?? 0); el.dataset.v = n;
    if (reduce || from === n) { el.textContent = n; return; }
    const t0 = performance.now();
    const step = t => {
      const k = Math.min(1, (t - t0) / 700);
      el.textContent = Math.round(from + (n - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  // folds open and close smoothly
  document.addEventListener('click', ev => {
    const s = ev.target.closest('.fold > summary');
    if (!s || reduce || !s.parentElement.animate) return;
    ev.preventDefault();
    const d = s.parentElement, head = s.offsetHeight, opts = { duration: 380, easing: 'cubic-bezier(.32,.72,0,1)' };
    d.anim?.cancel();
    if (d.open) {
      d.anim = d.animate({ height: [d.offsetHeight + 'px', head + 'px'] }, opts);
      d.anim.onfinish = () => { d.open = false; d.anim = null; };
    } else {
      d.open = true;
      d.anim = d.animate({ height: [head + 'px', d.offsetHeight + 'px'] }, opts);
      d.anim.onfinish = () => { d.anim = null; };
    }
  });

  // soft light follows the finger or cursor on cards
  if (!reduce) document.addEventListener('pointermove', ev => {
    const c = ev.target.closest?.('.card');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', ev.clientX - r.left + 'px'); c.style.setProperty('--my', ev.clientY - r.top + 'px');
  }, { passive: true });
})();
