/* Zen Payments — shared site behaviour */
(function () {
  'use strict';

  // Sticky nav border
  const nav = document.querySelector('.nav');
  if (nav) {
    const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // Mobile menu
  const toggle = document.querySelector('.nav-toggle');
  const menu = document.querySelector('.mobile-menu');
  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      const open = menu.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    });
    menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => menu.classList.remove('open')));
  }

  // Reveal on scroll
  const els = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -60px 0px', threshold: 0.08 });
    els.forEach(el => io.observe(el));
  } else {
    els.forEach(el => el.classList.add('in'));
  }

  // Code tabs
  document.querySelectorAll('[data-code-tabs]').forEach(group => {
    const tabs = group.querySelectorAll('.code-tab');
    const panes = group.querySelectorAll('pre[data-pane]');
    tabs.forEach(tab => tab.addEventListener('click', () => {
      tabs.forEach(t => { t.classList.toggle('active', t === tab); t.setAttribute('aria-selected', String(t === tab)); });
      panes.forEach(p => { p.hidden = p.dataset.pane !== tab.dataset.tab; });
    }));
  });

  // Fee calculator (pricing page + home)
  const calc = document.querySelector('[data-calc]');
  if (calc) {
    const vol = calc.querySelector('#calc-volume');
    const tix = calc.querySelector('#calc-ticket');
    const volOut = calc.querySelector('#calc-volume-out');
    const tixOut = calc.querySelector('#calc-ticket-out');
    const fmt = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
    const fmt2 = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const plans = {
      starter: { pct: 0.029, fixed: 0.30, monthly: 0 },
      growth: { pct: 0.026, fixed: 0.25, monthly: 29 }
    };
    const update = () => {
      const v = Number(vol.value), t = Number(tix.value);
      volOut.textContent = fmt(v);
      tixOut.textContent = fmt2(t);
      const count = Math.max(1, Math.round(v / t));
      const cost = p => v * p.pct + count * p.fixed + p.monthly;
      const s = cost(plans.starter), g = cost(plans.growth);
      const best = g < s ? 'Growth' : 'Starter';
      const bestCost = Math.min(s, g);
      calc.querySelector('[data-out="best"]').textContent = best;
      calc.querySelector('[data-out="cost"]').textContent = fmt2(bestCost);
      calc.querySelector('[data-out="eff"]').textContent = ((bestCost / v) * 100).toFixed(2) + '%';
      calc.querySelector('[data-out="count"]').textContent = count.toLocaleString('en-US');
      calc.querySelector('[data-out="starter"]').textContent = fmt2(s);
      calc.querySelector('[data-out="growth"]').textContent = fmt2(g);
    };
    vol.addEventListener('input', update);
    tix.addEventListener('input', update);
    update();
  }

  // Footer year
  document.querySelectorAll('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });
})();
