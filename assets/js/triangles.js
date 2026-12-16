/* ==================================================================
   MOTOR GEOMÉTRICO InformáticaWeb  (WebGL con respaldo Canvas 2D)
   ------------------------------------------------------------------
   · Triángulos wireframe (pirámide de alambre: base + ápice), igual
     que en NEXO: cada uno montado sobre su propio eje vertical y
     girando continuamente en sentido ANTIHORARIO (angle -= angularVelocity).
   · Figuras = nubes de puntos 3D en perspectiva (la cara trasera se
     desvanece) con morphing por resorte amortiguado entre:
       0 · Notebook con sitio web      1 · Caza estelar "Cóndor" (diseño original)
       2 · Globo terráqueo              3 · Esfera metálica grabada
       4 · "Bito", mascota robot (diseño original)   5 · OVNI   6 · OVNI triangular "Delta"
   · Render WebGL: todos los triángulos en UNA llamada a la GPU por frame
     (como NEXO) → fluido en celulares. Si WebGL no existe, Canvas 2D agrupado.
   · Modo claro/oscuro automático según el sistema (prefers-color-scheme).
   ================================================================== */
(function () {
  'use strict';

  const canvas = document.getElementById('triangle-canvas');
  if (!canvas) return;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const darkMQ = matchMedia('(prefers-color-scheme: dark)');
  const vw0 = Math.min(innerWidth, screen.width || innerWidth);
  const COUNT = vw0 < 400 ? 2000 : vw0 < 768 ? 2400 : vw0 < 1024 ? 3000 : 3600;
  let active = COUNT;                 // baja sola si el equipo no sostiene ~45 FPS
  const CAM = 9;
  const rand = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;

  /* ---------------- COLORES (claro / noche) ---------------- */
  const LIGHT = [
    [29, 78, 216], [2, 132, 199], [18, 21, 28], [75, 82, 98], [225, 29, 72], [217, 119, 6],
    [5, 150, 105], [124, 58, 237], [190, 18, 60], [59, 100, 222], [128, 138, 158], [96, 140, 240],
  ];
  const DARK = [                       // modo noche: rojo NEXO #E3061B y tonos luminosos
    [72, 120, 255], [56, 189, 248], [232, 234, 240], [148, 156, 174], [227, 6, 27], [245, 184, 46],
    [34, 197, 130], [139, 61, 255], [200, 10, 30], [52, 92, 196], [112, 120, 140], [120, 160, 255],
  ];
  let COLORS = darkMQ.matches ? DARK : LIGHT;
  let isDark = darkMQ.matches;
  // Rol de cada punto → colores posibles (elegido con la semilla de la partícula)
  const ROLE = {
    0: [0, 0, 0, 1, 1, 2, 2, 3, 3, 4],  // neutro
    1: [4, 4, 4, 8],                    // acento rojo
    2: [9, 9, 9, 0, 1],                 // océano
    3: [4, 5, 5, 6, 6, 7, 1, 8],        // continentes multicolor
    4: [2, 2, 8, 3],                    // tinta / carmesí
    5: [1, 1, 11],                      // eléctrico (cara iluminada)
    6: [0, 0, 0, 9],                    // cobalto (cara media)
    7: [2, 2, 2, 3],                    // tinta (sombra / contornos)
    8: [10, 10, 3, 11],                 // acero (paneles)
    9: [5, 5, 4],                       // cobre (pistas del chip)
    10: [10],                           // plata iluminada
    11: [3],                            // plata en sombra / casco oscuro
    12: [10, 3],                        // plata media
  };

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

  /* ---------- utilidades geométricas de precisión ---------- */
  // n puntos repartidos PAREJO a lo largo de una lista de segmentos 3D
  function onSegs(segs, n, jit = 0.012) {
    const L = segs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    const tot = L.reduce((s, x) => s + x, 0), out = [];
    for (let i = 0; i < n; i++) {
      let d = (i + Math.random()) / n * tot, k = 0;
      while (k < L.length - 1 && d > L[k]) { d -= L[k]; k++; }
      const p = lerp3(segs[k][0], segs[k][1], L[k] ? d / L[k] : 0);
      out.push([p[0] + j(jit), p[1] + j(jit), p[2] + j(jit)]);
    }
    return out;
  }
  const ring = (poly, z = 0) => poly.map((p, i) => [[p[0], p[1], z], [poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1], z]]);
  function inPoly(x, y, poly) {
    let c = false;
    for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
      const [xi, yi] = poly[i], [xk, yk] = poly[k];
      if ((yi > y) !== (yk > y) && x < (xk - xi) * (y - yi) / (yk - yi) + xi) c = !c;
    }
    return c;
  }
  // n puntos parejos dentro de un polígono 2D (con filtro opcional)
  function fillPoly(n, poly, keep = () => true) {
    const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let probe = evenRect(4000, x0, x1, y0, y1).filter(([x, y]) => inPoly(x, y, poly) && keep(x, y)).length / 4000;
    probe = Math.max(0.02, probe);
    return fit(evenRect(Math.round(n / probe * 1.04), x0, x1, y0, y1).filter(([x, y]) => inPoly(x, y, poly) && keep(x, y)), n);
  }
  const scalePoly = (poly, s) => poly.map(([x, y]) => [x * s, y * s]);
  const tag = (arr, role) => arr.map(p => [p[0], p[1], p[2] || 0, role]);

  /* ============ FIGURA 0 · NOTEBOOK CON SITIO WEB EN PANTALLA ============
     Laptop 3D en vista 3/4: pantalla con una web (barra de navegación, titular,
     imagen, botón rojo y tarjetas), teclado con teclas y touchpad. */
  function shapeLaptop() {
    const pts = [];
    const SW = 3.7, SH = 2.35, HY = -0.95, HZ = 0.35, TILT = 0.2;   // pantalla: ancho, alto, bisagra, inclinación
    const scr = (u, v, dz = 0) => [u, HY + v * Math.cos(TILT), HZ + v * Math.sin(TILT) - dz];   // u∈[-SW/2,SW/2], v∈[0,SH]
    const deck = (u, w) => [u, HY - 0.02, HZ - w];                                              // w∈[0,DD] hacia la cámara
    const DD = 2.35;
    const add = (p, role) => pts.push([p[0], p[1], p[2], role]);
    const rectFill = (n, x0, x1, y0, y1, role, dz = 0.01) => { for (const [u, v] of evenRect(n, x0, x1, y0, y1)) add(scr(u, v, dz), role); };
    const rectLine = (n, x0, x1, y0, y1, role, f = scr) => {
      for (const p of onSegs([[[x0, y0, 0], [x1, y0, 0]], [[x1, y0, 0], [x1, y1, 0]], [[x1, y1, 0], [x0, y1, 0]], [[x0, y1, 0], [x0, y0, 0]]], n, 0.004)) add(f(p[0], p[1], 0.012), role);
    };
    const N = (k) => Math.round(COUNT * k);
    const hw = SW / 2;
    // carcasa de la pantalla (marco doble) y fondo tenue
    rectLine(N(0.07), -hw, hw, 0, SH, 7);
    rectLine(N(0.05), -hw + 0.12, hw - 0.12, 0.12, SH - 0.1, 7);
    rectFill(N(0.1), -hw + 0.14, hw - 0.14, 0.14, SH - 0.12, 8, 0.002);
    // web en pantalla
    const L = -hw + 0.3, Rr = hw - 0.3, top = SH - 0.22;
    rectFill(N(0.035), L, Rr, top - 0.16, top, 7);                         // barra de navegación
    rectFill(N(0.012), L, L + 0.18, top - 0.13, top - 0.03, 1, 0.02);      // logo
    for (let k = 0; k < 4; k++) rectFill(N(0.006), Rr - 1.25 + k * 0.32, Rr - 1.03 + k * 0.32, top - 0.1, top - 0.06, 5, 0.02); // menú
    rectFill(N(0.06), L, L + 1.45, top - 0.5, top - 0.32, 7, 0.02);         // titular (2 líneas)
    rectFill(N(0.045), L, L + 1.05, top - 0.74, top - 0.58, 7, 0.02);
    rectFill(N(0.03), L, L + 1.25, top - 0.88, top - 0.82, 8, 0.02);       // bajada
    rectFill(N(0.03), L, L + 0.62, top - 1.18, top - 0.98, 1, 0.025);      // botón CTA rojo
    rectFill(N(0.09), L + 1.75, Rr, top - 1.2, top - 0.3, 6, 0.02);        // imagen hero (cobalto)
    for (let k = 0; k < 3; k++) {                                          // 3 tarjetas
      const cw = (Rr - L - 0.3) / 3, x0 = L + k * (cw + 0.15);
      rectLine(N(0.022), x0, x0 + cw, 0.34, top - 1.4, 5);
      rectFill(N(0.008), x0 + 0.1, x0 + cw * 0.6, top - 1.58, top - 1.52, 7, 0.02);
    }
    // base: borde, teclado y touchpad
    const dl = (u, w) => deck(u, w);
    rectLine(N(0.06), -hw, hw, 0, DD, 7, (u, w) => dl(u, w));
    for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) {             // teclas
      const kw = (SW - 0.7) / 12, x0 = -hw + 0.35 + c * kw, w0 = 0.22 + r * 0.24;
      for (const [u, w] of evenRect(Math.max(2, N(0.0017)), x0 + 0.03, x0 + kw - 0.03, w0, w0 + 0.17)) add(dl(u, w), r === 3 && c > 3 && c < 8 ? 8 : 8);
    }
    rectLine(N(0.03), -0.6, 0.6, 1.32, 2.12, 7, (u, w) => dl(u, w));       // touchpad
    // bisagra
    for (const p of onSegs([[[-hw + 0.3, 0, 0], [hw - 0.3, 0, 0]]], N(0.02), 0.01)) add(dl(p[0], -0.02), 7);
    return shuffle(fit(pts, COUNT).map(p => {
      const q = rot([p[0] * 0.92, p[1] * 0.92, p[2] * 0.92, p[3]], -0.42, 0.3);
      return [q[0], q[1] + 0.15, q[2], q[3]];
    }));
  }

  /* ============ FIGURA 1 · CAZA ESTELAR "CÓNDOR" (diseño original) ============
     Fuselaje volumétrico con cabina de cristal, alas en flecha con góndolas de
     motor en las puntas, canards, deriva dorsal, franjas rojas y estela. */
  function shapeFighter() {
    const pts = [];
    const N = (k) => Math.round(COUNT * k);
    const add = (x, y, z, role) => pts.push([x, y, z, role]);
    // superficie de revolución pareja: n puntos según el radio r(x) a lo largo de [x0, x1]
    function lathe(n, x0, x1, rFn, cy, cz, roleFn, sy = 1) {
      let tot = 0; const STEPS = 60, ws = [];
      for (let i = 0; i < STEPS; i++) { const r = rFn(x0 + (i + 0.5) / STEPS * (x1 - x0)); ws.push(r); tot += r; }
      for (let i = 0; i < n; i++) {
        let d = Math.random() * tot, k = 0;
        while (k < STEPS - 1 && d > ws[k]) { d -= ws[k]; k++; }
        const x = x0 + (k + Math.random()) / STEPS * (x1 - x0), r = rFn(x), a = (i * 2.399963) % TAU;
        add(x, cy + Math.sin(a) * r * sy, cz + Math.cos(a) * r, roleFn(x, a));
      }
    }
    // fuselaje: nariz afilada → cuerpo → cola
    const body = (x) => x > 1.3 ? 0.34 * Math.pow(Math.max(0, (2.7 - x) / 1.4), 0.7) : x < -1.6 ? 0.34 * (0.6 + 0.4 * (x + 2.1) / 0.5) : 0.34;
    lathe(N(0.3), -2.1, 2.7, body, 0, 0, (x, a) => {
      const top = Math.sin(a) > 0.2;
      if (x > 0.5 && x < 1.45 && top && Math.cos(a) > -0.75 && Math.cos(a) < 0.75) return 6;  // cabina (cristal)
      if (Math.abs(x - 0.25) < 0.06 || Math.abs(x + 1.0) < 0.05) return 7;                     // juntas de panel
      if (x > 1.75 && x < 1.95) return 1;                                                       // franja roja en la nariz
      return 8;
    }, 0.85);
    // marco de la cabina
    for (const p of onSegs([[[0.5, 0.31, -0.2], [1.45, 0.24, -0.12]], [[0.5, 0.31, 0.2], [1.45, 0.24, 0.12]], [[0.5, 0.31, -0.2], [0.5, 0.31, 0.2]]], N(0.025), 0.01)) add(p[0], p[1], p[2], 7);
    // alas en flecha (superficie + bordes) con franja roja
    for (const s of [1, -1]) {
      const W = [[0.6, 0.3 * s], [-1.3, 0.3 * s], [-1.75, 2.15 * s], [-1.05, 2.15 * s]];
      const poly = W.map(([x, z]) => [x, z]);
      for (const [x, z] of fillPoly(N(0.13), poly)) {
        const az = Math.abs(z), stripe = az > 1.45 && az < 1.7;
        const panel = Math.abs(((x + az * 0.75) / 0.55) % 1) < 0.07;
        add(x, -0.05 - az * 0.03, z, stripe ? 1 : panel ? 7 : 8);
      }
      for (const p of onSegs(ring(poly).map(([a, b]) => [[a[0], -0.05 - Math.abs(a[1]) * 0.03, a[1]], [b[0], -0.05 - Math.abs(b[1]) * 0.03, b[1]]]), N(0.05), 0.006)) add(p[0], p[1], p[2], 7);
      // góndola de motor en la punta del ala
      lathe(N(0.065), -2.15, -0.75, (x) => x > -0.95 ? 0.17 * Math.max(0.2, (-0.75 - x) / 0.2) : 0.17, -0.12, 2.25 * s, (x) => x < -2.0 ? 7 : 8);
      for (let i = 0, n = N(0.02); i < n; i++) {                       // tobera encendida
        const a = rand(0, TAU), r = 0.15 * Math.sqrt(Math.random());
        add(-2.17, -0.12 + Math.sin(a) * r, 2.25 * s + Math.cos(a) * r, 1);
      }
      // canard
      for (const [x, z] of fillPoly(N(0.02), [[1.6, 0.28 * s], [1.05, 0.28 * s], [1.0, 0.85 * s]])) add(x, 0, z, 8);
    }
    // deriva dorsal
    const fin = [[-0.9, 0.3], [-2.0, 0.3], [-2.05, 1.15], [-1.7, 1.15]];
    for (const [x, y] of fillPoly(N(0.04), fin)) add(x, y, 0, Math.abs(y - 0.95) < 0.07 ? 1 : 8);
    for (const p of onSegs(ring(fin), N(0.02), 0.005)) add(p[0], p[1], 0, 7);
    // motor central encendido
    for (let i = 0, n = N(0.02); i < n; i++) { const a = rand(0, TAU), r = 0.2 * Math.sqrt(Math.random()); add(-2.12, Math.sin(a) * r, Math.cos(a) * r, 1); }
    // estelas de los 3 motores
    const nTrail = COUNT - pts.length;
    const src = [[0, 0], [-0.12, 2.25], [-0.12, -2.25]];
    for (let i = 0; i < nTrail; i++) {
      const [y0, z0] = src[i % 3], t = Math.pow(Math.random(), 0.8);
      add(-2.25 - t * 1.5, y0 + j(0.03 + t * 0.12), z0 + j(0.03 + t * 0.12), t < 0.3 ? 1 : 5);
    }
    return shuffle(fit(pts, COUNT).map(p => {
      const q = rot([p[0] * 0.92, p[1] * 0.92, p[2] * 0.92, p[3]], -0.55, 0.85);
      return [q[0] + 0.35, q[1] + 0.05, q[2], q[3]];
    }));
  }

  /* ============ FIGURA 4 · "BITO", MASCOTA ROBOT DE InformáticaWeb (diseño original) ============
     Cabeza tipo monitor con visor y ojos rojos, antena, auriculares, cuerpo
     flotante con pantalla </> en el pecho, manos flotantes (una saluda) y propulsor. */
  function shapeRobot() {
    const pts = [];
    const N = (k) => Math.round(COUNT * k);
    const add = (x, y, z, role) => pts.push([x, y, z, role]);
    const sup = (x, y, a, b, e = 4) => Math.pow(Math.abs(x / a), e) + Math.pow(Math.abs(y / b), e) <= 1;
    // --- cabeza: frente redondeada (superelipse) + costados con profundidad ---
    const HY = 1.05, HA = 0.95, HB = 0.66, HZ = -0.5;
    const eye = (x, y) => sup(x + 0.3, y - HY - 0.02, 0.13, 0.19, 2) || sup(x - 0.3, y - HY - 0.02, 0.13, 0.19, 2);
    const visor = (x, y) => sup(x, y - HY, 0.72, 0.4);
    for (const [x, y] of evenRect(N(0.3), -HA, HA, HY - HB, HY + HB)) {
      if (!sup(x, y - HY, HA, HB)) continue;
      const bulge = -0.08 * (1 - (x * x) / (HA * HA));
      if (eye(x, y)) add(x, y, HZ + bulge - 0.03, 1);
      else if (visor(x, y)) add(x, y, HZ + bulge + 0.02, 7);
      else add(x, y, HZ + bulge, 8);
    }
    // contorno del visor (brillo)
    for (let i = 0, n = N(0.03); i < n; i++) {
      const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a);
      const r = 1 / Math.pow(Math.pow(Math.abs(c / 0.72), 4) + Math.pow(Math.abs(s / 0.4), 4), 0.25);
      add(c * r, HY + s * r, HZ - 0.1, 5);
    }
    // costados de la cabeza (banda extruida hacia atrás)
    for (let i = 0, n = N(0.1); i < n; i++) {
      const a = Math.random() * TAU, c = Math.cos(a), s = Math.sin(a);
      const r = 1 / Math.pow(Math.pow(Math.abs(c / HA), 4) + Math.pow(Math.abs(s / HB), 4), 0.25);
      add(c * r, HY + s * r, HZ + Math.random() * 0.75, Math.random() < 0.35 ? 7 : 8);
    }
    // auriculares laterales (discos)
    for (const sx of [1, -1]) for (let i = 0, n = N(0.025); i < n; i++) {
      const a = Math.random() * TAU, r = 0.22 * Math.sqrt(Math.random());
      add(sx * (HA + 0.05), HY + Math.sin(a) * r, -0.15 + Math.cos(a) * r, r > 0.17 ? 7 : 6);
    }
    // antena con punta roja
    for (const p of onSegs([[[0.2, HY + HB, -0.15], [0.38, HY + HB + 0.5, -0.15]]], N(0.015), 0.01)) add(p[0], p[1], p[2], 7);
    for (let i = 0, n = N(0.02); i < n; i++) {
      const a = rand(0, TAU), b = Math.acos(rand(-1, 1)), r = 0.1;
      add(0.4 + Math.sin(b) * Math.cos(a) * r, HY + HB + 0.58 + Math.sin(b) * Math.sin(a) * r, -0.15 + Math.cos(b) * r, 1);
    }
    // cuello
    for (let i = 0, n = N(0.015); i < n; i++) { const a = rand(-Math.PI / 2, Math.PI / 2); add(Math.sin(a) * 0.2, HY - HB - 0.06 + j(0.03), -Math.cos(a) * 0.2 - 0.1, 7); }
    // --- cuerpo: cápsula flotante (superficie de revolución, cara frontal) ---
    const BY0 = -1.45, BY1 = 0.25;
    const rB = (y) => { const t = (y - BY0) / (BY1 - BY0); return 0.72 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, 0.12 + t * 0.8))), 0.6); };
    const screen = (x, y) => sup(x, y + 0.55, 0.42, 0.3);
    for (const [x, y] of evenRect(N(0.24), -0.75, 0.75, BY0, BY1)) {
      const r = rB(y);
      if (Math.abs(x) > r) continue;
      const z = -Math.sqrt(Math.max(0, r * r - x * x)) - 0.1;
      add(x, y, z, screen(x, y) ? 6 : Math.abs(y + 1.0) < 0.03 ? 7 : 8);
    }
    // silueta del cuerpo
    for (let i = 0, n = N(0.04); i < n; i++) { const y = rand(BY0, BY1), s = i % 2 ? 1 : -1; add(s * rB(y), y, -0.1, 7); }
    // glifo </> en la pantalla del pecho
    const g = [[[-0.28, -0.55], [-0.14, -0.43]], [[-0.28, -0.55], [-0.14, -0.67]], [[0.28, -0.55], [0.14, -0.43]], [[0.28, -0.55], [0.14, -0.67]], [[0.06, -0.4], [-0.06, -0.7]]];
    const zS = (x, y) => -Math.sqrt(Math.max(0, rB(y) ** 2 - x * x)) - 0.16;
    for (const p of onSegs(g.map(([a, b]) => [[a[0], a[1], 0], [b[0], b[1], 0]]), N(0.04), 0.006)) add(p[0], p[1], zS(p[0], p[1]), 1);
    // --- manos flotantes: izquierda en reposo, derecha saludando ---
    const hand = (cx, cy, n, role) => { for (let i = 0; i < n; i++) { const a = rand(0, TAU), b = Math.acos(rand(-1, 1)); add(cx + Math.sin(b) * Math.cos(a) * 0.2, cy + Math.sin(b) * Math.sin(a) * 0.25, -0.25 + Math.cos(b) * 0.2, role); } };
    hand(-1.08, -0.65, N(0.035), 6);
    hand(1.12, 0.2, N(0.035), 6);
    for (let i = 0, n = N(0.015); i < n; i++) { const a = rand(-0.5, 0.9); add(1.12 + Math.cos(a) * 0.42, 0.2 + Math.sin(a) * 0.42, -0.25, 5); } // gesto de saludo
    // --- propulsor: llama que se abre hacia abajo ---
    const nJet = COUNT - pts.length;
    for (let i = 0; i < nJet; i++) {
      const t = Math.pow(Math.random(), 0.9), a = rand(0, TAU), r = 0.08 + t * 0.32 * Math.random();
      add(Math.cos(a) * r, BY0 - 0.08 - t * 0.9, Math.sin(a) * r * 0.6 - 0.2, t < 0.35 ? 1 : 5);
    }
    return shuffle(fit(pts, COUNT).map(p => {
      const q = rot([p[0] * 1.05, p[1] * 1.05, p[2] * 1.05, p[3]], 0.32, 0.08);
      return [q[0], q[1] + 0.1, q[2], q[3]];
    }));
  }

  /* ============ FIGURA 2 · GLOBO TERRÁQUEO + RUTAS DESDE CHILE ============ */
  const landBits = (() => {
    try { return Uint8Array.from(atob(window.LAND_MASK || ''), ch => ch.charCodeAt(0)); } catch (_) { return new Uint8Array(0); }
  })();
  function isLand(lat, lon) {
    if (!landBits.length) return Math.sin(lon * 0.07) * Math.cos(lat * 0.09) + Math.cos((lon - lat) * 0.05) * 0.5 > 0.35;
    const r = Math.min(119, Math.max(0, Math.floor((90 - lat) / 1.5)));
    const c = Math.min(239, Math.max(0, Math.floor((lon + 180) / 1.5)));
    const i = r * 240 + c;
    return (landBits[i >> 3] >> (7 - (i & 7))) & 1;
  }
  function shapeGlobe() {
    const R = 2.45, LON0 = -66, TILT = 0.36, D2R = Math.PI / 180;
    const ct = Math.cos(TILT), st = Math.sin(TILT);
    function lattice(M) {
      const land = [], ocean = [];
      for (const [x, y2] of evenRect(M, -R, R, -R, R)) {
        const q = x * x + y2 * y2;
        if (q > R * R * 0.995) continue;
        const z2 = -Math.sqrt(R * R - q);
        const y = y2 * ct + z2 * st, z = -y2 * st + z2 * ct;
        const lat = Math.asin(Math.max(-1, Math.min(1, y / R))) / D2R;
        let lon = Math.atan2(x, -z) / D2R + LON0;
        lon = ((lon + 540) % 360) - 180;
        const L = lat > -62 && isLand(lat, lon);
        (L ? land : ocean).push([x * (L ? 1.012 : 1), y2 * (L ? 1.012 : 1), z2 * (L ? 1.012 : 1), L ? 3 : 2]);
      }
      return { land, ocean };
    }
    // lat/lon → punto en pantalla (inverso exacto del mapeo anterior)
    const geo = (lat, lon, r = R) => {
      const la = lat * D2R, lo = (lon - LON0) * D2R;
      const x = r * Math.cos(la) * Math.sin(lo), y = r * Math.sin(la), z = -r * Math.cos(la) * Math.cos(lo);
      return [x, y * ct - z * st, y * st + z * ct];
    };
    const HOME = [-33.45, -70.66];                                     // Santiago de Chile
    const DEST = [[25.76, -80.19], [40.42, -3.7], [19.43, -99.13], [-23.55, -46.63], [4.71, -74.07], [40.71, -74.0]];
    const nArc = 0, nCity = 0;   // globo limpio, sin elementos alrededor
    const nSphere = COUNT - nArc - nCity;
    const probe = lattice(12000), fl = Math.max(0.05, probe.land.length / 12000), fo = Math.max(0.05, probe.ocean.length / 12000);
    const nL = Math.round(nSphere * 0.46), nO = nSphere - nL;
    const land = fit(lattice(Math.round(nL / fl)).land, nL);
    const ocean = fit(lattice(Math.round(nO / fo)).ocean, nO);
    // arcos de conexión (gran círculo elevado sobre la superficie)
    const arcs = [];
    for (let i = 0; i < nArc; i++) {
      const d = DEST[i % DEST.length], t = (i / nArc * DEST.length) % 1;
      const a = geo(HOME[0], HOME[1], 1), b = geo(d[0], d[1], 1);
      const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), w = Math.acos(dot) || 1e-3;
      const k1 = Math.sin((1 - t) * w) / Math.sin(w), k2 = Math.sin(t * w) / Math.sin(w);
      const lift = R * (1 + 0.32 * Math.sin(Math.PI * t) * Math.min(1, w));
      arcs.push([(a[0] * k1 + b[0] * k2) * lift, (a[1] * k1 + b[1] * k2) * lift, (a[2] * k1 + b[2] * k2) * lift, (t * 9 % 1) < 0.65 ? 1 : 5]);
    }
    const cities = [];
    [HOME, ...DEST].forEach((c, ci) => {
      for (let i = 0; i < Math.ceil(nCity / 7); i++) {
        const p = geo(c[0] + j(1.6), c[1] + j(1.6), R * 1.02);
        cities.push([p[0], p[1], p[2], ci === 0 ? 1 : 7]);
      }
    });
    return shuffle(fit(land.concat(ocean, arcs, cities), COUNT));
  }

  /* ============ FIGURA 3 · ESFERA METÁLICA GRABADA (inspirada en la esfera de Buga) ============
     Diseño propio: esfera plateada tenue con grabados gruesos y brillantes —
     estrella de 5 arcos, triángulos y círculos en las puntas— y un chip central
     con pistas de cobre. */
  function shapeSphere() {
    const R = 2.25;
    const ANG = Array.from({ length: 5 }, (_, k) => -Math.PI / 2 + k * TAU / 5);
    const band = (x, y) => ANG.some(a => Math.abs(Math.hypot(x - Math.cos(a) * R * 1.3, y - Math.sin(a) * R * 1.3) - R * 0.98) < R * 0.06);
    const mark = (x, y) => ANG.some(a => {
      const b = a + Math.PI / 5, tx = Math.cos(b) * R * 0.74, ty = Math.sin(b) * R * 0.74, rr = R * 0.13;
      const lx = x - tx, ly = y - ty;
      const u = -(lx * Math.cos(b) + ly * Math.sin(b)), v = -lx * Math.sin(b) + ly * Math.cos(b);   // u: hacia el centro
      const tri = u > -rr * 0.55 && u < rr && Math.abs(v) < (rr - u) * 0.62;
      const hole = u > -rr * 0.25 && u < rr * 0.5 && Math.abs(v) < (rr * 0.5 - u) * 0.45;
      const cx = Math.cos(a) * R * 0.8, cy = Math.sin(a) * R * 0.8, dc = Math.hypot(x - cx, y - cy);
      return (tri && !hole) || (dc < R * 0.085 && dc > R * 0.045);
    });
    const ringIns = (x, y) => { const r = Math.hypot(x, y) / R; return (Math.abs(r - 0.47) < 0.012) || (Math.abs(r - 0.6) < 0.012); };
    const chipC = (x, y) => {
      const m = Math.max(Math.abs(x), Math.abs(y)), s = R * 0.17;
      if (m < s && m > s * 0.8) return 7;
      if (m < s * 0.5 && m > s * 0.3) return 9;
      const r = Math.hypot(x, y) / R, a = Math.atan2(y, x), k = Math.round(a / (TAU / 12)), ak = k * TAU / 12;
      if (r > 0.2 && r < 0.4 && Math.abs(a - ak) * r * R < 0.035) return 9;            // pistas
      if (Math.hypot(x - Math.cos(ak) * R * 0.41, y - Math.sin(ak) * R * 0.41) < R * 0.045) return 1;   // terminales
      return 0;
    };
    const surf = [], engr = [], circ = [];
    for (const [x, y] of evenRect(Math.round(COUNT * 3), -R, R, -R, R)) {
      const q = x * x + y * y; if (q > R * R * 0.985) continue;
      const z = -Math.sqrt(R * R - q);
      const c = chipC(x, y);
      if (c) circ.push([x, y, z, c]);
      else if (band(x, y) || mark(x, y) || ringIns(x, y)) engr.push([x, y, z, 7]);
      else surf.push([x, y, z, (x * -0.45 + y * 0.55) / R > 0.25 ? 10 : 11]);
    }
    // cara posterior: esfera completa, así el contorno queda redondo al girar
    const back = [];
    for (let i = 0, n = Math.round(COUNT * 0.3); i < n; i++) {
      const u = rand(-1, 1), a = rand(0, TAU), r = Math.sqrt(1 - u * u);
      const x = Math.cos(a) * r * R, y = Math.sin(a) * r * R, z = Math.abs(u) * R;
      back.push([x, y, z, 11]);
    }
    // contorno: puntos en el ecuador visual, repartidos por toda la esfera cerca del borde
    const rim = [];
    for (let i = 0, n = Math.round(COUNT * 0.06); i < n; i++) {
      const a = (i / n) * TAU, t = rand(-0.18, 0.18);
      rim.push([Math.cos(a) * Math.cos(t) * R, Math.sin(a) * Math.cos(t) * R, Math.sin(t) * R, 7]);
    }
    const pts = [...fit(surf, Math.round(COUNT * 0.2)), ...fit(engr, Math.round(COUNT * 0.3)), ...fit(circ, Math.round(COUNT * 0.14)), ...back, ...rim];
    return shuffle(fit(pts, COUNT));
  }

  /* ============ FIGURA 5 · OVNI (platillo volador genérico) ============
     Platillo lenticular con cúpula de cristal, anillo de luces y haz de luz. */
  function shapeUFO() {
    const pts = [], R = 2.1;
    const N = (k) => Math.round(COUNT * k);
    const add = (x, y, z, role) => pts.push([x, y, z, role]);
    // casco superior (visto desde arriba) con anillos de paneles
    for (const [x, z] of evenRect(N(0.36), -R, R, -R, R)) {
      const r = Math.hypot(x, z) / R; if (r > 1 || r < 0.33) continue;
      const y = 0.38 * (1 - r * r);
      const seam = Math.abs(r - 0.62) < 0.018 || Math.abs(r - 0.86) < 0.016 || Math.abs(Math.sin(Math.atan2(z, x) * 8)) < 0.06 && r > 0.62;
      add(x, y, z, seam ? 7 : r > 0.86 ? 10 : 8);
    }
    // casco inferior
    for (const [x, z] of evenRect(N(0.14), -R, R, -R, R)) {
      const r = Math.hypot(x, z) / R; if (r > 1) continue;
      add(x, -0.2 * (1 - r * r), z, r < 0.3 ? 6 : 11);
    }
    // cúpula de cristal
    for (let i = 0, n = N(0.17); i < n; i++) {
      const a = rand(0, TAU), c = Math.sqrt(Math.random()), rr = 0.75 * c;
      const y = 0.32 + Math.sqrt(Math.max(0, 0.75 * 0.75 - rr * rr)) * 0.85;
      add(Math.cos(a) * rr, y, Math.sin(a) * rr, Math.abs(Math.cos(a) + 0.7) < 0.12 && c > 0.4 ? 11 : 6);
    }
    // anillo de luces en el borde (rojo / cian alternado)
    for (let i = 0, n = N(0.09); i < n; i++) {
      const k = i % 18, a = k / 18 * TAU + j(0.04), rr = R * 1.0 + j(0.03);
      add(Math.cos(a) * rr, j(0.04), Math.sin(a) * rr, k % 2 ? 1 : 5);
    }
    // borde nítido
    for (let i = 0, n = N(0.06); i < n; i++) { const a = (i / n) * TAU; add(Math.cos(a) * R * 1.02, 0, Math.sin(a) * R * 1.02, 7); }
    // haz de luz (cono hacia abajo, más tenue al alejarse)
    const nBeam = COUNT - pts.length;
    for (let i = 0; i < nBeam; i++) {
      const t = Math.pow(Math.random(), 0.75), a = rand(0, TAU), rad = (0.35 + t * 1.1) * Math.sqrt(Math.random());
      add(Math.cos(a) * rad, -0.25 - t * 2.1, Math.sin(a) * rad, t < 0.15 ? 11 : 5);
    }
    // inclinación: vista ligeramente desde arriba y platillo ladeado
    return shuffle(fit(pts, COUNT).map(p => {
      const q = rot([p[0] * 0.95, p[1] * 0.95, p[2] * 0.95, p[3]], 0.2, 0.42);
      const c = Math.cos(-0.14), s = Math.sin(-0.14);
      return [q[0] * c - q[1] * s, q[0] * s + q[1] * c + 0.45, q[2], q[3]];
    }));
  }

  /* ============ FIGURA 6 · OVNI TRIANGULAR "DELTA" ============
     Casco triangular oscuro con grosor, tres luces en las esquinas y disco
     central anaranjado con anillos concéntricos. Vista desde abajo en perspectiva. */
  function shapeDelta() {
    const pts = [];
    const N = (k) => Math.round(COUNT * k);
    const V = [[-2.35, 1.35], [2.75, 0.35], [-1.0, -1.85]];
    const add = (x, y, z, role) => pts.push([x, y, z, role]);
    // casco inferior (cara visible)
    for (const [x, y] of fillPoly(N(0.4), V)) add(x, y, 0, 11);
    // canto con grosor
    for (const p of onSegs(ring(V), N(0.12), 0.006)) add(p[0], p[1], 0, 7);
    for (const p of onSegs(ring(V), N(0.1), 0.006)) add(p[0], p[1], 0.18 + Math.random() * 0.12, 7);
    // luces en las esquinas (núcleo + halo)
    const cx = (V[0][0] + V[1][0] + V[2][0]) / 3, cy = (V[0][1] + V[1][1] + V[2][1]) / 3;
    for (const v of V) {
      const lx = v[0] + (cx - v[0]) * 0.2, ly = v[1] + (cy - v[1]) * 0.2;
      for (let i = 0, n = N(0.04); i < n; i++) { const a = rand(0, TAU), r = 0.2 * Math.sqrt(Math.random()); add(lx + Math.cos(a) * r, ly + Math.sin(a) * r * 0.75, -0.04, 5); }
      for (let i = 0, n = N(0.015); i < n; i++) { const a = rand(0, TAU), r = rand(0.26, 0.4); add(lx + Math.cos(a) * r, ly + Math.sin(a) * r * 0.75, -0.04, 11 + 0 * i); }
    }
    // disco central anaranjado con anillos concéntricos
    const nDisc = COUNT - pts.length;
    for (let i = 0; i < nDisc; i++) {
      const ringI = i % 6, r = 0.12 + ringI * 0.085 + j(0.012), a = rand(0, TAU);
      add(cx + 0.15 + Math.cos(a) * r, cy + 0.1 + Math.sin(a) * r * 0.62, -0.05, ringI % 2 ? 9 : 1);
    }
    return shuffle(fit(pts, COUNT).map(p => {
      const q = rot([p[0] * 0.98, p[1] * 0.98, p[2], p[3]], 0.18, -0.55);
      return [q[0] - 0.1, q[1] + 0.25, q[2], q[3]];
    }));
  }

  /* ============ FIGURA 7 · ESCUDO WEB ============
     Escudo heráldico clásico: borde metálico biselado, campo plateado en dos
     tonos, banda horizontal con remaches y emblema central con el glifo </>. */
  function heater(W, top, mid, bot, cx = 0, cy = 0) {
    const P = [];
    for (let i = 0; i <= 10; i++) { const x = -W + 2 * W * i / 10; P.push([x, top + 0.06 * (1 - (x / W) ** 2)]); }
    const half = [];
    for (let i = 0; i <= 16; i++) {                       // costado derecho → punta (Bézier cuadrática)
      const t = i / 16, u = 1 - t;
      half.push([u * u * W + 2 * u * t * W * 0.97 + t * t * 0, u * u * mid + 2 * u * t * (bot * 0.55) + t * t * bot]);
    }
    P.push(...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y]));
    return P.map(([x, y]) => [x + cx, y + cy]);
  }
  function shapeShield() {
    const pts = [], N = (k) => Math.round(COUNT * k);
    const W = 1.85;
    const bulge = (x, y) => -0.42 * (1 - (x / W) ** 2) - 0.12 * (1 - ((y + 0.1) / 2.4) ** 2);
    const add = (x, y, role, dz = 0) => pts.push([x, y, bulge(x, y) + dz, role]);
    const OUT = heater(W, 2.15, 0.3, -2.5), IN = heater(W * 0.86, 1.88, 0.3, -2.12);
    const B0 = 0.28, B1 = 0.92;                                   // banda horizontal
    const EM = heater(0.62, 1.22, 0.55, -0.42);                   // emblema central
    const inBand = (y) => y > B0 && y < B1;
    // borde biselado (entre contorno exterior e interior)
    for (const [x, y] of fillPoly(N(0.17), OUT, (x, y) => !inPoly(x, y, IN))) add(x, y, x < 0 ? 10 : 12, -0.05);
    for (const p of onSegs(ring(OUT), N(0.07), 0.006)) add(p[0], p[1], 7, -0.05);
    for (const p of onSegs(ring(IN), N(0.05), 0.006)) add(p[0], p[1], 7, -0.03);
    // campo en dos tonos, sin banda ni emblema
    for (const [x, y] of fillPoly(N(0.34), IN, (x, y) => !inBand(y) && !inPoly(x, y, EM))) add(x, y, x < 0 ? 10 : 11);
    // costura vertical
    for (let i = 0, n = N(0.025); i < n; i++) { const y = rand(-2.05, 1.85); if (!inBand(y) && !inPoly(0, y, EM)) add(j(0.01), y, 7); }
    // banda (cobalto) con cantos y remaches
    const bandPoly = [[-W * 0.86, B0], [W * 0.86, B0], [W * 0.86, B1], [-W * 0.86, B1]];
    for (const [x, y] of fillPoly(N(0.1), bandPoly, (x, y) => !inPoly(x, y, EM))) add(x, y, 6, -0.03);
    for (const y of [B0, B1]) for (const p of onSegs([[[-W * 0.86, y, 0], [W * 0.86, y, 0]]], N(0.025), 0.005)) add(p[0], p[1], 7, -0.04);
    for (const rx of [-1.3, -0.95, 0.95, 1.3]) {
      for (let i = 0, n = N(0.009); i < n; i++) { const a = rand(0, TAU), r = 0.075 * Math.sqrt(Math.random()); add(rx + Math.cos(a) * r, (B0 + B1) / 2 + Math.sin(a) * r, 1, -0.06); }
    }
    // emblema: relleno oscuro, contorno y glifo </>
    for (const [x, y] of fillPoly(N(0.06), EM)) add(x, y, 11, -0.09);
    for (const p of onSegs(ring(EM), N(0.04), 0.004)) add(p[0], p[1], 7, -0.1);
    const g = (x, y) => [x, 0.42 + y, 0];
    const glyph = [
      [g(-0.18, 0.24), g(-0.38, 0.06)], [g(-0.38, 0.06), g(-0.18, -0.12)],
      [g(0.07, 0.3), g(-0.07, -0.18)],
      [g(0.18, 0.24), g(0.38, 0.06)], [g(0.38, 0.06), g(0.18, -0.12)],
    ];
    for (const p of onSegs(glyph, COUNT - pts.length, 0.006)) add(p[0], p[1], 1, -0.12);
    return shuffle(fit(pts, COUNT).map(p => {
      const q = rot([p[0] * 0.98, p[1] * 0.98, p[2], p[3]], -0.22, 0.06);
      return [q[0], q[1] + 0.12, q[2], q[3]];
    }));
  }

  function shapeChaos() {
    const pts = [];
    for (let i = 0; i < COUNT; i++) pts.push([rand(-9, 9), rand(-5, 5), rand(-5, 3), 0]);
    return pts;
  }

  const SHAPES = [shapeLaptop(), shapeFighter(), shapeGlobe(), shapeSphere(), shapeRobot(), shapeUFO(), shapeDelta(), shapeShield()];
  const CHAOS = shapeChaos();

  /* ---------------- PARTÍCULAS ---------------- */
  const P = CHAOS.map(c => ({
    x: c[0], y: c[1], z: c[2], vx: 0, vy: 0, vz: 0, tx: c[0], ty: c[1], tz: c[2],
    k: rand(0.03, 0.055),                   // rigidez del resorte individual (movimiento orgánico)
    s: rand(0.03, 0.058),                   // tamaño
    op: rand(0.6, 1),                       // variación de opacidad
    a: rand(0, TAU),                        // ángulo
    va: reduce ? 0.004 : rand(0.026, 0.036),// velocidad angular (se RESTA → antihorario)
    ph: rand(0, TAU), seed: Math.random(),
    role: 0, ci: 0, r: 0, g: 0, b: 0,       // rol, índice de color y color actual (se mezcla suave)
    ox: 0, oy: 0,                           // desplazamiento por repulsión (px)
  }));
  const pickCI = (p) => { const pal = ROLE[p.role] || ROLE[0]; return pal[(p.seed * pal.length) | 0]; };
  P.forEach(p => { p.ci = pickCI(p); [p.r, p.g, p.b] = COLORS[p.ci]; });

  // Campo de pirámides sueltas girando por toda la pantalla (como NEXO)
  const NAMB = vw0 >= 1024 ? 64 : vw0 >= 768 ? 50 : 40;
  const AMB = Array.from({ length: NAMB }, (_, i) => {
    const big = i % 6 === 0;
    return {
      x: rand(-1.1, 1.1), y: rand(-1.1, 1.1), z: rand(-3, 2.5),   // posición en fracción de pantalla
      vx: rand(-.0004, .0004), vy: rand(-.0004, .0004),
      s: big ? rand(0.16, 0.26) : rand(0.05, 0.13), a: rand(0, TAU), va: rand(0.007, 0.02) * (big ? 0.6 : 1),
      ci: [0, 0, 6, 7 % 12, 2, 1, 4][Math.random() * 7 | 0], al: big ? rand(0.2, 0.32) : rand(0.3, 0.55),
    };
  });

  /* ---------------- VISTA ---------------- */
  let W = 0, H = 0, DPR = 1, focal = 600, layout = 'desktop', SIZE = 1;
  const view = { ox: 0, oy: 0, tox: 0, toy: 0, sc: 1, tsc: 1, sw: 0.2, tsw: 0.2, roll: 0, dim: 1, tdim: 1, t: 0 };
  let current = -1, side = 'right', dimFlag = false;
  const SWAY = [0.22, 0.2, 0.12, 0.08, 0.3, 0.24, 0.2, 0.22];
  const SCALE = { desktop: [1, 1, 1.12, 1.02, 1.05, 1, 1, 0.92], tablet: [1.05, 0.95, 1.08, 1.05, 1, 0.98, 0.95, 1], phone: [1.02, 0.88, 1.08, 1.05, 0.95, 0.9, 0.85, 0.95] };

  function applyView(instant) {
    if (current < 0) return;
    if (layout === 'desktop') {
      view.tox = side === 'right' ? W * 0.22 : side === 'left' ? -W * 0.22 : 0;
      view.toy = 0;
    } else {
      view.tox = 0;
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
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = pts[i];
        p.tx = q[0]; p.ty = q[1]; p.tz = q[2];
        p.role = q[3]; p.ci = pickCI(p);
        p.vx += -p.y * 0.005; p.vy += p.x * 0.005;          // impulso antihorario al iniciar el morph
      }
      if (current === 0) {                                  // vuelve al giro equivalente más cercano (simetría 120°)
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

  // Cambio de tema del sistema en vivo
  const onTheme = () => { isDark = darkMQ.matches; COLORS = isDark ? DARK : LIGHT; };
  darkMQ.addEventListener ? darkMQ.addEventListener('change', onTheme) : darkMQ.addListener(onTheme);

  /* ---------------- RENDER: WebGL (o 2D de respaldo) ---------------- */
  let gl = null, ctx = null, glRes = null, glBuf = null;
  const LINES = new Float32Array((COUNT + 80) * 12 * 6);  // 6 segmentos × 2 vértices × (x,y,r,g,b,a)
  function initGL() {
    try {
      gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
      if (!gl) return false;
      const sh = (type, code) => { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER,
        'attribute vec2 p;attribute vec4 c;uniform vec2 res;varying vec4 v;' +
        'void main(){vec2 q=p/res*2.0-1.0;gl_Position=vec4(q.x,-q.y,0.0,1.0);v=c;}'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER,
        'precision mediump float;varying vec4 v;void main(){gl_FragColor=vec4(v.rgb*v.a,v.a);}'));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return false; }
      gl.useProgram(prog);
      glRes = gl.getUniformLocation(prog, 'res');
      glBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuf);
      const aP = gl.getAttribLocation(prog, 'p'), aC = gl.getAttribLocation(prog, 'c');
      gl.enableVertexAttribArray(aP); gl.enableVertexAttribArray(aC);
      gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(aC, 4, gl.FLOAT, false, 24, 8);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; location.reload(); });
      return true;
    } catch (_) { gl = null; return false; }
  }
  if (!initGL()) ctx = canvas.getContext('2d');

  function resize() {
    W = innerWidth; H = innerHeight;
    layout = W >= 1024 ? 'desktop' : W >= 640 ? 'tablet' : 'phone';
    // WebGL dibuja líneas de 1 px de dispositivo: con DPR moderado se ven nítidas y bien marcadas
    DPR = Math.min(window.devicePixelRatio || 1, gl ? (layout === 'desktop' ? 1.75 : 1.5) : 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    else ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    focal = layout === 'desktop' ? Math.min(W, H) * 1.2
          : layout === 'tablet'  ? Math.min(W * 1.05, H * 0.8)
          :                        Math.min(W * 1.32, H * 0.75);
    SIZE = layout === 'phone' ? 1.3 : layout === 'tablet' ? 1.1 : 1;
    applyView(true);
  }

  /* ---------------- PUNTERO / TOQUE ---------------- */
  const pointer = { x: -9999, y: -9999, mx: 0, my: 0, smx: 0, smy: 0 };
  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY;
    if (e.pointerType === 'mouse') { pointer.mx = e.clientX / W * 2 - 1; pointer.my = e.clientY / H * 2 - 1; }
  }, { passive: true });
  addEventListener('pointerdown', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  const clearPointer = (e) => { if (!e || e.pointerType !== 'mouse') pointer.x = pointer.y = -9999; };
  addEventListener('pointerup', clearPointer, { passive: true });
  addEventListener('pointercancel', clearPointer, { passive: true });
  document.addEventListener('mouseleave', () => { pointer.x = pointer.y = -9999; pointer.mx = pointer.my = 0; });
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
  let nl = 0;
  const L = LINES;
  // Agrega una pirámide de alambre (6 aristas) al búfer de líneas
  function pushPyr(px, py, r, a, R, G, B, al) {
    const c = Math.cos(a), s = Math.sin(a);
    const c1 = c * C120 - s * S120, s1 = s * C120 + c * S120;
    const c2 = c1 * C120 - s1 * S120, s2 = s1 * C120 + c1 * S120;
    const by0 = py + r * TB, rt = r * TILT;
    const Ax = px + c * r, Ay = by0 + s * rt, Bx = px + c1 * r, By = by0 + s1 * rt;
    const Cx = px + c2 * r, Cy = by0 + s2 * rt, Dy = py - r * TH;
    let o = nl * 6;
    const v = (x, y) => { L[o] = x; L[o + 1] = y; L[o + 2] = R; L[o + 3] = G; L[o + 4] = B; L[o + 5] = al; o += 6; };
    v(Ax, Ay); v(Bx, By); v(Bx, By); v(Cx, Cy); v(Cx, Cy); v(Ax, Ay);
    v(Ax, Ay); v(px, Dy); v(Bx, By); v(px, Dy); v(Cx, Cy); v(px, Dy);
    nl += 12;
  }
  // Respaldo 2D: agrupa por color cuantizado para pocas llamadas a stroke()
  const LEV = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
  const buckets = Array.from({ length: 12 * LEV.length }, () => []);
  function drawPyr2D(px, py, r, a) {
    const c = Math.cos(a), s = Math.sin(a);
    const c1 = c * C120 - s * S120, s1 = s * C120 + c * S120;
    const c2 = c1 * C120 - s1 * S120, s2 = s1 * C120 + c1 * S120;
    const by0 = py + r * TB, rt = r * TILT;
    const Ax = px + c * r, Ay = by0 + s * rt, Bx = px + c1 * r, By = by0 + s1 * rt;
    const Cx = px + c2 * r, Cy = by0 + s2 * rt, Dy = py - r * TH;
    ctx.moveTo(Ax, Ay); ctx.lineTo(Bx, By); ctx.lineTo(Cx, Cy); ctx.lineTo(Ax, Ay);
    ctx.lineTo(px, Dy); ctx.lineTo(Bx, By); ctx.moveTo(px, Dy); ctx.lineTo(Cx, Cy);
  }

  let lastT = 0, perfAcc = 0, perfN = 0, perfChecks = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (hidden) { lastT = 0; return; }
    const dt = lastT ? Math.min(3, Math.max(0.25, (t - lastT) / 16.667)) : 1;
    lastT = t;
    if (perfChecks < 6) {                                       // ajuste adaptativo de cantidad
      perfAcc += dt; perfN++;
      if (perfN === 90) {
        if (perfAcc / perfN > 1.35 && active > 1000) active = Math.round(active * 0.8);
        perfAcc = 0; perfN = 0; perfChecks++;
      }
    }

    const e = (k) => 1 - Math.pow(1 - k, dt);
    const kv = e(0.08), kc = e(0.06);
    view.ox += (view.tox - view.ox) * kv;
    view.oy += (view.toy - view.oy) * kv;
    view.sc += (view.tsc - view.sc) * kv;
    view.sw += (view.tsw - view.sw) * e(0.05);
    view.dim += (view.tdim - view.dim) * e(0.06);
    view.t += reduce ? 0 : 0.0045 * dt;
    view.roll += (0 - view.roll) * e(0.04);
    pointer.smx += (pointer.mx - pointer.smx) * e(0.07);
    pointer.smy += (pointer.my - pointer.smy) * e(0.07);

    const tiltK = 0.6;
    const ry = Math.sin(view.t) * view.sw + (finePointer ? pointer.smx * tiltK : 0);
    const rx = (finePointer ? pointer.smy * 0.35 : 0) + Math.sin(view.t * 0.7) * view.sw * 0.25;
    const cyw = Math.cos(ry), syw = Math.sin(ry), cxp = Math.cos(rx), sxp = Math.sin(rx);
    const cr = Math.cos(view.roll), sr = Math.sin(view.roll);
    const cx0 = W / 2 + view.ox, cy0 = H / 2 + view.oy;
    const damp = Math.pow(0.84, dt);
    const Rr = layout === 'desktop' ? 125 : 90, R2 = Rr * Rr;
    const breathe = 0.018, tt = t * 0.001;
    const kRep = e(0.18), kRel = e(0.06);
    const bright = isDark ? 1.12 : 0.92;
    const sizeK = SIZE * (gl ? 1 : 1);
    nl = 0;
    if (!gl) for (let b = 0; b < buckets.length; b++) buckets[b].length = 0;

    for (let i = 0; i < active; i++) {
      const p = P[i];
      // 1 · resorte amortiguado hacia la figura
      const k = p.k * dt;
      p.vx = (p.vx + (p.tx - p.x) * k) * damp;
      p.vy = (p.vy + (p.ty - p.y) * k) * damp;
      p.vz = (p.vz + (p.tz - p.z) * k) * damp;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      // 2 · giro ANTIHORARIO continuo sobre su propio eje
      p.a -= p.va * dt;
      // color: mezcla suave hacia el color destino (cambio de figura o de tema)
      const C = COLORS[p.ci];
      p.r += (C[0] - p.r) * kc; p.g += (C[1] - p.g) * kc; p.b += (C[2] - p.b) * kc;

      // 3 · proyección
      let x = (p.x + Math.sin(tt + p.ph) * breathe) * view.sc;
      let y = (p.y + Math.cos(tt * 0.8 + p.ph) * breathe) * view.sc;
      const z = p.z * view.sc;
      const xr = x * cr - y * sr; y = x * sr + y * cr; x = xr;
      const x1 = x * cyw + z * syw; let z1 = -x * syw + z * cyw;
      const y1 = y * cxp - z1 * sxp; z1 = y * sxp + z1 * cxp;
      const d = z1 + CAM;
      if (d < 0.6) continue;
      const f = focal / d;
      let px = cx0 + x1 * f, py = cy0 - y1 * f;

      // 4 · repulsión suave
      const dx = px + p.ox - pointer.x, dy = py + p.oy - pointer.y, q = dx * dx + dy * dy;
      if (q < R2 && q > 0.01) {
        const dist = Math.sqrt(q), force = (Rr - dist) / Rr;
        p.ox += (dx / dist * force * 46 - p.ox) * kRep;
        p.oy += (dy / dist * force * 46 - p.oy) * kRep;
        p.a -= force * 0.07 * dt;
      } else if (p.ox || p.oy) {
        p.ox -= p.ox * kRel; p.oy -= p.oy * kRel;
        if (Math.abs(p.ox) + Math.abs(p.oy) < 0.05) p.ox = p.oy = 0;
      }
      px += p.ox; py += p.oy;
      if (px < -30 || px > W + 30 || py < -30 || py > H + 30) continue;

      // 5 · opacidad: profundidad × variación × atenuación de sección
      const depth = Math.max(0, Math.min(1, (CAM + 2.8 - d) / 5.4));
      let alpha = depth * p.op * view.dim * bright;
      if (alpha < 0.06) continue;
      if (alpha > 1) alpha = 1;
      const r = p.s * f * sizeK;
      if (gl) pushPyr(px * DPR, py * DPR, r * DPR, p.a, p.r / 255, p.g / 255, p.b / 255, alpha);
      else {
        let lv = Math.round(alpha * (LEV.length - 1));
        buckets[p.ci * LEV.length + lv].push(px, py, r, p.a);
      }
    }

    // campo de pirámides sueltas (giro antihorario + deriva + parallax con el mouse)
    for (const b of AMB) {
      if (!reduce) { b.x += b.vx * dt; b.y += b.vy * dt; b.a -= b.va * dt; }
      if (b.x > 1.12) b.x = -1.12; if (b.x < -1.12) b.x = 1.12;
      if (b.y > 1.12) b.y = -1.12; if (b.y < -1.12) b.y = 1.12;
      const f = focal / (b.z + CAM), k = 0.9 - b.z * 0.12;
      const px = W / 2 + b.x * W * 0.5 + pointer.smx * 0.5 * k * f, py = H / 2 - b.y * H * 0.5 + pointer.smy * 0.35 * k * f;
      if (px < -40 || px > W + 40 || py < -40 || py > H + 40) continue;
      const al = b.al * (isDark ? 0.85 : 0.8) * (0.55 + 0.45 * view.dim);
      if (gl) { const C = COLORS[b.ci]; pushPyr(px * DPR, py * DPR, b.s * f * DPR, b.a, C[0] / 255, C[1] / 255, C[2] / 255, al); }
      else buckets[b.ci * LEV.length + Math.min(LEV.length - 1, Math.round(al * (LEV.length - 1)))].push(px, py, b.s * f, b.a);
    }

    if (gl) {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(glRes, canvas.width, canvas.height);
      if (nl) {
        gl.bufferData(gl.ARRAY_BUFFER, LINES.subarray(0, nl * 6), gl.STREAM_DRAW);
        gl.drawArrays(gl.LINES, 0, nl);
      }
    } else {
      ctx.clearRect(0, 0, W, H);
      ctx.lineJoin = 'round';
      ctx.lineWidth = layout === 'desktop' ? 0.9 : 0.8;
      for (let bI = 0; bI < buckets.length; bI++) {
        const B = buckets[bI];
        if (!B.length) continue;
        ctx.beginPath();
        for (let n = 0; n < B.length; n += 4) drawPyr2D(B[n], B[n + 1], B[n + 2], B[n + 3]);
        const c = COLORS[(bI / LEV.length) | 0];
        ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${LEV[bI % LEV.length]})`;
        ctx.stroke();
      }
    }
  }
  requestAnimationFrame(frame);

  window.TriangleEngine = { setShape, get current() { return current; }, get renderer() { return gl ? 'webgl' : '2d'; } };
})();
