/* Controlador de la landing: sección activa → figura, dock, interruptor
   Web/Cyber, menú móvil, revelado y formulario. */
(function () {
  'use strict';
  const E = window.TriangleEngine;
  const sections = [...document.querySelectorAll('[data-shape]')];
  const isDesktop = () => innerWidth >= 1024;
  let activeSection = null;
  let manual = null;                 // { section, shape } mientras el usuario fija una figura a mano

  function sideOf(sec) {
    return isDesktop() ? (sec.dataset.side || 'center') : (sec.dataset.sideMobile || 'center');
  }
  function dimOf(sec) {
    return sec.hasAttribute('data-dim') || (!isDesktop() && sec.hasAttribute('data-dim-mobile'));
  }
  function currentSection() {
    const mid = innerHeight * 0.5;
    return sections.find(s => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; })
      || (scrollY < 10 ? sections[0] : sections[sections.length - 1]);
  }
  function update(force) {
    const sec = currentSection();
    if (!sec) return;
    if (sec !== activeSection || force) {
      if (manual && sec !== manual.section) manual = null;     // al cambiar de sección se libera el modo manual
      activeSection = sec;
      if (E) E.setShape(manual ? manual.shape : Number(sec.dataset.shape), { side: sideOf(sec), dim: dimOf(sec) });
    }
  }
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; update(false); });
  }, { passive: true });
  addEventListener('resize', () => update(true));

  /* ---------- Dock de figuras ---------- */
  const shapeBtns = [...document.querySelectorAll('.shape-btn')];
  shapeBtns.forEach(btn => btn.addEventListener('click', () => {
    const idx = Number(btn.dataset.shape);
    manual = { section: activeSection, shape: idx };
    if (E) E.setShape(idx, {});
  }));

  /* ---------- Interruptor Web / Cyber ---------- */
  const modeBtns = [...document.querySelectorAll('.mode-opt')];
  function paintMode(sec) {
    modeBtns.forEach(b => { const on = b.dataset.mode === (sec ? 'sec' : 'web'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
  }
  modeBtns.forEach(b => b.addEventListener('click', () => {
    const toSec = b.dataset.mode === 'sec';
    const target = document.getElementById(toSec ? 'ciberseguridad' : 'inicio');
    if (toSec) setService('ciberseguridad');
    else if (select && select.value === 'ciberseguridad') select.value = 'web';
    target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }));
  document.addEventListener('shapechange', (e) => {
    const idx = e.detail.index;
    shapeBtns.forEach(b => b.classList.toggle('active', Number(b.dataset.shape) === idx));
    paintMode(idx === 3);
  });

  /* ---------- Formulario ---------- */
  const select = document.getElementById('service-select');
  function setService(v) { if (select) select.value = v; }
  document.querySelectorAll('[data-prefill]').forEach(a => a.addEventListener('click', () => setService(a.dataset.prefill)));

  const form = document.getElementById('contact-form');
  const feedback = document.getElementById('form-feedback');
  if (form) form.addEventListener('submit', async (e) => {
    // Envío AJAX a Netlify Forms; si falla (p. ej. en local), se usa el envío normal.
    if (location.protocol === 'file:') return;
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      const res = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(new FormData(form)).toString(),
      });
      if (!res.ok) throw new Error(res.status);
      form.reset();
      feedback.classList.remove('hidden');
      feedback.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (_) {
      form.submit();
    } finally {
      btn.disabled = false;
    }
  });

  /* ---------- Menú móvil ---------- */
  const menuBtn = document.getElementById('menu-btn');
  const menu = document.getElementById('mobile-menu');
  function toggleMenu(force) {
    const open = typeof force === 'boolean' ? force : menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !open);
    menuBtn.setAttribute('aria-expanded', open);
    menuBtn.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    document.getElementById('menu-open').classList.toggle('hidden', open);
    document.getElementById('menu-close').classList.toggle('hidden', !open);
  }
  if (menuBtn) {
    menuBtn.addEventListener('click', () => toggleMenu());
    menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => toggleMenu(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleMenu(false); });
  }

  /* ---------- Revelado al hacer scroll ---------- */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });
    document.querySelectorAll('.reveal').forEach(el => io.observe(el));
  } else {
    document.querySelectorAll('.reveal').forEach(el => el.classList.add('in'));
  }

  const y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();

  update(true);
})();
