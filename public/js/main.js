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
  const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
     Masterplan (SVG gerado)
     --------------------------------------------------------- */
  const svg = $('#masterplan');
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, parent = svg) => { const el = document.createElementNS(NS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); parent.appendChild(el); return el; };

  // PRNG determinístico, para que o mapa seja sempre o mesmo
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const blocks = [
    { id: 'A', x: 60,  y: 58,  w: 360, h: 112, cols: 13, ppm: 720 },
    { id: 'B', x: 480, y: 58,  w: 460, h: 112, cols: 17, ppm: 760 },
    { id: 'C', x: 60,  y: 222, w: 360, h: 112, cols: 13, ppm: 690 },
    { id: 'D', x: 480, y: 222, w: 270, h: 112, cols: 10, ppm: 740 },
    { id: 'E', x: 60,  y: 386, w: 500, h: 112, cols: 18, ppm: 810 },
    { id: 'F', x: 620, y: 386, w: 320, h: 112, cols: 12, ppm: 860 },
  ];

  // Natureza e vias
  mk('path', { class: 'green', d: 'M0 560 C 120 530, 260 590, 420 556 S 700 520, 1000 560 V620 H0Z' });
  mk('path', { class: 'green-d', d: 'M0 590 C 160 570, 300 612, 520 590 S 820 572, 1000 596 V620 H0Z' });
  mk('rect', { class: 'green', x: 790, y: 222, width: 150, height: 112, rx: 14 });
  mk('ellipse', { class: 'water', cx: 865, cy: 284, rx: 52, ry: 30 });
  const streetG = mk('g', {});
  const streets = ['M30 196 H970', 'M30 360 H970', 'M30 524 H970', 'M450 30 V524', 'M590 360 V524', 'M770 196 V360', 'M30 30 V524', 'M970 30 V524', 'M30 30 H970'];
  streets.forEach(d => mk('path', { class: 'street', d, 'stroke-width': 26 }, streetG));
  streets.slice(0, 6).forEach(d => mk('path', { class: 'street-line', d }, streetG));
  for (let i = 0; i < 46; i++) {
    const x = 20 + i * 21.5 + rand() * 8, y = 566 + Math.sin(i * 0.9) * 14 + rand() * 10;
    mk('circle', { class: 'tree', cx: x.toFixed(1), cy: y.toFixed(1), r: (4 + rand() * 4).toFixed(1) });
  }
  mk('text', { class: 'label', x: 865, y: 246, 'text-anchor': 'middle' }).textContent = 'Clube';
  mk('text', { class: 'label', x: 500, y: 612, 'text-anchor': 'middle' }).textContent = 'Parque linear';
  mk('text', { class: 'label', x: 46, y: 22 }).textContent = 'Portaria ↓';

  const lots = [];
  const lotG = mk('g', {});
  blocks.forEach(b => {
    const lw = b.w / b.cols, half = b.h / 2;
    for (let row = 0; row < 2; row++) {
      for (let c = 0; c < b.cols; c++) {
        const num = row * b.cols + c + 1;
        const corner = c === 0 || c === b.cols - 1;
        const frente = +(lw * 0.5 * (corner ? 1.15 : 1)).toFixed(1);
        const fundo = 30;
        const area = Math.round(frente * fundo);
        const r = rand();
        const status = r < 0.62 ? 'disponivel' : r < 0.77 ? 'reservado' : 'vendido';
        const price = Math.round(area * (b.ppm + (corner ? 40 : 0) + (row === 0 ? 20 : 0)) / 1000) * 1000;
        const lot = {
          id: `${b.id}-${String(num).padStart(2, '0')}`, area, frente, fundo, status, price,
          sun: row === 0 ? 'Frente norte · sol da manhã' : 'Frente sul · sol da tarde',
          corner,
        };
        const el = mk('rect', {
          class: 'lot', x: (b.x + c * lw).toFixed(2), y: b.y + row * half, width: lw.toFixed(2), height: half, rx: 2,
          'data-status': status, 'data-id': lot.id, tabindex: status === 'vendido' ? -1 : 0, role: 'button',
          'aria-label': `Lote ${lot.id}, ${area} metros quadrados, ${statusLabel(status)}`,
        }, lotG);
        el.style.transitionDelay = `${(lots.length * 6)}ms`;
        lot.el = el;
        lots.push(lot);
      }
    }
    mk('text', { class: 'label', x: b.x, y: b.y - 8 }).textContent = 'Quadra ' + b.id;
  });

  function statusLabel(s) { return s === 'disponivel' ? 'Disponível' : s === 'reservado' ? 'Reservado' : 'Vendido'; }
  const counts = { all: lots.length, disponivel: 0, reservado: 0, vendido: 0 };
  lots.forEach(l => counts[l.status]++);
  $('#cAll').textContent = counts.all; $('#cDisp').textContent = counts.disponivel;
  $('#cRes').textContent = counts.reservado; $('#cVend').textContent = counts.vendido;
  const lotsStat = $('.stat__value[data-count="186"]'); if (lotsStat) lotsStat.dataset.count = lots.length;

  // desenha os lotes quando o mapa entra na tela
  new IntersectionObserver((en, obs) => {
    if (en[0].isIntersecting) { svg.classList.add('is-drawn'); obs.disconnect(); setTimeout(() => lots.forEach(l => l.el.style.transitionDelay = ''), lots.length * 6 + 600); }
  }, { threshold: 0.25 }).observe(svg);

  // filtros
  $$('.chip').forEach(chip => chip.addEventListener('click', () => applyFilter(chip.dataset.filter)));
  function applyFilter(f) {
    $$('.chip').forEach(c => c.classList.toggle('is-active', c.dataset.filter === f));
    lots.forEach(l => l.el.classList.toggle('is-dim', f !== 'all' && l.status !== f));
  }

  // tooltip
  const tip = $('#mapTip'), mapWrap = $('#mapWrap');
  const lotById = id => lots.find(l => l.id === id);
  lotG.addEventListener('pointerover', e => {
    const l = e.target.dataset && lotById(e.target.dataset.id); if (!l || e.pointerType !== 'mouse') return;
    tip.innerHTML = `<b>${l.id}</b> · ${l.area} m² · ${l.status === 'vendido' ? 'Vendido' : brl.format(l.price)}`;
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
  const simE = $('#simEntrada'), simP = $('#simPrazo');
  let selected = null;
  function selectLot(l) {
    if (selected) selected.el.classList.remove('is-active');
    selected = l; l.el.classList.add('is-active');
    lotEmpty.hidden = true; lotInfo.hidden = false;
    lotInfo.style.animation = 'none'; void lotInfo.offsetWidth; lotInfo.style.animation = '';
    const st = $('#lotStatus');
    st.textContent = statusLabel(l.status) + (l.corner ? ' · esquina' : '');
    st.style.setProperty('--c', `var(--st-${l.status === 'disponivel' ? 'disp' : l.status === 'reservado' ? 'res' : 'vend'})`);
    $('#lotId').textContent = 'Lote ' + l.id;
    $('#lotArea').textContent = l.area + ' m²';
    $('#lotDims').textContent = `${String(l.frente).replace('.', ',')} × ${l.fundo} m`;
    $('#lotSun').textContent = l.sun;
    $('#lotPrice').textContent = l.status === 'vendido' ? '—' : brl.format(l.price);
    const btn = $('#lotInterest');
    btn.textContent = l.status === 'vendido' ? 'Ver lotes disponíveis' : 'Tenho interesse neste lote';
    $('.sim').hidden = l.status === 'vendido';
    updateSim();
    if (innerWidth < 960) setTimeout(() => $('#lotCard').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' }), 60);
  }
  lotG.addEventListener('click', e => { const l = e.target.dataset && lotById(e.target.dataset.id); if (l) selectLot(l); });
  lotG.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const l = lotById(e.target.dataset.id); if (l) { e.preventDefault(); selectLot(l); } } });
  $('#lotInterest').addEventListener('click', e => {
    if (!selected) return;
    if (selected.status === 'vendido') { e.preventDefault(); e.stopPropagation(); applyFilter('disponivel'); return; }
    $('#fLote').value = 'Lote ' + selected.id;
  });

  function fillRange(input) { const p = (input.value - input.min) / (input.max - input.min) * 100; input.style.setProperty('--fill', p + '%'); }
  function updateSim() {
    fillRange(simE); fillRange(simP);
    $('#simEntradaV').textContent = simE.value + '%';
    $('#simPrazoV').textContent = simP.value + ' meses';
    if (!selected) return;
    const i = 0.0069, n = +simP.value;
    const financ = selected.price * (1 - simE.value / 100);
    const pmt = financ * i / (1 - Math.pow(1 + i, -n));
    $('#simParcela').textContent = brl2.format(pmt);
  }
  simE.addEventListener('input', updateSim); simP.addEventListener('input', updateSim);
  updateSim();

  /* ---------------------------------------------------------
     Empreendimentos (cards fictícios com planta gerada em SVG)
     --------------------------------------------------------- */
  const DEVS = [
    { name: 'Vila Aurora',          loc: 'Campo Verde · SP',  status: 'Lançamento',       c: 'var(--sage-d)', live: true, lots: 120, area: '300–480', price: 'R$ 189 mil', seed: 11, angle: -8,  water: false },
    { name: 'Jardim das Paineiras', loc: 'Lagoa Clara · MG',  status: 'Em obras',         c: 'var(--st-res)', lots: 210, area: '360–700', price: 'R$ 235 mil', seed: 23, angle: 6,   water: true },
    { name: 'Recanto do Vale',      loc: 'Serra Azul · SP',   status: 'Últimas unidades', c: 'var(--clay)',   lots: 64,  area: '1.000–2.500', price: 'R$ 410 mil', seed: 37, angle: -14, water: true, big: true },
    { name: 'Mirante dos Ipês',     loc: 'Pedra Alta · PR',   status: '100% vendido',     c: 'var(--st-vend)', sold: true, lots: 148, area: '450–800', price: null, seed: 41, angle: 12, water: false },
    { name: 'Parque das Águas',     loc: 'Porto Sereno · SC', status: 'Em breve',         c: 'var(--sky)',    lots: 260, area: '300–520', price: 'Cadastre-se', seed: 53, angle: 0, water: true },
    { name: 'Bosque Lume',          loc: 'Vale do Sol · GO',  status: 'Em obras',         c: 'var(--st-res)', lots: 176, area: '360–600', price: 'R$ 212 mil', seed: 67, angle: -4, water: false },
  ];

  function planSVG(d) {
    let s = d.seed * 9973;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const parts = [];
    // área verde orgânica
    const gy = 170 + rnd() * 40;
    parts.push(`<path class="pl-green" d="M-10 ${gy} C 80 ${gy - 40}, 160 ${gy + 30}, 260 ${gy - 10} S 380 ${gy - 30}, 420 ${gy}  V280 H-10Z"/>`);
    if (d.water) parts.push(`<ellipse class="pl-water" cx="${(250 + rnd() * 90).toFixed(0)}" cy="${(gy + 40).toFixed(0)}" rx="${(40 + rnd() * 20).toFixed(0)}" ry="18"/>`);
    // via principal curva
    const ry = 70 + rnd() * 50;
    parts.push(`<path class="pl-road" stroke-width="12" d="M-20 ${ry.toFixed(0)} C 90 ${(ry - 30).toFixed(0)}, 210 ${(ry + 40).toFixed(0)}, 420 ${(ry - 10).toFixed(0)}"/>`);
    // quadras de lotes, giradas
    const cols = d.big ? 6 : 11, rows = d.big ? 2 : 3;
    const lw = d.big ? 34 : 17, lh = d.big ? 30 : 20, gap = 2;
    let lots = '';
    for (let q = 0; q < rows; q++) {
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < cols; c++) {
          const x = 70 + c * (lw + gap) + (q % 2) * (d.big ? 20 : 10);
          const y = 12 + q * (lh * 2 + 16) + r * (lh + gap);
          const k = rnd();
          const cls = d.sold ? 'pl' : k < 0.6 ? 'pl on' : k < 0.78 ? 'pl res' : 'pl';
          lots += `<rect class="${cls}" x="${x}" y="${y}" width="${lw}" height="${lh}" rx="1.5" style="transition-delay:${((c + q * 3) * 22)}ms"/>`;
        }
      }
    }
    parts.push(`<g transform="rotate(${d.angle} 200 110) translate(0 18)">${lots}</g>`);
    for (let i = 0; i < 16; i++) parts.push(`<circle class="pl-tree" cx="${(rnd() * 400).toFixed(0)}" cy="${(gy + 20 + rnd() * 60).toFixed(0)}" r="${(3 + rnd() * 4).toFixed(1)}"/>`);
    parts.push(`<g class="pl-north" transform="translate(372 28)"><circle r="11"/><path d="M0 -7 L3 4 L0 2 L-3 4Z" fill="currentColor"/><text x="-3" y="-14">N</text></g>`);
    return `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${parts.join('')}</svg>`;
  }

  const devGrid = $('#devGrid');
  devGrid.innerHTML = DEVS.map(d => `
    <article class="dev reveal${d.sold ? ' is-sold' : ''}">
      <div class="dev__media">${planSVG(d)}<span class="dev__badge${d.live ? ' is-live' : ''}" style="--c:${d.c}">${d.status}</span></div>
      <div class="dev__body">
        <p class="dev__loc">${d.loc}</p>
        <h3>${d.name}</h3>
        <ul class="dev__facts"><li><b>${d.lots}</b> lotes</li><li><b>${d.area}</b> m²</li></ul>
        <div class="dev__foot">
          <span>${d.sold ? 'Empreendimento<b>entregue</b>' : d.price === 'Cadastre-se' ? 'Lista de espera<b>aberta</b>' : `a partir de<b>${d.price}</b>`}</span>
          <a href="#contato" class="dev__link" data-dev="${d.name}" aria-label="Quero saber mais sobre ${d.name}"><span aria-hidden="true">→</span></a>
        </div>
      </div>
    </article>`).join('');

  devGrid.addEventListener('click', e => {
    const a = e.target.closest('.dev__link');
    if (a) $('#fLote').value = 'Empreendimento ' + a.dataset.dev;
  });

  // inclinação 3D seguindo o mouse
  if (finePointer && !reduced) {
    $$('.dev', devGrid).forEach(card => {
      card.addEventListener('pointerenter', () => { card.style.transitionDelay = '0s'; });
      card.addEventListener('pointermove', e => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 8).toFixed(2) + 'deg');
        card.style.setProperty('--rx', ((0.5 - (e.clientY - r.top) / r.height) * 6).toFixed(2) + 'deg');
      });
      card.addEventListener('pointerleave', () => { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });
    });
  }

  // indicadores do carrossel no celular
  const devDots = $('#devDots');
  devDots.innerHTML = '<i></i>'.repeat(DEVS.length);
  const dots = $$('i', devDots);
  const updateDots = () => {
    const cards = devGrid.children; if (!cards.length) return;
    const step = cards[1] ? cards[1].offsetLeft - cards[0].offsetLeft : 1;
    const i = clamp(Math.round(devGrid.scrollLeft / step), 0, DEVS.length - 1);
    dots.forEach((d, k) => d.classList.toggle('is-on', k === i));
  };
  devGrid.addEventListener('scroll', updateDots, { passive: true });
  updateDots();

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
