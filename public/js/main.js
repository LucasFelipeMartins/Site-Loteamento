/* ===========================================================
   Reserva Serena — interações
   =========================================================== */
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const pad3 = n => String(n).padStart(3, '0');

  /* ---------------------------------------------------------
     Loader (a cena é desenhada pelo código: nada para baixar)
     --------------------------------------------------------- */
  const Scene = window.SerenaScene;
  const loader = $('#loader'), loaderBar = $('#loaderBar'), loaderPct = $('#loaderPct');
  let siteReady = false;
  const readyCallbacks = [];
  const onReady = fn => siteReady ? fn() : readyCallbacks.push(fn);

  function revealSite() {
    if (siteReady) return;
    siteReady = true;
    loaderBar.style.width = '100%'; loaderPct.textContent = '100%';
    setTimeout(() => {
      loader.classList.add('is-done');
      document.body.classList.remove('is-loading');
      readyCallbacks.forEach(fn => fn());
    }, 250);
  }
  (() => {
    const t0 = performance.now();
    const tick = () => {
      if (siteReady) return;
      const pct = Math.min(90, Math.round((performance.now() - t0) / 9));
      loaderBar.style.width = pct + '%'; loaderPct.textContent = pct + '%';
      requestAnimationFrame(tick);
    };
    tick();
    const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    Promise.all([fontsReady, new Promise(r => setTimeout(r, 700))]).then(revealSite);
    setTimeout(revealSite, 2500);
  })();

  /* ---------------------------------------------------------
     Canvas helper (DPR)
     --------------------------------------------------------- */
  const DPR_MAX = matchMedia('(max-width: 700px)').matches ? 2 : 1.75;
  function sizeCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    canvas._dpr = dpr;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; return true; }
    return false;
  }

  /* ---------------------------------------------------------
     Smooth scroll (Lenis) + âncoras
     --------------------------------------------------------- */
  let lenis = null;
  function initLenis() {
    if (reduced || !window.Lenis) return;
    lenis = new window.Lenis({ lerp: 0.12, smoothWheel: true, wheelMultiplier: 1 });
    window.__lenis = lenis;
  }
  function scrollToEl(el) {
    const offset = -(parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 72) + 1;
    if (lenis) lenis.scrollTo(el, { offset, duration: 1.6 });
    else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + offset, behavior: reduced ? 'auto' : 'smooth' });
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    const el = id === '#topo' ? document.body : $(id);
    if (!el) return;
    e.preventDefault();
    closeMenu();
    if (id === '#topo') { lenis ? lenis.scrollTo(0, { duration: 1.6 }) : window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    scrollToEl(el);
  });

  /* ---------------------------------------------------------
     Header + menu
     --------------------------------------------------------- */
  const header = $('#header'), burger = $('#burger'), nav = $('#nav');
  function closeMenu() { nav.classList.remove('is-open'); burger.setAttribute('aria-expanded', 'false'); burger.setAttribute('aria-label', 'Abrir menu'); lenis && lenis.start(); }
  burger.addEventListener('click', () => {
    const open = !nav.classList.contains('is-open');
    nav.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    if (lenis) open ? lenis.stop() : lenis.start();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

  let lastY = 0;
  function updateHeader(y) {
    header.classList.toggle('is-solid', y > 40);
    const goingDown = y > lastY + 2, goingUp = y < lastY - 2;
    if (goingDown && y > 300 && !nav.classList.contains('is-open')) header.classList.add('is-hidden');
    else if (goingUp || y < 300) header.classList.remove('is-hidden');
    lastY = y;
  }

  /* ---------------------------------------------------------
     Layout cache + visibilidade (o loop só trabalha no que está na tela)
     --------------------------------------------------------- */
  const seq = $('#sequence'), seqCanvas = $('#seqCanvas'), seqCtx = seqCanvas.getContext('2d');
  const chapters = $$('.chapter').map(el => {
    const [a, b] = el.dataset.range.split(',').map(Number);
    return { el, a, b, o: -1 };
  });
  const seqProgress = $('#seqProgress'), seqFrameEl = $('#seqFrame'), heroVeil = $('#heroVeil');
  const SEQ_FRAMES = 240;
  $('#seqTotal').textContent = SEQ_FRAMES;

  const hsec = $('#diferenciais'), hTrack = $('#hTrack');
  const manifesto = $('#manifesto');
  const band = $('.band'), bandCanvas = $('#bandCanvas'), bandCtx = bandCanvas.getContext('2d');
  const route = $('#route');
  const flip = $('#flipbookEl'), flipPage = $('.flipbook__page', flip);
  const flipCanvas = $('#flipCanvas'), flipCtx = flipCanvas.getContext('2d');
  const L = { vh: innerHeight, seqTop: 0, seqH: 1, hTop: 0, hH: 1, hOver: 0 };

  const vis = new Set();
  const visIO = new IntersectionObserver(entries => entries.forEach(en => en.isIntersecting ? vis.add(en.target) : vis.delete(en.target)), { rootMargin: '120px 0px' });
  [seq, hsec, manifesto, band, route.ownerSVGElement, flip].forEach(el => visIO.observe(el));

  let needsDraw = true, flipNeedsDraw = true;
  function measure() {
    L.vh = innerHeight;
    const y = window.scrollY;
    L.hOver = Math.max(0, hTrack.scrollWidth - innerWidth);
    hsec.style.height = (L.vh + L.hOver * 1.1) + 'px';
    const sr = seq.getBoundingClientRect(); L.seqTop = sr.top + y; L.seqH = sr.height;
    const hr = hsec.getBoundingClientRect(); L.hTop = hr.top + y; L.hH = hr.height;
    if (sizeCanvas(seqCanvas)) needsDraw = true;
    if (sizeCanvas(flipCanvas)) flipNeedsDraw = true;
    if (sizeCanvas(bandCanvas) || !bandCanvas._drawn) { Scene.render(bandCtx, 1, { camera: 'band', dpr: bandCanvas._dpr }); bandCanvas._drawn = true; }
    if (route && route.getTotalLength) { const len = route.getTotalLength(); route.style.strokeDasharray = len; route.dataset.len = len; }
  }

  /* ---------------------------------------------------------
     Hero: a maquete se constrói com o scroll + parallax do mouse
     --------------------------------------------------------- */
  let seqCurrent = 0, seqDrawnP = -1;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  if (finePointer) {
    window.addEventListener('pointermove', e => {
      mouse.tx = (e.clientX / innerWidth - 0.5) * 2;
      mouse.ty = (e.clientY / innerHeight - 0.5) * 2;
    }, { passive: true });
  }
  const seqStages = ['Topografia', 'Traçado', 'Loteamento', 'Paisagismo', 'Construção', 'Bairro pronto'];

  function updateSequence(y) {
    const target = clamp((y - L.seqTop) / Math.max(1, L.seqH - L.vh));
    // com Lenis o scroll já vem suavizado; sem ele (toque), um leve amortecimento
    seqCurrent = (lenis || reduced) ? target : lerp(seqCurrent, target, 0.3);
    if (Math.abs(seqCurrent - target) < 0.0005) seqCurrent = target;
    const p = seqCurrent;

    if (needsDraw || Math.abs(p - seqDrawnP) > 0.0002) {
      Scene.render(seqCtx, p, { camera: 'hero', dpr: seqCanvas._dpr });
      seqDrawnP = p; needsDraw = false;
      seqFrameEl.textContent = pad3(Math.round(p * (SEQ_FRAMES - 1)) + 1);
      seqProgress.style.transform = `scaleX(${p.toFixed(4)})`;

      for (const c of chapters) {
        const span = c.b - c.a, fade = span * 0.28;
        let o;
        if (c.a <= 0 && p <= c.a + fade) o = 1;
        else if (p < c.a || p > c.b) o = 0;
        else if (p < c.a + fade) o = (p - c.a) / fade;
        else if (c.b >= 1) o = 1;
        else if (p > c.b - fade) o = (c.b - p) / fade;
        else o = 1;
        o = Math.round(easeOut(clamp(o)) * 1000) / 1000;
        if (o === c.o) continue;
        c.o = o;
        c.el.style.opacity = o;
        c.el.style.visibility = o > 0 ? 'visible' : 'hidden';
        c.el.style.setProperty('--y', ((1 - o) * (p < (c.a + c.b) / 2 ? 30 : -30)).toFixed(1) + 'px');
        c.el.classList.toggle('is-on', o > 0.5);
        if (c === chapters[0]) heroVeil.style.opacity = o;
      }
    }

    if (finePointer) {
      const mx = lerp(mouse.x, mouse.tx, 0.08), my = lerp(mouse.y, mouse.ty, 0.08);
      if (Math.abs(mx - mouse.x) > 0.0005 || Math.abs(my - mouse.y) > 0.0005) {
        mouse.x = mx; mouse.y = my;
        seqCanvas.style.transform = `translate3d(${(-mouse.x * 12).toFixed(2)}px, ${(-mouse.y * 9).toFixed(2)}px, 0)`;
      }
    }
  }

  /* ---------------------------------------------------------
     Manifesto: palavras acendem com o scroll
     --------------------------------------------------------- */
  manifesto.innerHTML = manifesto.textContent.trim().split(/\s+/).map(w => `<span class="w">${w}</span>`).join(' ');
  const words = $$('.w', manifesto);
  let litCount = -1;
  function updateManifesto() {
    const r = manifesto.getBoundingClientRect();
    const p = clamp((L.vh * 0.82 - r.top) / (r.height + L.vh * 0.25));
    const n = Math.round(p * words.length);
    if (n === litCount) return;
    litCount = n;
    words.forEach((w, i) => w.classList.toggle('is-lit', i < n));
  }

  /* ---------------------------------------------------------
     Scroll horizontal dos diferenciais
     --------------------------------------------------------- */
  let hx = 0;
  function updateHorizontal(y) {
    const p = clamp((y - L.hTop) / Math.max(1, L.hH - L.vh));
    const target = -p * L.hOver;
    const nx = (lenis || reduced) ? target : lerp(hx, target, 0.25);
    if (Math.abs(nx - hx) < 0.05) return;
    hx = nx;
    hTrack.style.transform = `translate3d(${hx.toFixed(1)}px,0,0)`;
  }

  /* ---------------------------------------------------------
     Faixa (parallax) + rota do mapa
     --------------------------------------------------------- */
  function updateBand() {
    const r = band.getBoundingClientRect();
    const p = (r.top + r.height / 2 - L.vh / 2) / L.vh;
    bandCanvas.style.transform = `translate3d(0, ${(p * -50).toFixed(1)}px, 0)`;
  }
  function updateRoute() {
    if (!route.dataset.len) return;
    const r = route.ownerSVGElement.getBoundingClientRect();
    const p = clamp((L.vh - r.top) / (L.vh * 0.8));
    route.style.strokeDashoffset = (route.dataset.len * (1 - p)).toFixed(1);
  }

  /* ---------------------------------------------------------
     Flipbook (mouse / toque): folheia a obra quadro a quadro
     --------------------------------------------------------- */
  const FLIP_FRAMES = 120;
  flip.setAttribute('aria-valuemax', FLIP_FRAMES);
  const flipSheen = $('#flipSheen'), flipFrameEl = $('#flipFrame'), flipStageEl = $('#flipStage');
  const ticksEl = $('#flipTicks');
  const TICKS = innerWidth < 600 ? 30 : 48;
  ticksEl.innerHTML = '<i></i>'.repeat(TICKS);
  const ticks = $$('i', ticksEl);
  let flipTarget = 0, flipCurrent = 0, flipDrawn = -1, lastSheen = 0, flipTouched = false, lastTick = -1;
  let riffle = null, drag = null;
  const LAST = FLIP_FRAMES - 1;

  flip.addEventListener('pointermove', e => {
    const rect = flipPage.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width, ry = (e.clientY - rect.top) / rect.height;
    if (e.pointerType === 'mouse') {
      flipTouched = true; riffle = null;
      flipTarget = clamp(rx) * LAST;
      flipPage.style.setProperty('--ry', ((rx - 0.5) * 10).toFixed(2) + 'deg');
      flipPage.style.setProperty('--rx', ((0.5 - ry) * 6).toFixed(2) + 'deg');
    } else if (drag) {
      const dx = e.clientX - drag.x;
      flipTarget = clamp(drag.start + (dx / rect.width) * LAST, 0, LAST);
      flipPage.style.setProperty('--ry', clamp(dx / rect.width * 14, -10, 10).toFixed(2) + 'deg');
    }
  });
  flip.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    flipTouched = true; riffle = null;
    drag = { x: e.clientX, start: flipTarget };
    flip.classList.add('is-drag');
  });
  const endDrag = () => { drag = null; flip.classList.remove('is-drag'); flipPage.style.setProperty('--ry', '0deg'); flipPage.style.setProperty('--rx', '0deg'); };
  flip.addEventListener('pointerup', endDrag);
  flip.addEventListener('pointercancel', endDrag);
  flip.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') endDrag(); });
  flip.addEventListener('keydown', e => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { flipTarget = clamp(flipTarget + step, 0, LAST); e.preventDefault(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { flipTarget = clamp(flipTarget - step, 0, LAST); e.preventDefault(); }
    if (e.key === 'Home') flipTarget = 0;
    if (e.key === 'End') flipTarget = LAST;
    flipTouched = true; riffle = null;
  });

  if (!reduced) {
    new IntersectionObserver((entries, obs) => {
      if (entries[0].isIntersecting) {
        obs.disconnect();
        onReady(() => setTimeout(() => { if (!flipTouched) riffle = { t0: performance.now(), dur: 2800 }; }, 350));
      }
    }, { threshold: 0.55 }).observe(flip);
  }

  function updateFlip(now) {
    if (riffle) {
      const t = clamp((now - riffle.t0) / riffle.dur);
      const v = t < 0.72 ? easeOut(t / 0.72) : 1 - easeOut((t - 0.72) / 0.28) * 0.3;
      flipTarget = v * LAST;
      if (t >= 1) riffle = null;
    }
    const prev = flipDrawn;
    flipCurrent = lerp(flipCurrent, flipTarget, riffle ? 0.5 : 0.25);
    if (Math.abs(flipCurrent - flipTarget) < 0.01) flipCurrent = flipTarget;
    const idx = Math.round(flipCurrent);
    if (idx === flipDrawn && !flipNeedsDraw) return;
    Scene.render(flipCtx, idx / LAST, { camera: 'flip', dpr: flipCanvas._dpr });
    flipDrawn = idx; flipNeedsDraw = false;
    flipFrameEl.textContent = pad3(idx + 1);
    flipStageEl.textContent = seqStages[Math.min(seqStages.length - 1, Math.floor(idx / FLIP_FRAMES * seqStages.length))];
    flip.setAttribute('aria-valuenow', idx + 1);
    const tIdx = Math.round(idx / LAST * (TICKS - 1));
    if (tIdx !== lastTick) { lastTick = tIdx; ticks.forEach((tk, i) => { tk.classList.toggle('is-past', i < tIdx); tk.classList.toggle('is-now', i === tIdx); }); }
    if (prev >= 0 && idx !== prev && now - lastSheen > 110) {
      lastSheen = now;
      flipSheen.classList.remove('is-flip', 'rev');
      void flipSheen.offsetWidth;
      flipSheen.classList.add('is-flip');
      if (idx < prev) flipSheen.classList.add('rev');
    }
  }

  /* ---------------------------------------------------------
     Masterplan (SVG gerado a partir de js/data.js)
     --------------------------------------------------------- */
  const DATA = window.SerenaData;
  const svg = $('#masterplan');
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, parent = svg) => { const el = document.createElementNS(NS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); parent.appendChild(el); return el; };
  const pts = arr => arr.map(p => p.join(',')).join(' ');

  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const insidePoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const segDist = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)); return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t)); };

  // terreno, praça, córrego, ciclovia e pista
  mk('polygon', { class: 'site', points: pts(DATA.site) });
  mk('polygon', { class: 'praca', points: pts(DATA.praca) });
  mk('circle', { class: 'praca-path', cx: 122, cy: 334, r: 48 });
  mk('polyline', { class: 'water-line', points: pts(DATA.stream) });
  mk('polygon', { class: 'bike', points: pts(DATA.ciclovia) });
  mk('polygon', { class: 'track', points: pts(DATA.pista) });
  mk('polygon', { class: 'track-line', points: pts(DATA.pista) });

  // ruas
  const streetG = mk('g', {});
  DATA.streets.forEach(s => mk('line', { class: 'street', x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, 'stroke-width': s.hw * 2 }, streetG));
  DATA.streets.filter(s => s.dash).forEach(s => mk('line', { class: 'street-line', x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }, streetG));

  // árvores nas áreas verdes
  for (let y = 34; y < 610; y += 24) for (let x = 34; x < 975; x += 24) {
    const jx = x + (rand() - 0.5) * 14, jy = y + (rand() - 0.5) * 14;
    if (!insidePoly(jx, jy, DATA.site) || rand() > 0.38) continue;
    if (DATA.lots.some(l => jx > l.x - 4 && jx < l.x + l.w + 4 && jy > l.y - 4 && jy < l.y + l.h + 4)) continue;
    if (DATA.streets.some(s => segDist(jx, jy, [s.x1, s.y1], [s.x2, s.y2]) < s.hw + 4)) continue;
    if (DATA.stream.some((q, i) => i && segDist(jx, jy, DATA.stream[i - 1], q) < 10)) continue;
    if (Math.hypot(jx - 122, jy - 334) < 58) continue;
    mk('circle', { class: 'tree', cx: jx.toFixed(1), cy: jy.toFixed(1), r: (4 + rand() * 4).toFixed(1) });
  }

  // pontos de ônibus
  DATA.busStops.forEach(b => {
    const g = mk('g', { class: 'bus', transform: `translate(${b.x} ${b.y})` });
    mk('circle', { r: 9 }, g);
    mk('path', { d: 'M-4 -4h8v6h-8z M-4 0h8 M-2.5 3.5v1.5 M2.5 3.5v1.5' }, g);
  });

  // rótulos
  const label = (x, y, text, anchor = 'start') => { mk('text', { class: 'label', x, y, 'text-anchor': anchor }).textContent = text; };
  label(122, 262, 'Praça', 'middle');
  label(400, 56, 'Área verde · ciclovia e pista de corrida', 'middle');
  label(60, 170, 'Ônibus');
  label(940, 512, 'Ônibus', 'end');
  DATA.quadras.forEach(q => label(q.x0, q.y0 - 7, 'Quadra ' + q.q));

  // lotes
  const useKey = u => u === 'Residencial' ? 'res' : u === 'Comercial' ? 'com' : 'inst';
  const lots = DATA.lots.map(l => ({ ...l }));
  const lotG = mk('g', {});
  const numG = mk('g', { class: 'lot-nums', 'aria-hidden': 'true' });
  lots.forEach((l, i) => {
    l.el = mk('rect', {
      class: 'lot', x: l.x.toFixed(2), y: l.y, width: l.w.toFixed(2), height: l.h, rx: 2,
      'data-use': useKey(l.use), 'data-id': l.id, tabindex: 0, role: 'button',
      'aria-label': `Quadra ${l.q}, lote ${l.n}, ${l.area} metros quadrados, uso ${l.use.toLowerCase()}`,
    }, lotG);
    l.el.style.transitionDelay = `${i * 18}ms`;
    mk('text', { x: (l.x + l.w / 2).toFixed(1), y: l.y + (l.front === 'N' ? 22 : l.h - 14), 'text-anchor': 'middle' }, numG).textContent = String(l.n).padStart(2, '0');
  });

  const count = u => lots.filter(l => u === 'all' || l.use === u).length;
  $('#cAll').textContent = count('all'); $('#cRes').textContent = count('Residencial');
  $('#cCom').textContent = count('Comercial'); $('#cInst').textContent = count('Institucional');
  $$('[data-count-lots]').forEach(el => el.dataset.count = lots.length);

  new IntersectionObserver((en, obs) => {
    if (en[0].isIntersecting) { svg.classList.add('is-drawn'); obs.disconnect(); setTimeout(() => lots.forEach(l => l.el.style.transitionDelay = ''), lots.length * 18 + 600); }
  }, { threshold: 0.25 }).observe(svg);

  // filtros por uso
  $$('.chip').forEach(chip => chip.addEventListener('click', () => applyFilter(chip.dataset.filter)));
  function applyFilter(f) {
    $$('.chip').forEach(c => c.classList.toggle('is-active', c.dataset.filter === f));
    lots.forEach(l => l.el.classList.toggle('is-dim', f !== 'all' && l.use !== f));
  }

  // tooltip
  const tip = $('#mapTip'), mapWrap = $('#mapWrap');
  const lotById = id => lots.find(l => l.id === id);
  lotG.addEventListener('pointerover', e => {
    const l = e.target.dataset && lotById(e.target.dataset.id); if (!l || e.pointerType !== 'mouse') return;
    tip.innerHTML = `<b>Quadra ${l.q} · Lote ${String(l.n).padStart(2, '0')}</b> · ${l.area} m² · ${l.use}`;
    tip.classList.add('is-on');
  });
  lotG.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = mapWrap.getBoundingClientRect();
    tip.style.left = (e.clientX - r.left + mapWrap.scrollLeft) + 'px';
    tip.style.top = (e.clientY - r.top) + 'px';
  });
  lotG.addEventListener('pointerout', () => tip.classList.remove('is-on'));

  // seleção
  const lotEmpty = $('#lotEmpty'), lotInfo = $('#lotInfo');
  let selected = null;
  function selectLot(l) {
    if (selected) selected.el.classList.remove('is-active');
    selected = l; l.el.classList.add('is-active');
    lotEmpty.hidden = true; lotInfo.hidden = false;
    lotInfo.style.animation = 'none'; void lotInfo.offsetWidth; lotInfo.style.animation = '';
    const st = $('#lotStatus');
    st.textContent = 'Lote ' + l.use.toLowerCase();
    st.style.setProperty('--c', `var(--use-${useKey(l.use)})`);
    $('#lotId').textContent = 'Lote ' + String(l.n).padStart(2, '0');
    $('#lotQuadra').textContent = 'Quadra ' + l.q;
    $('#lotArea').textContent = l.area + ' m²';
    $('#lotUse').textContent = l.use;
    if (innerWidth < 960) setTimeout(() => $('#lotCard').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' }), 60);
  }
  lotG.addEventListener('click', e => { const l = e.target.dataset && lotById(e.target.dataset.id); if (l) selectLot(l); });
  lotG.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const l = lotById(e.target.dataset.id); if (l) { e.preventDefault(); selectLot(l); } } });
  $('#lotInterest').addEventListener('click', () => {
    if (selected) $('#fLote').value = `Quadra ${selected.q} · Lote ${String(selected.n).padStart(2, '0')} (${selected.area} m²)`;
  });

  /* ---------------------------------------------------------
     Mapa interativo × planta do projeto (+ ampliação)
     --------------------------------------------------------- */
  const viewToggle = $('.viewtoggle'), planView = $('#planView'), filtersEl = $('.filters');
  function setView(v) {
    const plan = v === 'plan';
    viewToggle.classList.toggle('is-plan', plan);
    $$('button', viewToggle).forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === v)));
    mapWrap.hidden = plan; planView.hidden = !plan;
    filtersEl.classList.toggle('is-off', plan);
    tip.classList.remove('is-on');
  }
  $$('button', viewToggle).forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));

  const lightbox = $('#lightbox'), lbImg = $('#lightboxImg');
  let lbReturn = null;
  function openLightbox() {
    lbReturn = document.activeElement;
    lightbox.hidden = false; lightbox.classList.remove('is-zoom');
    document.body.style.overflow = 'hidden';
    if (lenis) lenis.stop();
    $('#lightboxClose').focus();
  }
  function closeLightbox() {
    lightbox.hidden = true;
    document.body.style.overflow = '';
    if (lenis) lenis.start();
    if (lbReturn) lbReturn.focus();
  }
  $('#planOpen').addEventListener('click', openLightbox);
  $('#lightboxClose').addEventListener('click', closeLightbox);
  lbImg.addEventListener('click', e => {
    e.stopPropagation();
    const zoom = !lightbox.classList.contains('is-zoom');
    const sc = $('#lightboxScroller'), r = lbImg.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    lightbox.classList.toggle('is-zoom', zoom);
    if (zoom) requestAnimationFrame(() => { sc.scrollLeft = fx * sc.scrollWidth - sc.clientWidth / 2; sc.scrollTop = fy * sc.scrollHeight - sc.clientHeight / 2; });
  });
  $('#lightboxScroller').addEventListener('click', e => { if (e.target === e.currentTarget) closeLightbox(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !lightbox.hidden) closeLightbox(); });

  /* ---------------------------------------------------------
     Quadro de áreas (barras animadas)
     --------------------------------------------------------- */
  const areasEl = $('#areasList');
  if (areasEl) {
    const nf = new Intl.NumberFormat('pt-BR');
    const pf = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    areasEl.innerHTML = DATA.AREAS.rows.map(r => `
      <li class="area${r.sub ? ' area--sub' : ''}">
        <span class="area__label">${r.label}</span>
        <span class="area__m2">${nf.format(r.m2)} m²</span>
        <span class="area__pct">${pf.format(r.pct)}%</span>
        <span class="area__bar"><i style="--w:${r.pct}%"></i></span>
      </li>`).join('');
    new IntersectionObserver((en, obs) => { if (en[0].isIntersecting) { areasEl.classList.add('is-in'); obs.disconnect(); } }, { threshold: 0.3 }).observe(areasEl);
  }

  /* ---------------------------------------------------------
     Reveal + contadores
     --------------------------------------------------------- */
  // pequeno escalonamento entre irmãos
  const groups = new Map();
  $$('.reveal').forEach(el => { const p = el.parentElement; const i = groups.get(p) || 0; el.style.setProperty('--d', (i * 0.08) + 's'); groups.set(p, i + 1); });
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
  }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
  onReady(() => $$('.reveal').forEach(el => io.observe(el)));

  const cio = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      cio.unobserve(en.target);
      const el = en.target, to = +el.dataset.count, suf = el.dataset.suffix || '';
      const t0 = performance.now(), dur = reduced ? 1 : 1800;
      const tick = now => {
        const t = clamp((now - t0) / dur);
        el.textContent = Math.round(to * easeOut(t)).toLocaleString('pt-BR') + suf;
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, { threshold: 0.6 });
  $$('[data-count]').forEach(el => cio.observe(el));

  /* ---------------------------------------------------------
     Cursor personalizado
     --------------------------------------------------------- */
  const cursor = $('#cursor'), cursorLabel = $('#cursorLabel');
  const cur = { x: -100, y: -100, tx: -100, ty: -100 };
  if (finePointer) {
    window.addEventListener('pointermove', e => { cur.tx = e.clientX; cur.ty = e.clientY; }, { passive: true });
    document.addEventListener('pointerover', e => {
      const t = e.target;
      if (t.closest('#flipbookEl')) { cursor.className = 'cursor is-label'; cursorLabel.textContent = 'Folheie'; }
      else if (t.closest('a, button, .chip, .lot, input, label')) { cursor.className = 'cursor is-hover'; }
      else cursor.className = 'cursor';
    });
    document.addEventListener('pointerleave', () => cursor.classList.add('is-hidden'));
  }

  /* ---------------------------------------------------------
     Formulário (demonstração, sem envio)
     --------------------------------------------------------- */
  const form = $('#form'), tel = $('#fTel');
  tel.addEventListener('input', () => {
    const d = tel.value.replace(/\D/g, '').slice(0, 11);
    tel.value = d.length > 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
      : d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
      : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d;
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const checks = [
      [$('#fNome'), v => v.trim().length > 1],
      [tel, v => v.replace(/\D/g, '').length >= 10],
      [$('#fEmail'), v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())],
    ];
    let ok = true;
    checks.forEach(([el, fn]) => { const good = fn(el.value); el.parentElement.classList.toggle('is-error', !good); if (!good && ok) { el.focus(); ok = false; } });
    if (!ok) return;
    $('#formOk').hidden = false;
  });
  form.addEventListener('input', e => e.target.parentElement.classList.remove('is-error'));

  /* ---------------------------------------------------------
     Loop principal: cada parte só roda quando está visível
     e só redesenha quando algo mudou
     --------------------------------------------------------- */
  let lastScrollY = -1;
  function frame(now) {
    if (lenis) lenis.raf(now);
    const y = window.scrollY;
    const scrolled = y !== lastScrollY;
    if (scrolled) { updateHeader(y); lastScrollY = y; }
    if (vis.has(seq)) updateSequence(y);
    if (scrolled || !lenis) {
      if (vis.has(manifesto)) updateManifesto();
      if (vis.has(hsec)) updateHorizontal(y);
      if (vis.has(band)) updateBand();
      if (vis.has(route.ownerSVGElement)) updateRoute();
    }
    if (vis.has(flip)) updateFlip(now);
    if (finePointer && (Math.abs(cur.tx - cur.x) > 0.1 || Math.abs(cur.ty - cur.y) > 0.1)) {
      cur.x = lerp(cur.x, cur.tx, 0.25); cur.y = lerp(cur.y, cur.ty, 0.25);
      cursor.style.transform = `translate3d(${cur.x.toFixed(1)}px, ${cur.y.toFixed(1)}px, 0)`;
    }
    requestAnimationFrame(frame);
  }

  let resizeT, lastW = innerWidth;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      // no celular, a barra de endereço muda a altura ao rolar: só refaz se a largura mudou ou a diferença for grande
      if (innerWidth === lastW && Math.abs(innerHeight - L.vh) < 120) return;
      lastW = innerWidth; bandCanvas._drawn = false; measure();
    }, 150);
  });
  window.addEventListener('orientationchange', () => setTimeout(() => { bandCanvas._drawn = false; measure(); }, 300));

  function boot() {
    initLenis();
    measure();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { bandCanvas._drawn = false; needsDraw = flipNeedsDraw = true; measure(); });
    window.addEventListener('load', measure);
    requestAnimationFrame(frame);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
