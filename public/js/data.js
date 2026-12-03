/* ===========================================================
   Dados reais do loteamento (enviados pela cliente)
   Fontes: "Quadro de áreas" e "Dimensionamento dos lotes" do projeto.
   A geometria é uma versão simplificada da implantação, num
   sistema de coordenadas de 1000 × 620 unidades (≈ 3,6 unid./m).
   =========================================================== */
window.SerenaData = (() => {
  'use strict';

  /* ---------- Quadro de áreas ---------- */
  const AREAS = {
    total: 35418,
    rows: [
      { label: 'Área total de lotes',    m2: 10633, pct: 30.02 },
      { label: 'Lotes residenciais',     m2: 9435,  pct: 26.64, sub: true },
      { label: 'Lotes institucionais',   m2: 600,   pct: 1.69,  sub: true },
      { label: 'Lotes comerciais',       m2: 598,   pct: 1.69,  sub: true },
      { label: 'Sistema viário',         m2: 6946,  pct: 19.61 },
      { label: 'Praça',                  m2: 3618,  pct: 10.22 },
      { label: 'Áreas permeáveis',       m2: 14191, pct: 40.07 },
      { label: 'Áreas não edificadas',   m2: 7954,  pct: 22.46 },
    ],
  };

  /* ---------- Dimensionamento dos lotes ----------
     número → [área m², uso]; uso padrão = Residencial */
  const R = 'Residencial', C = 'Comercial', I = 'Institucional';
  const TABLE = {
    1: [[280, R], [280, R], [280, R], [280, R], [249, R], [300, C], [280, R], [280, R], [280, R], [280, R]],
    2: [[280, R], [280, R]],
    3: [[280, R], [280, R], [280, R], [280, R]],
    4: [[300, I], [280, R], [280, R], [280, R]],
    5: [[280, R], [280, R], [280, R], [280, R]],
    6: [[300, I], [280, R], [280, R], [280, R]],
    7: [[280, R], [280, R], [280, R], [280, R], [249, R], [300, C], [280, R], [280, R], [280, R], [280, R]],
  };

  /* ---------- Geometria (implantação simplificada) ----------
     Quadra 1: fileira ao norte, de frente para a Rua A
     Quadras 3–6 e 2: faixa central, entre as ruas A e B
     Quadra 7: fileira ao sul, de frente para a Rua B */
  const D = 100;                 // profundidade do lote (≈ 28 m)
  const W = 36;                  // frente padrão (≈ 10 m)
  const Y = { q1: 90, s1: 211.5, mid: 233, s2: 454.5, q7: 476 };
  const HW = 21.5;               // meia largura das ruas (≈ 12 m)

  const lots = [];
  const add = (q, n, x, y, w, front) => {
    const [area, use] = TABLE[q][n - 1];
    lots.push({ q, n, id: `Q${q}-${String(n).padStart(2, '0')}`, area, use, x, y, w, h: D, front });
  };
  // fileiras (frente proporcional à área)
  const row = (q, x0, y, front) => { let x = x0; TABLE[q].forEach(([area], i) => { const w = W * area / 280; add(q, i + 1, x, y, w, front); x += w; }); };
  row(1, 330, Y.q1, 'S');
  row(7, 250, Y.q7, 'N');
  // quadras 2 × 2 da faixa central
  const block = (q, x) => { add(q, 1, x, Y.mid, W, 'N'); add(q, 2, x + W, Y.mid, W, 'N'); add(q, 3, x, Y.mid + D, W, 'S'); add(q, 4, x + W, Y.mid + D, W, 'S'); };
  block(3, 250); block(4, 365); block(5, 480); block(6, 595);
  add(2, 1, 710, Y.mid, W, 'N'); add(2, 2, 710, Y.mid + D, W, 'S');

  const quadras = [1, 2, 3, 4, 5, 6, 7].map(q => {
    const ls = lots.filter(l => l.q === q);
    const x0 = Math.min(...ls.map(l => l.x)), y0 = Math.min(...ls.map(l => l.y));
    const x1 = Math.max(...ls.map(l => l.x + l.w)), y1 = Math.max(...ls.map(l => l.y + l.h));
    return { q, x0, y0, x1, y1 };
  });

  // ruas: hw = meia largura; dash = faixa central
  const streets = [
    { x1: 10,  y1: Y.s1, x2: 812, y2: Y.s1, hw: HW, dash: true, name: 'Rua A' },
    { x1: 207, y1: Y.s2, x2: 990, y2: Y.s2, hw: HW, dash: true, name: 'Rua B' },
    ...[228.5, 343.5, 458.5, 573.5, 688.5, 767.5].map(x => ({ x1: x, y1: Y.s1, x2: x, y2: Y.s2, hw: HW, cross: true })),
  ];

  // contorno do terreno, praça, córrego, área verde ao norte
  const site = [[25, 25], [760, 25], [975, 260], [930, 420], [700, 605], [120, 610], [25, 470]];
  const praca = [[45, 240], [200, 236], [200, 432], [45, 432]];
  const stream = [[95, 25], [128, 120], [112, 200], [80, 300], [96, 380], [130, 470], [104, 610]];
  const inset = k => site.map(([x, y]) => [500 + (x - 500) * k, 320 + (y - 320) * k]);
  const ciclovia = inset(0.955);
  const pista = inset(0.93);
  const busStops = [{ x: 46, y: 182 }, { x: 952, y: 484 }];

  return { AREAS, lots, quadras, streets, site, praca, stream, ciclovia, pista, busStops, HW };
})();
