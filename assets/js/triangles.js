/* ==================================================================
   MOTOR GEOMÉTRICO NEXO × CYBERSEG  (Canvas 2D)
   ------------------------------------------------------------------
   · ~2.000 triángulos wireframe (pirámide de alambre: base triangular
     + ápice), igual que en NEXO: cada uno está montado sobre su propio
     eje vertical y gira continuamente en sentido ANTIHORARIO
     (angle -= angularVelocity).
   · Las figuras son nubes de puntos 3D proyectadas en perspectiva:
     la cara trasera se desvanece y la figura se balancea sobre su eje.
   · Morphing con resorte amortiguado (spring lerp) entre 4 formaciones:
       0 · Cubo isométrico / arquitectura web modular
       1 · Silueta aerodinámica de alta velocidad
       2 · Globo terráqueo (océano azul, continentes multicolor)
       3 · Escudo hexagonal de ciberseguridad
   · Repulsión suave con cursor o dedo.
   · Rendimiento: dibujo agrupado por color/opacidad (≈60 stroke() por
     frame), cantidad adaptativa según pantalla y FPS reales, pausa
     cuando la pestaña no está visible.
   ================================================================== */
(function () {
  'use strict';

  const canvas = document.getElementById('triangle-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d', { alpha: true });

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const vw0 = Math.min(innerWidth, screen.width || innerWidth);
  const COUNT = vw0 < 400 ? 1100 : vw0 < 768 ? 1400 : vw0 < 1024 ? 1700 : 2100;
  let active = COUNT;                 // se reduce sola si el equipo no da 45+ FPS
  const CAM = 9;                      // distancia de cámara
  const rand = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;

  let W = 0, H = 0, DPR = 1, focal = 600, layout = 'desktop', SIZE = 1;

  function resize() {
    W = innerWidth; H = innerHeight;
    layout = W >= 1024 ? 'desktop' : W >= 640 ? 'tablet' : 'phone';
    DPR = Math.min(window.devicePixelRatio || 1, layout === 'desktop' ? 2 : 1.75);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    focal = layout === 'desktop' ? Math.min(W, H) * 1.2
          : layout === 'tablet'  ? Math.min(W * 1.05, H * 0.8)
          :                        Math.min(W * 1.32, H * 0.75);
    SIZE = layout === 'phone' ? 1.4 : layout === 'tablet' ? 1.15 : 1;
    applyView(true);
  }

  /* ---------------- COLORES ----------------
     Paleta pensada para el fondo piedra cálido #F2F0EC.            */
  const COLORS = [
    [29, 78, 216],   // 0 cobalto
    [2, 132, 199],   // 1 cian eléctrico
    [18, 21, 28],    // 2 tinta grafito
    [75, 82, 98],    // 3 acero
    [225, 29, 72],   // 4 bermellón
    [217, 119, 6],   // 5 ámbar
    [5, 150, 105],   // 6 esmeralda
    [124, 58, 237],  // 7 violeta
    [190, 18, 60],   // 8 carmesí
    [59, 100, 222],  // 9 océano
  ];
  // Rol de cada punto de la figura → lista de colores (elegido con la semilla de la partícula)
  const ROLE = {
    0: [0, 0, 0, 1, 1, 2, 2, 3, 3, 4],  // neutro (cobalto / cian / tinta / acero + chispa roja)
    1: [4, 4, 4, 8],                    // acento bermellón
    2: [9, 9, 9, 0, 1],                 // océano
    3: [4, 5, 5, 6, 6, 7, 1, 8],        // continentes multicolor cálidos
    4: [2, 2, 8, 3],                    // escudo: tinta / carmesí
    5: [1, 1, 0],                       // eléctrico
  };
  const LEVELS = [0.14, 0.26, 0.4, 0.55, 0.7, 0.86];  // opacidades cuantizadas
  const STYLES = COLORS.map(c => LEVELS.map(a => `rgba(${c[0]},${c[1]},${c[2]},${a})`));
  const NL = LEVELS.length;
  const buckets = Array.from({ length: COLORS.length * NL }, () => []);

  /* ---------------- UTILIDADES DE FORMA ---------------- */
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function fit(arr, n) {
    shuffle(arr);
    if (!arr.length) return arr;
    while (arr.length < n) arr.push(arr[Math.random() * arr.length | 0]);
    return arr.slice(0, n);
  }
  // n puntos repartidos parejo en un rectángulo (grilla con leve desorden)
  function evenRect(n, x0, x1, y0, y1) {
    if (n <= 0) return [];
    const w = x1 - x0, h = y1 - y0;
    const cols = Math.max(1, Math.round(Math.sqrt(n * w / h))), rows = Math.max(1, Math.ceil(n / cols));
    const cw = w / cols, ch = h / rows, out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
      out.push([x0 + (c + rand(.15, .85)) * cw, y0 + (r + rand(.15, .85)) * ch]);
    return shuffle(out).slice(0, n);
  }
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // Rotación: yaw (eje Y) y luego pitch (eje X)
  function rot(p, yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy;
    return [x1, p[1] * cp - z1 * sp, p[1] * sp + z1 * cp, p[3]];
  }
  // punto uniforme dentro de un triángulo
  function inTri(a, b, c) {
    let u = Math.random(), v = Math.random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    return [a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v,
            a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v,
            a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v];
  }
  const j = (s) => rand(-s, s);

  /* ============ FIGURA 0 · CUBO ISOMÉTRICO / ARQUITECTURA MODULAR ============ */
  function shapeCube() {
    const pts = [], h = 1.35, hi = 0.48;
    const V = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) V.push([x, y, z]);
    const E = [];
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) {
      const d = Math.abs(V[a][0] - V[b][0]) + Math.abs(V[a][1] - V[b][1]) + Math.abs(V[a][2] - V[b][2]);
      if (d === 2) E.push([V[a], V[b]]);
    }
    const nEdge = Math.round(COUNT * 0.42), nGrid = Math.round(COUNT * 0.16),
          nCore = Math.round(COUNT * 0.16), nNode = Math.round(COUNT * 0.12);
    const nLink = COUNT - nEdge - nGrid - nCore - nNode;
    for (let i = 0; i < nEdge; i++) {                       // aristas del cubo exterior
      const [a, b] = E[i % 12], p = lerp3(a, b, Math.random());
      pts.push([p[0] * h + j(.04), p[1] * h + j(.04), p[2] * h + j(.04), 0]);
    }
    for (let i = 0; i < nGrid; i++) {                       // retícula modular 3×3 en las caras
      const axis = i % 3, side = Math.random() < .5 ? -1 : 1, line = (Math.random() < .5 ? -1 : 1) / 3;
      const t = rand(-1, 1), p = [0, 0, 0];
      p[axis] = side;
      const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
      if (Math.random() < .5) { p[o1] = line; p[o2] = t; } else { p[o1] = t; p[o2] = line; }
      pts.push([p[0] * h + j(.02), p[1] * h + j(.02), p[2] * h + j(.02), 5]);
    }
    for (let i = 0; i < nCore; i++) {                       // núcleo de procesamiento (rojo)
      const [a, b] = E[i % 12], p = lerp3(a, b, Math.random());
      pts.push([p[0] * hi + j(.04), p[1] * hi + j(.04), p[2] * hi + j(.04), 1]);
    }
    const nodes = [[2.25, 0, 0], [-2.25, 0, 0], [0, 2.25, 0], [0, -2.25, 0], [0, 0, 2.25], [0, 0, -2.25]];
    for (let i = 0; i < nNode; i++) {                       // nodos satélite (servicios / APIs)
      const c = nodes[i % 6], a = rand(0, TAU), b = Math.acos(rand(-1, 1)), r = 0.2 * Math.cbrt(Math.random());
      pts.push([c[0] + Math.sin(b) * Math.cos(a) * r, c[1] + Math.sin(b) * Math.sin(a) * r, c[2] + Math.cos(b) * r, i % 4 ? 0 : 1]);
    }
    for (let i = 0; i < nLink; i++) {                       // enlaces núcleo → nodos
      const c = nodes[i % 6], t = rand(0.38, 0.9);
      pts.push([c[0] * t + j(.02), c[1] * t + j(.02), c[2] * t + j(.02), 5]);
    }
    // Vista isométrica: la diagonal del cubo mira a la cámara (silueta hexagonal)
    return shuffle(pts.map(p => rot(p, Math.PI / 4, -Math.atan(1 / Math.SQRT2))));
  }

  /* ============ FIGURA 1 · SILUETA AERODINÁMICA (ala delta) ============ */
  function shapeJet() {
    const pts = [];
    // Plano: x = largo (nariz hacia +x), z = envergadura, y = altura
    const nBody = Math.round(COUNT * 0.27), nWing = Math.round(COUNT * 0.3), nEdgeW = Math.round(COUNT * 0.1),
          nFin = Math.round(COUNT * 0.07), nCan = Math.round(COUNT * 0.05), nJet = Math.round(COUNT * 0.05);
    const nTrail = COUNT - nBody - nWing - nEdgeW - nFin - nCan - nJet;
    const X0 = -2.0, X1 = 2.5;
    for (let i = 0; i < nBody; i++) {                       // fuselaje (huso afilado)
      const x = rand(X0, X1), u = (x - X0) / (X1 - X0);
      const r = 0.36 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.08)), 0.75) * (u > 0.75 ? (1 - (u - 0.75) * 2.6) : 1);
      const a = rand(0, TAU);
      pts.push([x, Math.sin(a) * Math.max(0.04, r) * 0.85, Math.cos(a) * Math.max(0.04, r), u > 0.82 && Math.random() < .5 ? 1 : 0]);
    }
    const wing = (s) => [[0.7, 0, 0.18 * s], [-1.75, 0, 0.18 * s], [-1.55, 0, 2.15 * s]];
    for (let i = 0; i < nWing; i++) {                       // alas delta
      const s = i % 2 ? 1 : -1, [a, b, c] = wing(s), p = inTri(a, b, c);
      pts.push([p[0], j(.03), p[2], 0]);
    }
    for (let i = 0; i < nEdgeW; i++) {                      // borde de ataque (rojo)
      const s = i % 2 ? 1 : -1, [a, , c] = wing(s), p = lerp3(a, c, Math.random());
      pts.push([p[0] + j(.03), j(.03), p[2] + j(.03), 1]);
    }
    for (let i = 0; i < nFin; i++) {                        // derivas gemelas inclinadas
      const s = i % 2 ? 1 : -1, p = inTri([-1.15, 0, 0.32 * s], [-1.95, 0, 0.32 * s], [-1.85, 0.95, 0.62 * s]);
      pts.push([p[0], p[1], p[2], 3]);
    }
    for (let i = 0; i < nCan; i++) {                        // canards
      const s = i % 2 ? 1 : -1, p = inTri([1.55, 0, 0.25 * s], [1.05, 0, 0.25 * s], [1.05, 0, 0.85 * s]);
      pts.push([p[0], j(.02), p[2], 0]);
    }
    for (let i = 0; i < nJet; i++) {                        // toberas encendidas
      const s = i % 2 ? 1 : -1, a = rand(0, TAU), r = rand(0, 0.15);
      pts.push([X0 - rand(0, 0.25), Math.sin(a) * r, 0.16 * s + Math.cos(a) * r, 1]);
    }
    for (let i = 0; i < nTrail; i++) {                      // estelas de velocidad
      const lane = (i % 7) - 3, len = rand(0, 1);
      pts.push([X0 - 0.35 - len * 2.6, (lane % 2) * 0.12 + j(.02), lane * 0.32 + j(.02), 5]);
    }
    return shuffle(pts.map(p => {
      const q = rot([p[0] * 0.95, p[1] * 0.95, p[2] * 0.95, p[3]], -0.38, 0.8);   // vista 3/4 superior
      return [q[0] + 0.35, q[1], q[2], q[3]];
    }));
  }

  /* ============ FIGURA 2 · GLOBO TERRÁQUEO (centrado en Sudamérica/Chile) ============ */
  const landBits = (() => {
    try { return Uint8Array.from(atob(window.LAND_MASK || ''), ch => ch.charCodeAt(0)); } catch (_) { return new Uint8Array(0); }
  })();
  function isLand(lat, lon) {
    if (!landBits.length) {                                // respaldo procedural si falta el mapa
      return Math.sin(lon * 0.07) * Math.cos(lat * 0.09) + Math.cos((lon - lat) * 0.05) * 0.5 > 0.35;
    }
    const r = Math.min(119, Math.max(0, Math.floor((90 - lat) / 1.5)));
    const c = Math.min(239, Math.max(0, Math.floor((lon + 180) / 1.5)));
    const i = r * 240 + c;
    return (landBits[i >> 3] >> (7 - (i & 7))) & 1;
  }
  function shapeGlobe() {
    const R = 2.45, LON0 = -66, TILT = 0.36;
    const ct = Math.cos(TILT), st = Math.sin(TILT);
    // Reparto parejo EN PANTALLA: grilla sobre el disco, levantada a la cara frontal
    function lattice(M) {
      const land = [], ocean = [];
      for (const [x, y2] of evenRect(M, -R, R, -R, R)) {
        const q = x * x + y2 * y2;
        if (q > R * R * 0.995) continue;
        const z2 = -Math.sqrt(R * R - q);
        const y = y2 * ct + z2 * st, z = -y2 * st + z2 * ct;
        const lat = Math.asin(Math.max(-1, Math.min(1, y / R))) * 180 / Math.PI;
        let lon = Math.atan2(x, -z) * 180 / Math.PI + LON0;
        lon = ((lon + 540) % 360) - 180;
        const L = lat > -62 && isLand(lat, lon);
        (L ? land : ocean).push([x * (L ? 1.01 : 1), y2 * (L ? 1.01 : 1), z2 * (L ? 1.01 : 1), L ? 3 : 2]);
      }
      return { land, ocean };
    }
    const nRing = Math.round(COUNT * 0.06);
    const nSphere = COUNT - nRing;
    const probe = lattice(12000), fl = Math.max(0.05, probe.land.length / 12000), fo = Math.max(0.05, probe.ocean.length / 12000);
    const nL = Math.round(nSphere * 0.42), nO = nSphere - nL;
    const land = fit(lattice(Math.round(nL / fl)).land, nL);
    const ocean = fit(lattice(Math.round(nO / fo)).ocean, nO);
    const ring = [];
    for (let i = 0; i < nRing; i++) {                       // órbita de conexión
      const a = (i / nRing) * TAU + j(.01), r = 3.05;
      ring.push(rot([Math.cos(a) * r, j(.02), Math.sin(a) * r, i % 5 ? 5 : 1], 0.2, 0.32));
    }
    return shuffle(land.concat(ocean, ring));
  }

  /* ============ FIGURA 3 · ESCUDO HEXAGONAL DE DEFENSA ============ */
  function shapeShield() {
    const pts = [];
    const HEX = [[0, 2.2], [1.9, 1.2], [1.9, -0.45], [0, -2.3], [-1.9, -0.45], [-1.9, 1.2]];
    const per = (k, scale, t) => {
      const a = HEX[k], b = HEX[(k + 1) % 6];
      return [(a[0] + (b[0] - a[0]) * t) * scale, (a[1] + (b[1] - a[1]) * t) * scale];
    };
    const nOuter = Math.round(COUNT * 0.34), nInner = Math.round(COUNT * 0.14), nFill = Math.round(COUNT * 0.22),
          nBody = Math.round(COUNT * 0.11), nArc = Math.round(COUNT * 0.06), nVert = Math.round(COUNT * 0.05);
    const nScan = COUNT - nOuter - nInner - nFill - nBody - nArc - nVert;
    for (let i = 0; i < nOuter; i++) {                      // contorno grueso (con volumen)
      const [x, y] = per(i % 6, rand(0.93, 1.03), Math.random());
      pts.push([x, y, rand(-0.18, 0.18), 4]);
    }
    for (let i = 0; i < nInner; i++) {                      // anillo interior rojo
      const [x, y] = per(i % 6, 0.76, Math.random());
      pts.push([x + j(.03), y + j(.03), j(.05), 1]);
    }
    const inside = (x, y, s) => {                           // punto dentro del hexágono escalado
      for (let k = 0; k < 6; k++) {
        const a = HEX[k], b = HEX[(k + 1) % 6];
        if ((b[0] - a[0]) * (y / s - a[1]) - (b[1] - a[1]) * (x / s - a[0]) > 0) return false;
      }
      return true;
    };
    const fill = evenRect(nFill * 3, -1.9, 1.9, -2.3, 2.2).filter(([x, y]) => inside(x, y, 0.68) && !(Math.abs(x) < 0.72 && y > -0.95 && y < 0.78));
    for (const [x, y] of fit(fill, nFill)) pts.push([x, y, 0.08 + j(.04), 0]);
    for (const [x, y] of evenRect(nBody, -0.62, 0.62, -0.92, 0.0)) pts.push([x, y, j(.05), 1]);   // candado: cuerpo
    for (let i = 0; i < nArc; i++) {                        // candado: arco
      const a = rand(0, Math.PI), r = 0.42 + j(.05);
      pts.push([Math.cos(a) * r, 0.02 + Math.sin(a) * r * 1.25, j(.05), 4]);
    }
    for (let i = 0; i < nVert; i++) {                       // nodos en los vértices
      const v = HEX[i % 6], a = rand(0, TAU), r = 0.16 * Math.sqrt(Math.random());
      pts.push([v[0] * 1.08 + Math.cos(a) * r, v[1] * 1.08 + Math.sin(a) * r, j(.08), 5]);
    }
    for (let i = 0; i < nScan; i++) {                       // barrido de escaneo
      const y = 0.95 + j(.02), x = rand(-1.45, 1.45);
      pts.push([x, y, 0.04, 5]);
    }
    return shuffle(pts.map(p => [p[0] * 0.98, p[1] * 0.98 + 0.05, p[2], p[3]]));
  }

  function shapeChaos() {
    const pts = [];
    for (let i = 0; i < COUNT; i++) pts.push([rand(-9, 9), rand(-5, 5), rand(-5, 3), 0]);
    return pts;
  }

  const SHAPES = [shapeCube(), shapeJet(), shapeGlobe(), shapeShield()];
  const CHAOS = shapeChaos();

  /* ---------------- PARTÍCULAS ---------------- */
  const P = CHAOS.map(c => ({
    x: c[0], y: c[1], z: c[2], vx: 0, vy: 0, vz: 0,
    tx: c[0], ty: c[1], tz: c[2],
    k: rand(0.022, 0.04),                 // rigidez del resorte (individual = movimiento orgánico)
    s: rand(0.034, 0.066),                // tamaño
    op: rand(0.55, 1),                    // variación de opacidad
    a: rand(0, TAU),                      // ángulo actual
    va: reduce ? 0.004 : rand(0.018, 0.034), // velocidad angular (se RESTA → antihorario)
    ph: rand(0, TAU),
    seed: Math.random(),
    col: 0, nextCol: 0, colAt: 0,         // color actual / siguiente / instante del cambio
    ox: 0, oy: 0,                         // desplazamiento por repulsión (px)
  }));
  P.forEach(p => { p.col = p.nextCol = ROLE[0][(p.seed * ROLE[0].length) | 0]; });

  /* ---------------- VISTA ---------------- */
  const view = { ox: 0, oy: 0, tox: 0, toy: 0, sc: 1, tsc: 1, sw: 0.4, tsw: 0.4, roll: 0, dim: 1, tdim: 1, t: 0 };
  let current = -1, side = 'right', dimFlag = false;
  const SWAY = [0.16, 0.22, 0.13, 0.26];   // el cubo casi no se balancea: conserva la vista isométrica
  const SCALE = {
    desktop: [1, 1, 1.12, 1],
    tablet:  [1.05, 0.95, 1.08, 1.02],
    phone:   [1.02, 0.86, 1.08, 0.98],
  };

  function applyView(instant) {
    if (current < 0) return;
    if (layout === 'desktop') {
      view.tox = side === 'right' ? W * 0.22 : side === 'left' ? -W * 0.22 : 0;
      view.toy = 0;
    } else {
      view.tox = 0;
      // En celular/tablet la figura sube al tercio superior en el hero; en el resto queda de fondo
      view.toy = side === 'top' ? -(H * 0.5 - (64 + H * (layout === 'phone' ? 0.2 : 0.22))) : -H * 0.04;
    }
    view.tsc = SCALE[layout][current];
    view.tdim = dimFlag ? (layout === 'desktop' ? 0.55 : 0.42) : 1;
    view.tsw = reduce ? 0 : SWAY[current];
    if (instant) { view.ox = view.tox; view.oy = view.toy; view.sc = view.tsc; view.dim = view.tdim; }
  }

  function setShape(idx, opts = {}) {
    if (!SHAPES[idx]) return;
    if (opts.side) side = opts.side;
    if (typeof opts.dim === 'boolean') dimFlag = opts.dim;
    if (idx !== current) {
      const pts = SHAPES[idx];
      const now = performance.now();
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = pts[i];
        p.tx = q[0]; p.ty = q[1]; p.tz = q[2];
        const pal = ROLE[q[3]] || ROLE[0];
        p.nextCol = pal[(p.seed * pal.length) | 0];
        p.colAt = now + rand(80, 900);                    // el color cambia escalonado (chispeo)
        // pequeño impulso tangencial antihorario al iniciar el morph
        p.vx += -p.y * 0.006; p.vy += p.x * 0.006;
      }
      if (current === 0) {                                // vuelve al giro equivalente más cercano (simetría 120°)
        const T3 = TAU / 3;
        let r = ((view.roll % T3) + T3) % T3;
        if (r > T3 / 2) r -= T3;
        view.roll = r;
      }
      current = idx;
    }
    applyView(false);
    document.dispatchEvent(new CustomEvent('shapechange', { detail: { index: idx } }));
  }

  /* ---------------- PUNTERO / TOQUE ---------------- */
  const pointer = { x: -9999, y: -9999, R: 120, mx: 0, my: 0, smx: 0, smy: 0 };
  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY;
    if (e.pointerType === 'mouse') { pointer.mx = e.clientX / W * 2 - 1; pointer.my = e.clientY / H * 2 - 1; }
  }, { passive: true });
  addEventListener('pointerdown', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  const clearPointer = (e) => { if (!e || e.pointerType !== 'mouse') { pointer.x = pointer.y = -9999; } };
  addEventListener('pointerup', clearPointer, { passive: true });
  addEventListener('pointercancel', clearPointer, { passive: true });
  document.addEventListener('mouseleave', () => { pointer.x = pointer.y = -9999; pointer.mx = pointer.my = 0; });
  // En táctil el scroll dispara pointercancel: usamos touchmove para seguir el dedo
  addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) { pointer.x = t.clientX; pointer.y = t.clientY; } }, { passive: true });
  addEventListener('touchend', () => { pointer.x = pointer.y = -9999; }, { passive: true });

  let hidden = document.hidden;
  document.addEventListener('visibilitychange', () => { hidden = document.hidden; });
  let rT;
  addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(resize, 120); });
  resize();

  /* ---------------- BUCLE ---------------- */
  const C120 = Math.cos(TAU / 3), S120 = Math.sin(TAU / 3);
  const TILT = 0.38, TH = 0.95, TB = 0.4;     // base elíptica, alto del ápice, bajada de la base
  let lastT = 0, perfAcc = 0, perfN = 0, perfChecks = 0;

  function frame(t) {
    requestAnimationFrame(frame);
    if (hidden) { lastT = 0; return; }
    const dt = lastT ? Math.min(3, Math.max(0.25, (t - lastT) / 16.667)) : 1;
    lastT = t;

    // Ajuste adaptativo: si el equipo no sostiene ~45 FPS, se dibujan menos triángulos
    if (perfChecks < 6) {
      perfAcc += dt; perfN++;
      if (perfN === 90) {
        if (perfAcc / perfN > 1.35 && active > 650) active = Math.round(active * 0.8);
        perfAcc = 0; perfN = 0; perfChecks++;
      }
    }

    const e = (k) => 1 - Math.pow(1 - k, dt);
    const kv = e(0.08);
    view.ox += (view.tox - view.ox) * kv;
    view.oy += (view.toy - view.oy) * kv;
    view.sc += (view.tsc - view.sc) * kv;
    view.sw += (view.tsw - view.sw) * e(0.05);
    view.dim += (view.tdim - view.dim) * e(0.06);
    view.t += reduce ? 0 : 0.0042 * dt;
    // Cubo: giro lento ANTIHORARIO de la silueta hexagonal; el resto vuelve a 0
    if (current === 0 && !reduce) view.roll += 0.0022 * dt;
    else view.roll += (0 - view.roll) * e(0.04);
    pointer.smx += (pointer.mx - pointer.smx) * e(0.06);
    pointer.smy += (pointer.my - pointer.smy) * e(0.06);

    const tiltK = current === 0 ? 0.3 : 0.55;
    const ry = Math.sin(view.t) * view.sw + (finePointer ? pointer.smx * tiltK : 0);
    const rx = (finePointer ? pointer.smy * 0.35 : 0) + Math.sin(view.t * 0.7) * view.sw * 0.25;
    const cyw = Math.cos(ry), syw = Math.sin(ry), cxp = Math.cos(rx), sxp = Math.sin(rx);
    const cr = Math.cos(view.roll), sr = Math.sin(view.roll);
    const cx0 = W / 2 + view.ox, cy0 = H / 2 + view.oy;
    const damp = Math.pow(0.86, dt);
    const now = performance.now();
    const R = layout === 'desktop' ? 125 : 90, R2 = R * R;
    const breathe = 0.022, tt = t * 0.001;

    for (let b = 0; b < buckets.length; b++) buckets[b].length = 0;

    for (let i = 0; i < active; i++) {
      const p = P[i];
      // 1 · Resorte amortiguado hacia la figura
      const k = p.k * dt;
      p.vx = (p.vx + (p.tx - p.x) * k) * damp;
      p.vy = (p.vy + (p.ty - p.y) * k) * damp;
      p.vz = (p.vz + (p.tz - p.z) * k) * damp;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

      // 2 · Rotación ANTIHORARIA continua sobre su propio eje
      p.a -= p.va * dt;
      if (now >= p.colAt) p.col = p.nextCol;

      // 3 · Proyección 3D → pantalla
      let x = (p.x + Math.sin(tt + p.ph) * breathe) * view.sc;
      let y = (p.y + Math.cos(tt * 0.8 + p.ph) * breathe) * view.sc;
      let z = p.z * view.sc;
      const xr = x * cr - y * sr; y = x * sr + y * cr; x = xr;          // roll (giro en pantalla)
      const x1 = x * cyw + z * syw; let z1 = -x * syw + z * cyw;        // yaw
      const y1 = y * cxp - z1 * sxp; z1 = y * sxp + z1 * cxp;           // pitch
      const d = z1 + CAM;
      if (d < 0.6) continue;
      const f = focal / d;
      let px = cx0 + x1 * f, py = cy0 - y1 * f;

      // 4 · Repulsión suave con cursor / dedo
      const dx = px + p.ox - pointer.x, dy = py + p.oy - pointer.y, q = dx * dx + dy * dy;
      let fx = 0, fy = 0;
      if (q < R2 && q > 0.01) {
        const dist = Math.sqrt(q), force = (R - dist) / R;
        fx = dx / dist * force * 46; fy = dy / dist * force * 46;
        p.a -= force * 0.07 * dt;                                        // acelera el giro antihorario
      }
      p.ox += (fx - p.ox) * e(fx || fy ? 0.18 : 0.06);
      p.oy += (fy - p.oy) * e(fx || fy ? 0.18 : 0.06);
      px += p.ox; py += p.oy;
      if (px < -30 || px > W + 30 || py < -30 || py > H + 30) continue;

      // 5 · Opacidad: profundidad (cara trasera tenue) × variación × atenuación de sección
      const depth = Math.max(0, Math.min(1, (CAM + 2.8 - d) / 5.4));
      const alpha = depth * p.op * view.dim;
      if (alpha < 0.07) continue;
      let lv = Math.round(alpha * (NL - 1) / 0.95);
      if (lv > NL - 1) lv = NL - 1;
      buckets[p.col * NL + lv].push(px, py, p.s * f * SIZE, p.a);
    }

    // 6 · Dibujo agrupado: una sola ruta por color/opacidad
    ctx.clearRect(0, 0, W, H);
    ctx.lineJoin = 'round';
    ctx.lineWidth = layout === 'desktop' ? 0.95 : 0.85;
    for (let bI = 0; bI < buckets.length; bI++) {
      const B = buckets[bI];
      if (!B.length) continue;
      ctx.beginPath();
      for (let n = 0; n < B.length; n += 4) {
        const px = B[n], py = B[n + 1], r = B[n + 2], a = B[n + 3];
        // Pirámide de alambre sobre eje vertical (como en NEXO)
        const c = Math.cos(a), s = Math.sin(a);
        const c1 = c * C120 - s * S120, s1 = s * C120 + c * S120;
        const c2 = c1 * C120 - s1 * S120, s2 = s1 * C120 + c1 * S120;
        const by0 = py + r * TB, rt = r * TILT;
        const Ax = px + c * r,  Ay = by0 + s * rt;
        const Bx = px + c1 * r, By = by0 + s1 * rt;
        const Cx = px + c2 * r, Cy = by0 + s2 * rt;
        const Dy = py - r * TH;
        ctx.moveTo(Ax, Ay); ctx.lineTo(Bx, By); ctx.lineTo(Cx, Cy); ctx.lineTo(Ax, Ay);
        ctx.lineTo(px, Dy); ctx.lineTo(Bx, By);
        ctx.moveTo(px, Dy); ctx.lineTo(Cx, Cy);
      }
      ctx.strokeStyle = STYLES[(bI / NL) | 0][bI % NL];
      ctx.stroke();
    }
  }
  requestAnimationFrame(frame);

  window.TriangleEngine = { setShape, get current() { return current; } };
})();
