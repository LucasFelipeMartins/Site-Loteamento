/* ===========================================================
   Reserva Serena — cena procedural
   Uma maquete do loteamento desenhada em tempo real no <canvas>:
   topografia → traçado das ruas → lotes → paisagismo → casas.
   Nítida em qualquer resolução e sem nenhum arquivo para baixar.

   API:  SerenaScene.render(ctx, p, opts)
         p    = progresso 0..1 da "obra"
         opts = { camera: 'hero' | 'flip' | 'band' }
   =========================================================== */
(function () {
  'use strict';

  const BLOCKS = [
    { id: 'A', x: 60,  y: 58,  w: 360, h: 112, cols: 13 },
    { id: 'B', x: 480, y: 58,  w: 460, h: 112, cols: 17 },
    { id: 'C', x: 60,  y: 222, w: 360, h: 112, cols: 13 },
    { id: 'D', x: 480, y: 222, w: 270, h: 112, cols: 10 },
    { id: 'E', x: 60,  y: 386, w: 500, h: 112, cols: 18 },
    { id: 'F', x: 620, y: 386, w: 320, h: 112, cols: 12 },
  ];
  const WW = 1000, WH = 620;

  /* ---------- utilidades ---------- */
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeBack = t => { if (t <= 0) return 0; if (t >= 1) return 1; const c = 1.6, x = t - 1; return 1 + (c + 1) * x * x * x + c * x * x; };
  const rng = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  const rgb = (c, k = 1, a = 1) => `rgba(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)},${a})`;

  const C = {
    bg: [246, 243, 237],
    grid: [95, 111, 88],
    contour: [140, 162, 176],
    ink: [42, 41, 37],
    slabTop: [241, 236, 227],
    slabSide: [222, 214, 200],
    street: [229, 222, 209],
    soil: [234, 227, 213],
    garden: [220, 228, 208],
    green: [214, 224, 203],
    water: [203, 220, 226],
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
    const W = { streets: [], lots: [], houses: [], trees: [], greens: [], water: [], contours: [], labels: [] };

    const segs = [[30, 30, 970, 30], [30, 524, 970, 524], [30, 196, 970, 196], [30, 360, 970, 360],
      [30, 30, 30, 524], [970, 30, 970, 524], [450, 30, 450, 524], [590, 360, 590, 524], [770, 196, 770, 360]];
    segs.forEach((s, i) => W.streets.push({ x1: s[0], y1: s[1], x2: s[2], y2: s[3], hw: 11, t0: 0.09 + i * 0.022 }));

    BLOCKS.forEach((b, bi) => {
      const lw = b.w / b.cols, half = b.h / 2;
      W.labels.push({ x: b.x, y: b.y - 9, text: 'QUADRA ' + b.id });
      for (let row = 0; row < 2; row++) for (let c = 0; c < b.cols; c++) {
        const x = b.x + c * lw, y = b.y + row * half;
        const lot = { x: x + 0.9, y: y + 0.9, w: lw - 1.8, h: half - 1.8, t0: 0.27 + bi * 0.024 + c * 0.0035 + row * 0.008 };
        W.lots.push(lot);
        if (r() < 0.7) {
          const fw = lot.w * (0.6 + r() * 0.14), fd = lot.h * (0.36 + r() * 0.14);
          const fx = lot.x + (lot.w - fw) / 2;
          const fy = row === 0 ? lot.y + 6 : lot.y + lot.h - 6 - fd;
          const tall = r() < 0.28;
          const h = {
            type: 'house', x0: fx, y0: fy, x1: fx + fw, y1: fy + fd, cx: fx + fw / 2, cy: fy + fd / 2,
            hw: tall ? 16 + r() * 2 : 9 + r() * 2.5, hr: 5.5 + r() * 2.5, tall,
            wall: WALLS[(r() * WALLS.length) | 0], roof: ROOFS[(r() * ROOFS.length) | 0],
            t0: 0.55 + (((x - 60) / 880) * 0.55 + (1 - (y - 58) / 440) * 0.45) * 0.27 + r() * 0.035, dur: 0.085,
          };
          lot.house = h;
          W.houses.push(h);
        }
      }
    });

    const inBlock = (x, y, m) => BLOCKS.some(b => x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m);
    const nearStreet = (x, y, m) => W.streets.some(s => {
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len2 = dx * dx + dy * dy;
      const t = clamp(((x - s.x1) * dx + (y - s.y1) * dy) / len2);
      return Math.hypot(x - (s.x1 + dx * t), y - (s.y1 + dy * t)) < s.hw + m;
    });
    const addTree = (x, y, big, t0) => W.trees.push({
      type: 'tree', cx: x, cy: y, r: (big ? 6.5 : 4.5) + r() * 3, h: (big ? 13 : 9) + r() * 6,
      col: TREES[(r() * TREES.length) | 0], t0,
    });

    // árvores de calçada
    W.streets.forEach(s => {
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), nx = -(s.y2 - s.y1) / len, ny = (s.x2 - s.x1) / len;
      for (let d = 18; d < len; d += 38) {
        for (const side of [-1, 1]) {
          const x = s.x1 + (s.x2 - s.x1) * d / len + nx * 19 * side, y = s.y1 + (s.y2 - s.y1) * d / len + ny * 19 * side;
          if (x < 14 || x > 986 || y < 14 || y > 540) continue;
          if (inBlock(x, y, 3) || nearStreet(x, y, 4)) continue;
          if (x > 780 && x < 950 && y > 210 && y < 345) continue;
          addTree(x, y, false, 0.43 + (d / len) * 0.08 + r() * 0.03);
        }
      }
    });

    // parque linear
    const park = [];
    for (let x = -30; x <= 1030; x += 20) park.push([x, 548 + Math.sin(x * 0.012) * 9 + Math.sin(x * 0.031) * 4]);
    park.push([1030, 650], [-30, 650]);
    W.greens.push(park);
    for (let i = 0; i < 46; i++) addTree(10 + r() * 980, 566 + r() * 60, true, 0.46 + r() * 0.1);

    // clube + lago
    W.greens.push([[790, 222], [940, 222], [940, 336], [790, 336]]);
    const lake = [];
    for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; lake.push([865 + Math.cos(a) * (52 + Math.sin(a * 3) * 4), 284 + Math.sin(a) * 30]); }
    W.water.push(lake);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + r() * 0.3; addTree(865 + Math.cos(a) * 68, 280 + Math.sin(a) * 44, false, 0.48 + r() * 0.06); }

    // curvas de nível
    for (let i = 0; i < 8; i++) {
      const pts = [], R = 70 + i * 52;
      for (let k = 0; k <= 80; k++) {
        const a = k / 80 * Math.PI * 2;
        const rr = R * (1 + 0.13 * Math.sin(3 * a + i * 0.7) + 0.06 * Math.sin(5 * a + i * 1.9));
        pts.push([430 + Math.cos(a) * rr * 1.45, 300 + Math.sin(a) * rr]);
      }
      let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      W.contours.push({ pts, t0: 0.01 + i * 0.016, len });
    }

    W.objects = [...W.houses, ...W.trees];
    return W;
  })();

  /* ---------- câmera ---------- */
  function camera(p, cw, ch, mode) {
    const portrait = ch > cw * 1.1;
    const th0 = portrait ? Math.PI / 2 : 0;
    if (mode === 'band') {
      return fit({ theta: th0 - 0.95, phi: 0.56, fx: 640, fy: 360, zoom: portrait ? 2.4 : 1.9, oyK: 0.5 }, cw, ch, portrait, 1);
    }
    const tilt = smooth(0.3, 0.66, p);
    const cam = {
      theta: th0 - smooth(0.22, 1, p) * 0.78,
      phi: lerp(Math.PI / 2, 0.6, tilt),
      fx: lerp(500, 540, smooth(0.62, 1, p)),
      fy: lerp(300, 350, smooth(0.62, 1, p)),
      zoom: lerp(mode === 'flip' ? 1 : 1.04, mode === 'flip' ? 1.22 : 1.36, smooth(0.6, 1, p)) * lerp(1.06, 1, smooth(0, 0.3, p)),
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

    const path = pts => { ctx.beginPath(); for (let i = 0; i < pts.length; i++) { const q = pts[i]; const X = px(q[0], q[1]), Y = py(q[0], q[1], q[2] || 0); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } ctx.closePath(); };
    const fillPoly = (pts, color) => { path(pts); ctx.fillStyle = color; ctx.fill(); };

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
        ctx.beginPath();
        c.pts.forEach((q, i) => { const X = px(q[0], q[1]), Y = py(q[0], q[1], 0); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
        const len = c.len * S;
        ctx.setLineDash([len * k, len]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    /* áreas verdes e água */
    const gr = smooth(0.42, 0.56, p);
    if (gr > 0) {
      world.greens.forEach(g => fillPoly(g, rgb(C.green, 1, gr)));
      world.water.forEach(w => {
        fillPoly(w, rgb(C.water, 1, gr));
        ctx.strokeStyle = rgb([255, 255, 255], 1, 0.5 * gr); ctx.lineWidth = 1.2 * dpr; ctx.stroke();
      });
    }

    /* ruas: primeiro a linha a nanquim, depois o asfalto */
    const inkFade = 1 - smooth(0.44, 0.56, p);
    for (const s of world.streets) {
      const k = easeOut(smooth(s.t0, s.t0 + 0.12, p));
      if (k <= 0) continue;
      const fk = easeOut(smooth(s.t0 + 0.05, s.t0 + 0.17, p));
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len = Math.hypot(dx, dy), nx = -dy / len * s.hw, ny = dx / len * s.hw;
      if (fk > 0) {
        const ex = s.x1 + dx * fk, ey = s.y1 + dy * fk;
        fillPoly([[s.x1 + nx, s.y1 + ny], [ex + nx, ey + ny], [ex - nx, ey - ny], [s.x1 - nx, s.y1 - ny]], rgb(C.street, 1, 0.35 + 0.65 * slabA));
      }
      if (inkFade > 0) {
        const ex = s.x1 + dx * k, ey = s.y1 + dy * k;
        ctx.strokeStyle = rgb(C.ink, 1, 0.75 * inkFade); ctx.lineWidth = 1.3 * dpr;
        ctx.beginPath(); ctx.moveTo(px(s.x1, s.y1), py(s.x1, s.y1, 0)); ctx.lineTo(px(ex, ey), py(ex, ey, 0)); ctx.stroke();
        if (k < 1) { ctx.fillStyle = rgb(C.ink, 1, inkFade); ctx.beginPath(); ctx.arc(px(ex, ey), py(ex, ey, 0), 2.4 * dpr, 0, 7); ctx.fill(); }
      }
    }
    // faixa central tracejada
    const dashA = smooth(0.5, 0.62, p);
    if (dashA > 0) {
      ctx.strokeStyle = rgb([255, 255, 255], 1, 0.8 * dashA); ctx.lineWidth = 1 * dpr; ctx.setLineDash([5 * S, 7 * S]);
      ctx.beginPath();
      for (const s of world.streets.slice(1, 4).concat(world.streets.slice(6))) { ctx.moveTo(px(s.x1, s.y1), py(s.x1, s.y1, 0)); ctx.lineTo(px(s.x2, s.y2), py(s.x2, s.y2, 0)); }
      ctx.stroke(); ctx.setLineDash([]);
    }

    /* lotes */
    const soilA = smooth(0.4, 0.52, p);
    for (const l of world.lots) {
      const k = smooth(l.t0, l.t0 + 0.05, p);
      if (k <= 0) continue;
      const pts = [[l.x, l.y], [l.x + l.w, l.y], [l.x + l.w, l.y + l.h], [l.x, l.y + l.h]];
      path(pts);
      if (soilA > 0) {
        const hk = l.house ? smooth(l.house.t0 + l.house.dur * 0.7, l.house.t0 + l.house.dur * 1.4, p) : 0;
        ctx.fillStyle = hk > 0 ? rgb(C.soil.map((v, i) => lerp(v, C.garden[i], hk)), 1, soilA) : rgb(C.soil, 1, soilA);
        ctx.fill();
      }
      ctx.strokeStyle = rgb(C.ink, 1, 0.32 * k * (1 - 0.45 * soilA)); ctx.lineWidth = 0.8 * dpr; ctx.stroke();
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
      const hw = h.hw * easeOut(clamp((k - 0.12) / 0.55));
      const rk = easeOut(clamp((k - 0.62) / 0.38));
      const hr = h.hr * rk;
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
          if (k > 0.7 && S > 0.35) {
            const rows = h.tall ? [[0.16, 0.4], [0.58, 0.82]] : [[0.3, 0.68]];
            const ga = smooth(0.7, 0.9, k);
            for (const [z0, z1] of rows) {
              const u0 = 0.3, u1 = 0.7;
              const ax = lerp(w.a[0], w.b[0], u0), ay = lerp(w.a[1], w.b[1], u0), bx = lerp(w.a[0], w.b[0], u1), by = lerp(w.a[1], w.b[1], u1);
              fillPoly([[ax, ay, hw * z0], [bx, by, hw * z0], [bx, by, hw * z1], [ax, ay, hw * z1]], rgb(C.glass, shade * 1.05, 0.55 * ga));
            }
          }
        }
      }
      // topo (laje) enquanto o telhado não cobre
      if (rk < 1) fillPoly([[x0, y0, hw], [x1, y0, hw], [x1, y1, hw], [x0, y1, hw]], rgb(h.wall, 1.02));

      // telhado de duas águas
      if (hr > 0.05) {
        const o = 1.6, half = xc - x0 + o;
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

    /* norte e escala, só na planta */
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

  window.SerenaScene = { render, BLOCKS };
})();
