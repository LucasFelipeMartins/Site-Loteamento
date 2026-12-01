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
     Frames: carregamento progressivo (grosso → fino)
     --------------------------------------------------------- */
  const FRAME_COUNT = 192;
  const frameSrc = i => `/frames/frame_${String(i + 1).padStart(4, '0')}.webp`;
  const frames = new Array(FRAME_COUNT).fill(null);   // HTMLImageElement quando carregado
  const loaded = new Uint8Array(FRAME_COUNT);

  function loadOrder() {
    const order = [], seen = new Set();
    for (const step of [32, 16, 8, 4, 2, 1]) {
      for (let i = 0; i < FRAME_COUNT; i += step) if (!seen.has(i)) { seen.add(i); order.push(i); }
    }
    if (!seen.has(FRAME_COUNT - 1)) order.splice(1, 0, FRAME_COUNT - 1);
    return order;
  }

  // Retorna o frame carregado mais próximo do índice pedido
  function nearestFrame(idx) {
    idx = Math.round(clamp(idx, 0, FRAME_COUNT - 1));
    if (loaded[idx]) return frames[idx];
    for (let d = 1; d < FRAME_COUNT; d++) {
      if (idx - d >= 0 && loaded[idx - d]) return frames[idx - d];
      if (idx + d < FRAME_COUNT && loaded[idx + d]) return frames[idx + d];
    }
    return null;
  }

  const loader = $('#loader'), loaderBar = $('#loaderBar'), loaderPct = $('#loaderPct');
  const FIRST_PASS = 48; // libera o site quando ~1/4 dos frames (bem distribuídos) carregaram
  let loadedCount = 0, siteReady = false;
  const readyCallbacks = [];
  const onReady = fn => siteReady ? fn() : readyCallbacks.push(fn);

  function revealSite() {
    if (siteReady) return;
    siteReady = true;
    loader.classList.add('is-done');
    document.body.classList.remove('is-loading');
    readyCallbacks.forEach(fn => fn());
  }

  function startLoading() {
    const order = loadOrder();
    let cursor = 0;
    const CONCURRENCY = 6;
    const next = () => {
      if (cursor >= order.length) return;
      const i = order[cursor++];
      const img = new Image();
      img.decoding = 'async';
      img.src = frameSrc(i);
      const done = ok => {
        if (ok) { frames[i] = img; loaded[i] = 1; }
        loadedCount++;
        const pct = Math.round(clamp(loadedCount / FIRST_PASS) * 100);
        loaderBar.style.width = pct + '%';
        loaderPct.textContent = pct + '%';
        if (loadedCount >= FIRST_PASS) revealSite();
        needsDraw = true; flipNeedsDraw = true;
        next();
      };
      (img.decode ? img.decode() : new Promise((r, j) => { img.onload = r; img.onerror = j; }))
        .then(() => done(true), () => done(false));
    };
    for (let k = 0; k < CONCURRENCY; k++) next();
  }
  startLoading();
  setTimeout(revealSite, 7000); // rede lenta: não segura o usuário para sempre

  /* ---------------------------------------------------------
     Canvas helper (cover fit, DPR)
     --------------------------------------------------------- */
  function sizeCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; return true; }
    return false;
  }
  function drawCover(ctx, img) {
    if (!img) return;
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const s = Math.max(cw / iw, ch / ih);
    const w = iw * s, h = ih * s;
    ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
  }

  /* ---------------------------------------------------------
     Smooth scroll (Lenis) + âncoras
     --------------------------------------------------------- */
  let lenis = null;
  function initLenis() {
    if (reduced || !window.Lenis) return;
    lenis = new window.Lenis({ lerp: 0.085, smoothWheel: true, wheelMultiplier: 0.9 });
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
     Layout cache
     --------------------------------------------------------- */
  const seq = $('#sequence'), seqCanvas = $('#seqCanvas'), seqCtx = seqCanvas.getContext('2d');
  const chapters = $$('.chapter').map(el => {
    const [a, b] = el.dataset.range.split(',').map(Number);
    return { el, a, b };
  });
  const seqProgress = $('#seqProgress'), seqFrameEl = $('#seqFrame'), heroVeil = $('#heroVeil');
  $('#seqTotal').textContent = FRAME_COUNT;

  const hsec = $('#diferenciais'), hTrack = $('#hTrack');
  const manifesto = $('#manifesto');
  const band = $('.band'), bandImg = $('#bandImg');
  const route = $('#route');
  const L = { vh: innerHeight, seqTop: 0, seqH: 1, hTop: 0, hH: 1, hOver: 0 };

  function measure() {
    L.vh = innerHeight;
    const y = window.scrollY;
    // altura do scroll horizontal proporcional ao conteúdo
    L.hOver = Math.max(0, hTrack.scrollWidth - innerWidth);
    hsec.style.height = (L.vh + L.hOver * 1.1) + 'px';
    const sr = seq.getBoundingClientRect(); L.seqTop = sr.top + y; L.seqH = sr.height;
    const hr = hsec.getBoundingClientRect(); L.hTop = hr.top + y; L.hH = hr.height;
    if (sizeCanvas(seqCanvas)) needsDraw = true;
    if (sizeCanvas(flipCanvas)) flipNeedsDraw = true;
    if (route && route.getTotalLength) { const len = route.getTotalLength(); route.style.strokeDasharray = len; route.dataset.len = len; }
  }

  /* ---------------------------------------------------------
     Hero: frame sequence por scroll + parallax do mouse
     --------------------------------------------------------- */
  let seqTarget = 0, seqCurrent = 0, seqDrawn = -1, needsDraw = true;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  if (finePointer) {
    window.addEventListener('pointermove', e => {
      mouse.tx = (e.clientX / innerWidth - 0.5) * 2;
      mouse.ty = (e.clientY / innerHeight - 0.5) * 2;
    }, { passive: true });
  }

  function updateSequence(y) {
    const p = clamp((y - L.seqTop) / Math.max(1, L.seqH - L.vh));
    seqTarget = p * (FRAME_COUNT - 1);
    seqCurrent = reduced ? seqTarget : lerp(seqCurrent, seqTarget, 0.18);
    if (Math.abs(seqCurrent - seqTarget) < 0.01) seqCurrent = seqTarget;
    const idx = Math.round(seqCurrent);

    if (idx !== seqDrawn || needsDraw) {
      const img = nearestFrame(idx);
      if (img) { drawCover(seqCtx, img); seqDrawn = idx; needsDraw = false; }
      seqFrameEl.textContent = pad3(idx + 1);
    }
    seqProgress.style.transform = `scaleX(${p})`;

    // leve zoom-out ao longo da sequência + parallax do mouse
    mouse.x = lerp(mouse.x, mouse.tx, 0.06); mouse.y = lerp(mouse.y, mouse.ty, 0.06);
    const scale = 1.12 - p * 0.08;
    seqCanvas.style.transform = `translate3d(${-mouse.x * 14}px, ${-mouse.y * 10}px, 0) scale(${scale})`;

    // capítulos de texto
    for (const c of chapters) {
      const span = c.b - c.a, fade = span * 0.28;
      let o;
      if (c.a <= 0 && p <= c.a + fade) o = 1;
      else if (p < c.a || p > c.b) o = 0;
      else if (p < c.a + fade) o = (p - c.a) / fade;
      else if (c.b >= 1) o = 1;
      else if (p > c.b - fade) o = (c.b - p) / fade;
      else o = 1;
      o = easeOut(clamp(o));
      c.el.style.opacity = o.toFixed(3);
      c.el.style.setProperty('--y', ((1 - o) * (p < (c.a + c.b) / 2 ? 30 : -30)).toFixed(1) + 'px');
      c.el.classList.toggle('is-on', o > 0.5);
      if (c === chapters[0]) heroVeil.style.opacity = o.toFixed(3);
    }
  }

  /* ---------------------------------------------------------
     Manifesto: palavras acendem com o scroll
     --------------------------------------------------------- */
  const words = [];
  manifesto.innerHTML = manifesto.textContent.trim().split(/\s+/).map(w => `<span class="w">${w}</span>`).join(' ');
  words.push(...$$('.w', manifesto));
  let litCount = -1;
  function updateManifesto() {
    const r = manifesto.getBoundingClientRect();
    if (r.bottom < -L.vh || r.top > L.vh * 2) return;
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
    hx = reduced ? target : lerp(hx, target, 0.14);
    hTrack.style.transform = `translate3d(${hx.toFixed(2)}px,0,0)`;
  }

  /* ---------------------------------------------------------
     Faixa com imagem (parallax) + rota do mapa
     --------------------------------------------------------- */
  bandImg.style.backgroundImage = `url(${frameSrc(150)})`;
  function updateBand() {
    const r = band.getBoundingClientRect();
    if (r.bottom < 0 || r.top > L.vh) return;
    const p = (r.top + r.height / 2 - L.vh / 2) / L.vh;
    bandImg.style.transform = `translate3d(0, ${(p * -60).toFixed(1)}px, 0) scale(1.05)`;
  }
  function updateRoute() {
    if (!route.dataset.len) return;
    const r = route.ownerSVGElement.getBoundingClientRect();
    if (r.bottom < 0 || r.top > L.vh) return;
    const p = clamp((L.vh - r.top) / (L.vh * 0.8));
    route.style.strokeDashoffset = (route.dataset.len * (1 - p)).toFixed(1);
  }

  /* ---------------------------------------------------------
     Flipbook (mouse / toque)
     --------------------------------------------------------- */
  const flip = $('#flipbookEl'), flipPage = $('.flipbook__page', flip);
  const flipCanvas = $('#flipCanvas'), flipCtx = flipCanvas.getContext('2d');
  const flipSheen = $('#flipSheen'), flipFrameEl = $('#flipFrame'), flipStageEl = $('#flipStage');
  const ticksEl = $('#flipTicks');
  const TICKS = innerWidth < 600 ? 32 : 48;
  ticksEl.innerHTML = '<i></i>'.repeat(TICKS);
  const ticks = $$('i', ticksEl);
  const stages = ['Fundação', 'Estrutura', 'Vedação', 'Fachada', 'Entrega'];
  let flipTarget = 0, flipCurrent = 0, flipDrawn = -1, flipNeedsDraw = true, lastSheen = 0, flipTouched = false;
  let riffle = null;

  function setFlipFromRatio(r) { flipTarget = clamp(r) * (FRAME_COUNT - 1); }

  flip.addEventListener('pointermove', e => {
    const rect = flipPage.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width, ry = (e.clientY - rect.top) / rect.height;
    if (e.pointerType === 'mouse') {
      flipTouched = true; riffle = null;
      setFlipFromRatio(rx);
      flipPage.style.setProperty('--ry', ((rx - 0.5) * 10).toFixed(2) + 'deg');
      flipPage.style.setProperty('--rx', ((0.5 - ry) * 6).toFixed(2) + 'deg');
    } else if (drag) {
      const dx = e.clientX - drag.x;
      flipTarget = clamp(drag.start + (dx / rect.width) * (FRAME_COUNT - 1), 0, FRAME_COUNT - 1);
      flipPage.style.setProperty('--ry', clamp(dx / rect.width * 14, -10, 10).toFixed(2) + 'deg');
    }
  });
  let drag = null;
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
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { flipTarget = clamp(flipTarget + step, 0, FRAME_COUNT - 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { flipTarget = clamp(flipTarget - step, 0, FRAME_COUNT - 1); e.preventDefault(); }
    if (e.key === 'Home') flipTarget = 0;
    if (e.key === 'End') flipTarget = FRAME_COUNT - 1;
    flipTouched = true; riffle = null;
  });

  // "Folheada" automática na primeira vez que o caderno aparece
  if (!reduced) {
    new IntersectionObserver((entries, obs) => {
      if (entries[0].isIntersecting) {
        obs.disconnect();
        onReady(() => setTimeout(() => { if (!flipTouched) riffle = { t0: performance.now(), dur: 2600 }; }, 350));
      }
    }, { threshold: 0.55 }).observe(flip);
  }

  function updateFlip(now) {
    const r = flip.getBoundingClientRect();
    if (r.bottom < -100 || r.top > L.vh + 100) return;
    if (riffle) {
      const t = clamp((now - riffle.t0) / riffle.dur);
      // vai até o fim e volta para ~60%
      const v = t < 0.7 ? easeOut(t / 0.7) : 1 - easeOut((t - 0.7) / 0.3) * 0.4;
      flipTarget = v * (FRAME_COUNT - 1);
      if (t >= 1) riffle = null;
    }
    const prev = Math.round(flipCurrent);
    flipCurrent = lerp(flipCurrent, flipTarget, riffle ? 0.5 : 0.22);
    if (Math.abs(flipCurrent - flipTarget) < 0.01) flipCurrent = flipTarget;
    const idx = Math.round(flipCurrent);
    if (idx !== flipDrawn || flipNeedsDraw) {
      const img = nearestFrame(idx);
      if (img) { drawCover(flipCtx, img); flipDrawn = idx; flipNeedsDraw = false; }
      flipFrameEl.textContent = pad3(idx + 1);
      flipStageEl.textContent = stages[Math.min(stages.length - 1, Math.floor(idx / FRAME_COUNT * stages.length))];
      flip.setAttribute('aria-valuenow', idx + 1);
      const tIdx = Math.round(idx / (FRAME_COUNT - 1) * (TICKS - 1));
      ticks.forEach((tk, i) => { tk.classList.toggle('is-past', i < tIdx); tk.classList.toggle('is-now', i === tIdx); });
      if (idx !== prev && now - lastSheen > 110) {
        lastSheen = now;
        flipSheen.classList.remove('is-flip', 'rev');
        void flipSheen.offsetWidth;
        flipSheen.classList.add('is-flip');
        if (idx < prev) flipSheen.classList.add('rev');
      }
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
     Loop principal
     --------------------------------------------------------- */
  function frame(now) {
    if (lenis) lenis.raf(now);
    const y = window.scrollY;
    updateHeader(y);
    updateSequence(y);
    updateManifesto();
    updateHorizontal(y);
    updateFlip(now);
    updateBand();
    updateRoute();
    if (finePointer) {
      cur.x = lerp(cur.x, cur.tx, 0.22); cur.y = lerp(cur.y, cur.ty, 0.22);
      cursor.style.transform = `translate3d(${cur.x}px, ${cur.y}px, 0)`;
    }
    requestAnimationFrame(frame);
  }

  let resizeT;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(measure, 120); });
  window.addEventListener('orientationchange', () => setTimeout(measure, 300));

  function boot() {
    initLenis();
    measure();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    window.addEventListener('load', measure);
    requestAnimationFrame(frame);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
