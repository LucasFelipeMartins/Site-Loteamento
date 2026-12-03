/* ===========================================================
   Reserva Serena — cena procedural
   Uma maquete do loteamento desenhada em tempo real no <canvas>,
   a partir da implantação em js/data.js:
   topografia → traçado das ruas → lotes → paisagismo → construções.
   Nítida em qualquer resolução e sem nenhum arquivo para baixar.

   API:  SerenaScene.render(ctx, p, opts)
         p    = progresso 0..1 da "obra"
         opts = { camera: 'hero' | 'flip' | 'band', dpr }
   =========================================================== */
(function () {
  'use strict';

  const DATA = window.SerenaData;
  const WW = 1000, WH = 620;

  /* ---------- utilidades ---------- */
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeBack = t => { if (t <= 0) return 0; if (t >= 1) return 1; const c = 1.6, x = t - 1; return 1 + (c + 1) * x * x * x + c * x * x; };
  const rng = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  const rgb = (c, k = 1, a = 1) => `rgba(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)},${a})`;
  const polyLen = pts => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };

  const C = {
    bg: [246, 243, 237],
    grid: [95, 111, 88],
    contour: [140, 162, 176],
    ink: [42, 41, 37],
    slabTop: [241, 236, 227],
    slabSide: [222, 214, 200],
    street: [226, 219, 206],
    sidewalk: [236, 231, 222],
    soil: [234, 227, 213],
    garden: [220, 228, 208],
    green: [214, 224, 203],
    praca: [205, 218, 194],
    path: [236, 228, 212],
    water: [190, 211, 219],
    bike: [196, 148, 120],
    track: [214, 186, 150],
    trunk: [160, 146, 126],
    foundation: [214, 207, 194],
    glass: [118, 138, 148],
  };
  const WALLS = [[250, 248, 243], [244, 239, 230], [236, 231, 222]];
  const ROOFS = [[201, 165, 138], [190, 154, 128], [184, 191, 178], [214, 200, 178]];
  const TREES = [[169, 184, 159], [183, 196, 172], [159, 176, 150], [176, 190, 160]];

  // luz do sol (vinda do noroeste, alta)
  const L = (() => { const v = [-0.5, -0.65, 0.85]; const m = Math.hypot(...v); return v.map(x => x / m); })();

  /* ---------- mundo ---------- */
  const world = (() => {
    const r = rng(20261);
    const W = { streets: [], lots: [], houses: [], trees: [], contours: [], labels: [], crosswalks: [] };

    DATA.streets.forEach((s, i) => W.streets.push({ ...s, t0: 0.09 + i * 0.03 }));

    // lotes e construções
    DATA.lots.forEach((l, i) => {
      const lot = { x: l.x + 0.9, y: l.y + 0.9, w: l.w - 1.8, h: l.h - 1.8, t0: 0.27 + (l.q - 1) * 0.02 + (i % 10) * 0.004 };
      W.lots.push(lot);
      const front = l.front;
      let b;
      if (l.use === 'Residencial') {
        const fw = lot.w * (0.66 + r() * 0.1), fd = lot.h * (0.36 + r() * 0.1);
        const tall = r() < 0.35;
        b = { fw, fd, hw: tall ? 21 + r() * 2 : 12 + r() * 3, hr: 8 + r() * 3, tall, roofType: 'gable',
          wall: WALLS[(r() * WALLS.length) | 0], roof: ROOFS[(r() * ROOFS.length) | 0] };
      } else if (l.use === 'Comercial') {
        b = { fw: lot.w * 0.86, fd: lot.h * 0.52, hw: 24, hr: 0, tall: true, roofType: 'flat', wall: [246, 240, 230], roof: [214, 206, 194] };
      } else {
        b = { fw: lot.w * 0.86, fd: lot.h * 0.62, hw: 17, hr: 0, tall: false, roofType: 'flat', wall: [238, 242, 243], roof: [200, 210, 214] };
      }
      const fx = lot.x + (lot.w - b.fw) / 2;
      const fy = front === 'N' ? lot.y + 9 : lot.y + lot.h - 9 - b.fd;
      const h = { type: 'house', ...b, x0: fx, y0: fy, x1: fx + b.fw, y1: fy + b.fd, cx: fx + b.fw / 2, cy: fy + b.fd / 2,
        t0: 0.56 + ((l.x - 250) / 540) * 0.26 + r() * 0.04, dur: 0.09 };
      lot.house = h;
      W.houses.push(h);
    });

    // pontos de ônibus (abrigo pequeno)
    DATA.busStops.forEach(b => W.houses.push({ type: 'house', roofType: 'flat', x0: b.x - 9, y0: b.y - 3.5, x1: b.x + 9, y1: b.y + 3.5, cx: b.x, cy: b.y,
      hw: 9, hr: 0, wall: [232, 236, 238], roof: [120, 140, 150], t0: 0.62, dur: 0.06, small: true }));

    DATA.quadras.forEach(q => W.labels.push({ x: q.x0, y: q.y0 - 7, text: 'QUADRA ' + q.q }));
    W.labels.push({ x: 60, y: 226, text: 'PRAÇA' });

    // faixas de pedestre na boca de cada rua transversal
    DATA.streets.filter(s => s.cross).forEach(s => {
      for (const yy of [s.y1 + DATA.HW + 3, s.y2 - DATA.HW - 9]) W.crosswalks.push({ x: s.x1, y: yy });
    });

    // árvores
    const lotsIn = (x, y, m) => DATA.lots.some(l => x > l.x - m && x < l.x + l.w + m && y > l.y - m && y < l.y + l.h + m);
    const onStreet = (x, y, m) => DATA.streets.some(s => {
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len2 = dx * dx + dy * dy;
      const t = clamp(((x - s.x1) * dx + (y - s.y1) * dy) / len2);
      return Math.hypot(x - (s.x1 + dx * t), y - (s.y1 + dy * t)) < s.hw + m;
    });
    const inside = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    const nearStream = (x, y, m) => DATA.stream.some((q, i) => i > 0 && (() => {
      const a = DATA.stream[i - 1], dx = q[0] - a[0], dy = q[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy));
      return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t)) < m;
    })());
    const ok = (x, y) => inside(x, y, DATA.site) && !lotsIn(x, y, 1) && !onStreet(x, y, -3) && !nearStream(x, y, 9);
    const addTree = (x, y, big, t0) => W.trees.push({ type: 'tree', cx: x, cy: y, r: (big ? 7 : 5) + r() * 3, h: (big ? 15 : 10) + r() * 6, col: TREES[(r() * TREES.length) | 0], t0 });

    // calçadas
    DATA.streets.forEach(s => {
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), nx = -(s.y2 - s.y1) / len, ny = (s.x2 - s.x1) / len;
      for (let d = 20; d < len; d += 44) for (const side of [-1, 1]) {
        const x = s.x1 + (s.x2 - s.x1) * d / len + nx * (s.hw - 3) * side, y = s.y1 + (s.y2 - s.y1) * d / len + ny * (s.hw - 3) * side;
        if (ok(x, y) && !W.trees.some(t => Math.hypot(t.cx - x, t.cy - y) < 14)) addTree(x, y, false, 0.43 + (d / len) * 0.08 + r() * 0.03);
      }
    });
    // áreas verdes e praça (amostragem em grade com variação)
    for (let y = 30; y < 615; y += 26) for (let x = 30; x < 980; x += 26) {
      const jx = x + (r() - 0.5) * 18, jy = y + (r() - 0.5) * 18;
      const inPraca = inside(jx, jy, DATA.praca);
      if (!ok(jx, jy) || inside(jx, jy, DATA.pista) && !inPraca && r() < 0.55) continue;
      if (inPraca && Math.hypot(jx - 122, jy - 334) < 62) continue; // clareira da praça
      if (r() < (inPraca ? 0.5 : 0.42)) addTree(jx, jy, true, 0.45 + r() * 0.12);
    }

    // curvas de nível
    for (let i = 0; i < 8; i++) {
      const pts = [], R = 70 + i * 52;
      for (let k = 0; k <= 80; k++) {
        const a = k / 80 * Math.PI * 2;
        const rr = R * (1 + 0.13 * Math.sin(3 * a + i * 0.7) + 0.06 * Math.sin(5 * a + i * 1.9));
        pts.push([480 + Math.cos(a) * rr * 1.45, 310 + Math.sin(a) * rr]);
      }
      W.contours.push({ pts, t0: 0.01 + i * 0.016, len: polyLen(pts) });
    }

    W.streamLen = polyLen(DATA.stream);
    W.objects = [...W.houses, ...W.trees];
    return W;
  })();

  /* ---------- câmera ---------- */
  function camera(p, cw, ch, mode) {
    const portrait = ch > cw * 1.1;
    const th0 = portrait ? Math.PI / 2 : 0;
    if (mode === 'band') {
      return fit({ theta: th0 - 0.95, phi: 0.56, fx: 470, fy: 330, zoom: portrait ? 2.6 : 2.1, oyK: 0.5 }, cw, ch, portrait, 1);
    }
    const tilt = smooth(0.3, 0.66, p);
    const cam = {
      theta: th0 - smooth(0.22, 1, p) * 0.78,
      phi: lerp(Math.PI / 2, 0.6, tilt),
      fx: lerp(500, 500, smooth(0.62, 1, p)),
      fy: lerp(318, 330, smooth(0.62, 1, p)),
      zoom: lerp(mode === 'flip' ? 1 : 1.04, mode === 'flip' ? 1.4 : 1.6, smooth(0.6, 1, p)) * lerp(1.06, 1, smooth(0, 0.3, p)),
      oyK: mode === 'flip' ? 0.52 : (portrait ? 0.56 : 0.57),
    };
    return fit(cam, cw, ch, portrait, tilt);
  }
  function fit(cam, cw, ch, portrait, tilt) {
    const ct = Math.abs(Math.cos(cam.theta)), st = Math.abs(Math.sin(cam.theta));
    const uExt = WW * ct + WH * st + 60, vExt = WW * st + WH * ct + 60;
    const planFit = Math.min(cw * 0.9 / uExt, ch * 0.74 / vExt);
    const isoFit = Math.min(cw * 0.96 / uExt, ch * 0.8 / (vExt * Math.sin(cam.phi) + 40)) * (portrait ? 1.6 : 1.06);
    cam.scale = lerp(planFit, isoFit, tilt) * cam.zoom;
    cam.ox = cw / 2; cam.oy = ch * cam.oyK;
    return cam;
  }

  /* ---------- render ---------- */
  function render(ctx, p, opts = {}) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const dpr = opts.dpr || 1;
    const cam = camera(p, cw, ch, opts.camera || 'hero');
    const ct = Math.cos(cam.theta), st = Math.sin(cam.theta), sp = Math.sin(cam.phi), cp = Math.cos(cam.phi);
    const S = cam.scale, ox = cam.ox, oy = cam.oy, fx = cam.fx, fy = cam.fy;
    const px = (x, y) => ox + ((x - fx) * ct - (y - fy) * st) * S;
    const py = (x, y, z) => oy + (((x - fx) * st + (y - fy) * ct) * sp - z * cp) * S;
    const depth = (x, y) => (x - fx) * st + (y - fy) * ct;
    const D = [st * cp, ct * cp, sp]; // direção da câmera (mundo)
    const showZ = cp > 0.03;
    const tilt = clamp((Math.PI / 2 - cam.phi) / (Math.PI / 2 - 0.6));

    const path = (pts, close = true) => { ctx.beginPath(); for (let i = 0; i < pts.length; i++) { const q = pts[i]; const X = px(q[0], q[1]), Y = py(q[0], q[1], q[2] || 0); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } if (close) ctx.closePath(); };
    const fillPoly = (pts, color) => { path(pts); ctx.fillStyle = color; ctx.fill(); };
    const strokeLine = (pts, color, width, close = false, dash) => { path(pts, close); ctx.strokeStyle = color; ctx.lineWidth = width; if (dash) ctx.setLineDash(dash); ctx.stroke(); if (dash) ctx.setLineDash([]); };

    ctx.fillStyle = rgb(C.bg);
    ctx.fillRect(0, 0, cw, ch);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    /* grade da prancheta */
    const gA = 0.09 * (1 - 0.55 * smooth(0.4, 0.7, p));
    ctx.strokeStyle = rgb(C.grid, 1, gA); ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    for (let x = -240; x <= 1240; x += 40) { ctx.moveTo(px(x, -240), py(x, -240, 0)); ctx.lineTo(px(x, 860), py(x, 860, 0)); }
    for (let y = -240; y <= 860; y += 40) { ctx.moveTo(px(-240, y), py(-240, y, 0)); ctx.lineTo(px(1240, y), py(1240, y, 0)); }
    ctx.stroke();

    /* base da maquete (placa com espessura) */
    const slabA = smooth(0.3, 0.5, p);
    if (slabA > 0) {
      const x0 = -24, y0 = -24, x1 = 1024, y1 = 664, dz = -16;
      if (showZ) {
        const sides = [[[x0, y0], [x1, y0], [0, -1]], [[x1, y0], [x1, y1], [1, 0]], [[x1, y1], [x0, y1], [0, 1]], [[x0, y1], [x0, y0], [-1, 0]]];
        for (const [a, b, n] of sides) {
          if (n[0] * D[0] + n[1] * D[1] <= 0) continue;
          const k = 0.86 + 0.14 * Math.max(0, n[0] * L[0] + n[1] * L[1]);
          fillPoly([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], dz], [a[0], a[1], dz]], rgb(C.slabSide, k, slabA));
        }
      }
      fillPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], rgb(C.slabTop, 1, slabA));
    }

    /* curvas de nível (desenhadas a traço) */
    const cA = 0.55 * (1 - smooth(0.36, 0.56, p));
    if (cA > 0.01) {
      ctx.strokeStyle = rgb(C.contour, 1, cA); ctx.lineWidth = 1.1 * dpr;
      for (const c of world.contours) {
        const k = easeOut(smooth(c.t0, c.t0 + 0.13, p));
        if (k <= 0) continue;
        path(c.pts, false);
        const len = c.len * S;
        ctx.setLineDash([len * k, len]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    /* terreno: contorno a traço, depois área verde permeável */
    const gr = smooth(0.42, 0.56, p);
    const siteK = easeOut(smooth(0.04, 0.2, p));
    if (gr > 0) fillPoly(DATA.site, rgb(C.green, 1, gr));
    if (siteK > 0) {
      const len = polyLen(DATA.site.concat([DATA.site[0]])) * S;
      path(DATA.site); ctx.strokeStyle = rgb(C.ink, 1, 0.5 * (1 - 0.6 * gr)); ctx.lineWidth = 1.2 * dpr;
      ctx.setLineDash([len * siteK, len]); ctx.stroke(); ctx.setLineDash([]);
    }
    /* praça */
    if (gr > 0) {
      fillPoly(DATA.praca, rgb(C.praca, 1, gr));
      ctx.strokeStyle = rgb(C.path, 1, gr); ctx.lineWidth = 7 * S;
      // caminho circular da praça (polígono, para acompanhar a perspectiva)
      ctx.beginPath();
      for (let k = 0; k <= 40; k++) { const a = k / 40 * Math.PI * 2, x = 122 + Math.cos(a) * 48, y = 334 + Math.sin(a) * 48; k ? ctx.lineTo(px(x, y), py(x, y, 0)) : ctx.moveTo(px(x, y), py(x, y, 0)); }
      ctx.stroke();
      strokeLine([[122, 240], [122, 286]], rgb(C.path, 1, gr), 6 * S);
      strokeLine([[170, 334], [200, 334]], rgb(C.path, 1, gr), 6 * S);
      strokeLine([[122, 382], [122, 432]], rgb(C.path, 1, gr), 6 * S);
    }
    /* córrego */
    const stK = easeOut(smooth(0.02, 0.2, p));
    if (stK > 0) {
      const len = world.streamLen * S;
      path(DATA.stream, false);
      ctx.strokeStyle = rgb(C.water, 1, 0.5 + 0.5 * gr); ctx.lineWidth = lerp(2 * dpr, 9 * S, gr);
      ctx.setLineDash([len * stK, len]); ctx.stroke(); ctx.setLineDash([]);
    }

    /* ruas: primeiro a linha a nanquim, depois o asfalto */
    const inkFade = 1 - smooth(0.44, 0.56, p);
    for (const s of world.streets) {
      const k = easeOut(smooth(s.t0, s.t0 + 0.12, p));
      if (k <= 0) continue;
      const fk = easeOut(smooth(s.t0 + 0.05, s.t0 + 0.17, p));
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len = Math.hypot(dx, dy);
      if (fk > 0) {
        const ex = s.x1 + dx * fk, ey = s.y1 + dy * fk;
        const a = 0.35 + 0.65 * slabA;
        const band = hw => { const nx = -dy / len * hw, ny = dx / len * hw; return [[s.x1 + nx, s.y1 + ny], [ex + nx, ey + ny], [ex - nx, ey - ny], [s.x1 - nx, s.y1 - ny]]; };
        fillPoly(band(s.hw), rgb(C.sidewalk, 1, a));
        fillPoly(band(s.hw - 6), rgb(C.street, 1, a));
      }
      if (inkFade > 0) {
        const ex = s.x1 + dx * k, ey = s.y1 + dy * k;
        ctx.strokeStyle = rgb(C.ink, 1, 0.75 * inkFade); ctx.lineWidth = 1.3 * dpr;
        ctx.beginPath(); ctx.moveTo(px(s.x1, s.y1), py(s.x1, s.y1, 0)); ctx.lineTo(px(ex, ey), py(ex, ey, 0)); ctx.stroke();
        if (k < 1) { ctx.fillStyle = rgb(C.ink, 1, inkFade); ctx.beginPath(); ctx.arc(px(ex, ey), py(ex, ey, 0), 2.4 * dpr, 0, 7); ctx.fill(); }
      }
    }
    // sinalização: faixa central e faixas de pedestre
    const dashA = smooth(0.5, 0.62, p);
    if (dashA > 0) {
      ctx.strokeStyle = rgb([255, 255, 255], 1, 0.85 * dashA); ctx.lineWidth = 1.2 * dpr; ctx.setLineDash([6 * S, 8 * S]);
      ctx.beginPath();
      for (const s of world.streets) if (s.dash) { ctx.moveTo(px(s.x1, s.y1), py(s.x1, s.y1, 0)); ctx.lineTo(px(s.x2, s.y2), py(s.x2, s.y2, 0)); }
      ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = rgb([255, 255, 255], 1, 0.9 * dashA);
      for (const c of world.crosswalks) for (let i = -2; i <= 2; i++) {
        const x = c.x + i * 6 - 1.5;
        fillPoly([[x, c.y], [x + 3, c.y], [x + 3, c.y + 6], [x, c.y + 6]], rgb([255, 255, 255], 1, 0.9 * dashA));
      }
    }
    // ciclovia e pista de corrida
    const loopA = smooth(0.5, 0.62, p);
    if (loopA > 0) {
      strokeLine(DATA.ciclovia, rgb(C.bike, 1, 0.75 * loopA), 5 * S, true);
      strokeLine(DATA.pista, rgb(C.track, 1, 0.8 * loopA), 4 * S, true);
      strokeLine(DATA.pista, rgb([255, 255, 255], 1, 0.7 * loopA), 0.8 * dpr, true, [4 * S, 6 * S]);
    }

    /* lotes */
    const soilA = smooth(0.4, 0.52, p);
    for (const l of world.lots) {
      const k = smooth(l.t0, l.t0 + 0.05, p);
      if (k <= 0) continue;
      path([[l.x, l.y], [l.x + l.w, l.y], [l.x + l.w, l.y + l.h], [l.x, l.y + l.h]]);
      if (soilA > 0) {
        const hk = l.house ? smooth(l.house.t0 + l.house.dur * 0.7, l.house.t0 + l.house.dur * 1.4, p) : 0;
        ctx.fillStyle = hk > 0 ? rgb(C.soil.map((v, i) => lerp(v, C.garden[i], hk)), 1, soilA) : rgb(C.soil, 1, soilA);
        ctx.fill();
      }
      ctx.strokeStyle = rgb(C.ink, 1, 0.34 * k * (1 - 0.45 * soilA)); ctx.lineWidth = 0.9 * dpr; ctx.stroke();
    }

    /* rótulos da planta */
    const labA = smooth(0.3, 0.36, p) * (1 - smooth(0.4, 0.47, p));
    if (labA > 0) {
      ctx.fillStyle = rgb(C.ink, 1, 0.55 * labA);
      ctx.font = `500 ${Math.round(9 * dpr)}px Manrope, system-ui, sans-serif`;
      ctx.textBaseline = 'alphabetic';
      for (const lb of world.labels) ctx.fillText(lb.text, px(lb.x, lb.y), py(lb.x, lb.y, 0));
    }

    /* sombras no chão */
    const shA = 0.1 * smooth(0.45, 0.6, p);
    if (shA > 0) {
      ctx.fillStyle = rgb(C.ink, 1, shA);
      ctx.beginPath();
      for (const h of world.houses) {
        const k = clamp((p - h.t0) / h.dur); if (k <= 0.1) continue;
        const H = (h.hw + h.hr * 0.6) * easeOut(clamp((k - 0.1) / 0.6)), ox2 = H * 0.55, oy2 = H * 0.7;
        const pts = [[h.x0, h.y0], [h.x1, h.y0], [h.x1 + ox2, h.y0 + oy2], [h.x1 + ox2, h.y1 + oy2], [h.x0 + ox2, h.y1 + oy2], [h.x0, h.y1]];
        pts.forEach((q, i) => { const X = px(q[0], q[1]), Y = py(q[0], q[1], 0); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
        ctx.closePath();
      }
      for (const t of world.trees) {
        const k = easeBack(clamp((p - t.t0) / 0.07)); if (k <= 0) continue;
        const X = px(t.cx + t.h * 0.45 * k, t.cy + t.h * 0.55 * k), Y = py(t.cx + t.h * 0.45 * k, t.cy + t.h * 0.55 * k, 0);
        ctx.moveTo(X + t.r * k * S, Y);
        ctx.ellipse(X, Y, t.r * k * S, t.r * k * S * sp, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    /* objetos 3D, do fundo para a frente */
    const objs = world.objects;
    for (const o of objs) o._d = depth(o.cx, o.cy);
    objs.sort((a, b) => a._d - b._d);
    for (const o of objs) o.type === 'house' ? drawHouse(o) : drawTree(o);

    function drawTree(t) {
      const k = easeBack(clamp((p - t.t0) / 0.07));
      if (k <= 0) return;
      const zc = t.h * k, rr = t.r * k * S;
      const bx = px(t.cx, t.cy), by = py(t.cx, t.cy, 0), tx = bx, ty = py(t.cx, t.cy, zc);
      if (showZ) { ctx.strokeStyle = rgb(C.trunk); ctx.lineWidth = Math.max(1, 1.1 * S); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty + rr * 0.4); ctx.stroke(); }
      ctx.fillStyle = rgb(t.col);
      ctx.beginPath(); ctx.arc(tx, ty, rr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgb(t.col, 1.09, 0.85);
      ctx.beginPath(); ctx.arc(tx - rr * 0.28, ty - rr * 0.3, rr * 0.55, 0, Math.PI * 2); ctx.fill();
    }

    function drawHouse(h) {
      const k = clamp((p - h.t0) / h.dur);
      if (k <= 0) return;
      const { x0, y0, x1, y1 } = h;
      const gable = h.roofType === 'gable';
      const hw = h.hw * easeOut(clamp((k - 0.12) / 0.55));
      const rk = easeOut(clamp((k - 0.62) / 0.38));
      const hr = gable ? h.hr * rk : 0;
      const xc = (x0 + x1) / 2;
      const line = rgb(C.ink, 1, 0.22 * tilt + 0.08);

      // fundação
      if (hw < 0.4) { fillPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], rgb(C.foundation, 1, smooth(0, 0.12, k))); return; }

      if (showZ) {
        const walls = [
          { a: [x0, y0], b: [x1, y0], n: [0, -1], gable: true },
          { a: [x1, y0], b: [x1, y1], n: [1, 0] },
          { a: [x1, y1], b: [x0, y1], n: [0, 1], gable: true },
          { a: [x0, y1], b: [x0, y0], n: [-1, 0] },
        ];
        for (const w of walls) {
          if (w.n[0] * D[0] + w.n[1] * D[1] <= 0) continue;
          const shade = 0.84 + 0.16 * Math.max(0, w.n[0] * L[0] + w.n[1] * L[1]) * 2.2;
          const pts = w.gable && hr > 0
            ? [[w.a[0], w.a[1], 0], [w.b[0], w.b[1], 0], [w.b[0], w.b[1], hw], [xc, w.a[1], hw + hr], [w.a[0], w.a[1], hw]]
            : [[w.a[0], w.a[1], 0], [w.b[0], w.b[1], 0], [w.b[0], w.b[1], hw], [w.a[0], w.a[1], hw]];
          path(pts); ctx.fillStyle = rgb(h.wall, Math.min(1.02, shade)); ctx.fill();
          ctx.strokeStyle = line; ctx.lineWidth = 0.7 * dpr; ctx.stroke();
          // janelas
          if (k > 0.7 && S > 0.35 && !h.small) {
            const rows = h.tall ? [[0.14, 0.4], [0.58, 0.84]] : [[0.3, 0.68]];
            const ga = smooth(0.7, 0.9, k);
            const segs = h.roofType === 'flat' ? [[0.1, 0.45], [0.55, 0.9]] : [[0.3, 0.7]];
            for (const [z0, z1] of rows) for (const [u0, u1] of segs) {
              const ax = lerp(w.a[0], w.b[0], u0), ay = lerp(w.a[1], w.b[1], u0), bx = lerp(w.a[0], w.b[0], u1), by = lerp(w.a[1], w.b[1], u1);
              fillPoly([[ax, ay, hw * z0], [bx, by, hw * z0], [bx, by, hw * z1], [ax, ay, hw * z1]], rgb(C.glass, shade * 1.05, 0.55 * ga));
            }
          }
        }
      }
      // topo: laje (casas, antes do telhado) ou cobertura plana (comércio, institucional)
      if (!gable || rk < 1) {
        fillPoly([[x0, y0, hw], [x1, y0, hw], [x1, y1, hw], [x0, y1, hw]], gable ? rgb(h.wall, 1.02) : rgb(h.roof, 1, 0.4 + 0.6 * rk));
        if (!gable && rk > 0) { ctx.strokeStyle = line; ctx.lineWidth = 0.7 * dpr; ctx.stroke(); }
      }

      // telhado de duas águas
      if (gable && hr > 0.05) {
        const o = 1.8, half = xc - x0 + o;
        const faces = [
          { pts: [[x0 - o, y0 - o, hw - 0.6], [xc, y0 - o, hw + hr], [xc, y1 + o, hw + hr], [x0 - o, y1 + o, hw - 0.6]], n: [-hr, 0, half] },
          { pts: [[xc, y0 - o, hw + hr], [x1 + o, y0 - o, hw - 0.6], [x1 + o, y1 + o, hw - 0.6], [xc, y1 + o, hw + hr]], n: [hr, 0, half] },
        ];
        for (const f of faces) {
          const m = Math.hypot(...f.n), n = f.n.map(v => v / m);
          if (n[0] * D[0] + n[1] * D[1] + n[2] * D[2] <= 0) continue;
          const shade = 0.82 + 0.26 * Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
          path(f.pts); ctx.fillStyle = rgb(h.roof, shade, rk); ctx.fill();
          ctx.strokeStyle = line; ctx.lineWidth = 0.7 * dpr; ctx.stroke();
        }
      }
    }

    /* norte, só na planta */
    const planA = 1 - smooth(0.32, 0.45, p);
    if (planA > 0.01 && opts.camera !== 'band') {
      const r = 13 * dpr, cx = cw - 46 * dpr, cy = ch - 70 * dpr;
      ctx.strokeStyle = rgb(C.ink, 1, 0.5 * planA); ctx.fillStyle = rgb(C.ink, 1, 0.5 * planA); ctx.lineWidth = 1 * dpr;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      const a = -cam.theta - Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75);
      ctx.lineTo(cx + Math.cos(a + 2.5) * r * 0.45, cy + Math.sin(a + 2.5) * r * 0.45);
      ctx.lineTo(cx + Math.cos(a - 2.5) * r * 0.45, cy + Math.sin(a - 2.5) * r * 0.45); ctx.closePath(); ctx.fill();
    }
  }

  window.SerenaScene = { render };
})();
