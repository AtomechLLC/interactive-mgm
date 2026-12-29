/* Feel the Move (DGMS Module 9, game feel: movement).
   Slide 1: twenty-two movement techniques, one per tile, plus a chaining tile. Every tile is a small 3D scene drawn
   with a hand-rolled projector (flat side-on for the platforming tiles, perspective for the rest), with a camera that
   follows the cube so every loop is seamless. "Ghost" overlays the same move without the technique.
   Slide 2: the chain again, carrying momentum against stopping after every move, with both speed curves.

   How it is built:
   - simulate() runs a tiny platformer (gravity, platforms, ramps, a lift) driven by a per-tile controller, lets it
     settle for one lap of a periodic level, then records the next lap. The ghost starts that lap from the same state
     with the technique switched off, so physics decides how it fails.
   - param() records a track from a formula for the tiles that are not platforming (turning, strafing, carving).
   - finish() adds the feel: crouch before a jump, stretch after it, a springy squash on landing, and smoke.
   A track is a table of poses, so every frame is a pure function of time and window.__seek replays exactly.
   The cube has no face; on tiles where facing matters, the white triangle on its top always points along its heading. */
(function () {
  const { $, canvasDemo, say } = FPF.kit;
  const C = TD.C, { clamp, lerp } = TD;
  const W = 1040, H = 585, TAU = Math.PI * 2, PI = Math.PI;
  const NAVY = C.navy, RED = C.red, LINE = '#ddd2b6', P = 4.8;
  const FACE = { top: '#939cf7', front: '#5562eb', side: '#3d48c0' }, SLAB = { top: '#fbf5e6', front: '#efe5cc', side: '#e2d6b8' };
  const sm = k => { k = clamp(k); return k * k * (3 - 2 * k); };
  const mod = (a, b) => ((a % b) + b) % b, inr = (x, a, b) => x >= a && x < b, sgn = v => v < 0 ? -1 : 1;
  const backOut = k => { k = clamp(k) - 1; return 1 + k * k * (2.7 * k + 1.7); };
  let SEED = 1;
  const rnd = () => { SEED = (SEED * 1664525 + 1013904223) >>> 0; return SEED / 4294967296; };

  /* ---------- vectors, rotation, camera ---------- */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
  // heading is (cos yaw, 0, sin yaw); tilt turns nose-up about the side axis; lean tips the top toward the right-hand side
  function rot(yaw = 0, tilt = 0, lean = 0) {
    const cl = Math.cos(lean), sl = Math.sin(lean), ct = Math.cos(tilt), st = Math.sin(tilt), c = Math.cos(yaw), s = Math.sin(yaw);
    const f = ([x, y, z]) => { const x2 = x * ct - y * st, y2 = x * st + y * ct; return [x2 * c - z * s, y2, x2 * s + z * c]; };
    return [f([1, 0, 0]), f([0, cl, sl]), f([0, -sl, cl])];
  }
  const I3 = rot();
  function mkCam(o) { const fw = norm(sub(o.tgt, o.eye)), rt = norm(cross(fw, [0, 1, 0])); return { ...o, fw, rt, up: cross(rt, fw) }; }
  const side = (x, y, s = 21, cx = 100, cy = 80) => ({ eye: [x, y, 60], tgt: [x, y, 0], ortho: s, cx, cy });
  function orbit(tgt, yawDeg, pitchDeg, dist, f = 235, cx = 100, cy = 74) {
    const a = yawDeg * PI / 180, b = pitchDeg * PI / 180;
    return { eye: add(tgt, [Math.sin(a) * Math.cos(b) * dist, Math.sin(b) * dist, Math.cos(a) * Math.cos(b) * dist]), tgt, f, cx, cy };
  }
  const view = (c, p) => { const d = sub(p, c.eye); return [dot(d, c.rt), dot(d, c.up), dot(d, c.fw)]; };
  const scr = (c, v) => c.ortho ? [c.cx + c.ortho * v[0], c.cy - c.ortho * v[1]] : [c.cx + c.f * v[0] / v[2], c.cy - c.f * v[1] / v[2]];
  const NEAR = .25;
  function clipPoly(v) {   // keep the part of a view-space polygon in front of the camera
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const a = v[i], b = v[(i + 1) % v.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR;
      if (ia) out.push(a);
      if (ia !== ib) { const k = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR]); }
    }
    return out;
  }
  function poly(g, c, pts, fill, stroke, lw = 1.3) {
    let v = pts.map(p => view(c, p)); if (!c.ortho) v = clipPoly(v); if (v.length < 3) return;
    g.beginPath(); v.forEach((q, i) => { const [x, y] = scr(c, q); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); }
  }
  function seg(g, c, a, b) {
    let va = view(c, a), vb = view(c, b);
    if (!c.ortho) {
      if (va[2] < NEAR && vb[2] < NEAR) return;
      if (va[2] < NEAR || vb[2] < NEAR) { const k = (NEAR - va[2]) / (vb[2] - va[2]), m = [va[0] + (vb[0] - va[0]) * k, va[1] + (vb[1] - va[1]) * k, NEAR]; if (va[2] < NEAR) va = m; else vb = m; }
    }
    const p = scr(c, va), q = scr(c, vb); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]);
  }
  function path(g, c, pts, stroke, lw = 1.5, dash) {
    g.beginPath(); for (let i = 1; i < pts.length; i++) seg(g, c, pts[i - 1], pts[i]);
    g.strokeStyle = stroke; g.lineWidth = lw; g.lineCap = 'round'; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]);
  }
  const FACES = [[1, 3, 7, 5, 0, 1], [0, 4, 6, 2, 0, -1], [2, 6, 7, 3, 1, 1], [0, 1, 5, 4, 1, -1], [4, 5, 7, 6, 2, 1], [0, 2, 3, 1, 2, -1]];
  function box(g, c, ctr, h, R = I3, fill = SLAB, stroke = NAVY, lw = 1.3) {
    const cor = []; for (let i = 0; i < 8; i++) { const l = [(i & 1 ? 1 : -1) * h[0], (i & 2 ? 1 : -1) * h[1], (i & 4 ? 1 : -1) * h[2]]; cor.push(add(ctr, add(add(mul(R[0], l[0]), mul(R[1], l[1])), mul(R[2], l[2])))); }
    let topVisible = false;
    FACES.forEach(([a, b, d, e, ax, sg]) => {
      const n = mul(R[ax], sg), fc = add(ctr, mul(n, h[ax]));
      if ((c.ortho ? dot(n, c.fw) : dot(n, sub(fc, c.eye))) >= -1e-6) return;
      if (ax === 1 && sg > 0) topVisible = true;
      poly(g, c, [cor[a], cor[b], cor[d], cor[e]], ax === 1 ? (sg > 0 ? fill.top : fill.side) : ax === 2 ? fill.front : fill.side, stroke, lw);
    });
    return topVisible;
  }

  /* ---------- tracks: a table of poses over one loop ---------- */
  const RATE = 240, CH = ['x', 'y', 'z', 'yaw', 'tilt', 'lean', 'sx', 'sy', 'e'];
  function newTrack(T, L = [0, 0, 0]) { const n = Math.round(T * RATE), tr = { T, L, n, parts: [], jumps: [], lands: [] }; CH.forEach(k => tr[k] = new Float32Array(n)); tr.sx.fill(1); tr.sy.fill(1); return tr; }
  function pose(tr, t) {
    const k = Math.floor(t / tr.T), f = (t - k * tr.T) * RATE, i = Math.min(tr.n - 1, Math.floor(f)), j = i + 1, w = f - i, wrap = j >= tr.n, jj = wrap ? 0 : j;
    const lp = (ch, off = 0) => tr[ch][i] + (tr[ch][jj] + (wrap ? off : 0) - tr[ch][i]) * w;
    const an = ch => wrap ? tr[ch][i] : lp(ch);
    return { p: [lp('x', tr.L[0]) + k * tr.L[0], lp('y', tr.L[1]) + k * tr.L[1], lp('z', tr.L[2]) + k * tr.L[2]], yaw: an('yaw'), tilt: an('tilt'), lean: an('lean'), sx: lp('sx'), sy: lp('sy'), e: tr.e[i] };
  }
  // smoke: each particle is a pure function of its age
  function puff(tr, t, p, n, pow = 1, bias = [0, 0, 0], gold = false) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, sp = (.6 + 2.2 * rnd()) * pow, r = rnd();
      let t0 = t + rnd() * .05, q = [p[0] + (rnd() - .5) * .5, p[1] + rnd() * .12, p[2] + (rnd() - .5) * .5];
      if (t0 >= tr.T) { t0 -= tr.T; q = sub(q, tr.L); } else if (t0 < 0) { t0 += tr.T; q = add(q, tr.L); }
      tr.parts.push({ t0, p: q, v: [Math.cos(a) * sp + bias[0] * 2.4 * pow, (.25 + 1.3 * rnd()) * pow + bias[1] * 2, Math.sin(a) * sp * .6 + bias[2] * 2.4 * pow], life: .3 + .45 * rnd(), r: (.2 + .3 * rnd()) * (.75 + .3 * pow), kind: gold ? 2 : r < .16 ? 1 : 0 });
    }
  }
  const SPR = ['138,128,112', '44,42,52', '255,185,81'].map(rgb => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${rgb},.95)`); gr.addColorStop(.45, `rgba(${rgb},.55)`); gr.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c;
  });
  function smoke(g, c, tr, u, alpha = 1) {
    const base = g.globalAlpha;
    for (const s of tr.parts) {
      let age = u - s.t0, p = s.p; if (age < 0) { age += tr.T; p = sub(p, tr.L); }
      if (age > s.life) continue;
      const q = age / s.life, k = (1 - Math.exp(-age * 4.5)) / 4.5;
      const v = view(c, [p[0] + s.v[0] * k, p[1] + s.v[1] * k + .3 * age, p[2] + s.v[2] * k]); if (!c.ortho && v[2] < NEAR) continue;
      const [x, y] = scr(c, v), r = s.r * (s.kind ? .32 : 1) * (.65 + 1.25 * q) * (c.ortho || c.f / v[2]);
      g.globalAlpha = base * alpha * (s.kind === 1 ? .9 : s.kind === 2 ? 1 : .6) * Math.pow(1 - q, 1.2);
      g.drawImage(SPR[s.kind], x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = base;
  }
  // the feel pass: crouch, stretch, landing squash and the smoke for jumps and landings
  function finish(tr, o = {}) {
    const n = tr.n, at = t => mod(Math.round(t * RATE), n), foot = i => [tr.x[i], tr.y[i] - .5, tr.z[i]];
    const span = (t0, d, f) => { const a = Math.round(t0 * RATE), m = Math.round(d * RATE); for (let i = 0; i < m; i++) { const j = a + i; if (!o.loop && (j < 0 || j >= n)) continue; f(mod(j, n), i / m); } };
    tr.lands.forEach(({ t, imp, quiet }) => {
      const amt = .55 * clamp(imp / 20), i = at(t);
      if (!quiet) span(t, .34, (j, q) => { const f = (1 - q) * (1 - q) * Math.cos(q * 6.2); tr.sy[j] *= 1 - amt * f; tr.sx[j] *= 1 + amt * f; });
      puff(tr, t, foot(i), Math.round(5 + imp * .8), .55 + imp / 22);
    });
    tr.jumps.forEach(({ t, quiet, dir = 0 }) => {
      if (!quiet) {
        span(t - .075, .075, (j, q) => { const c = .3 * sm(q); tr.sy[j] *= 1 - c; tr.sx[j] *= 1 + c * .7; });
        span(t, .17, (j, q) => { const s = .34 * (1 - q) * (1 - q); tr.sy[j] *= 1 + s; tr.sx[j] /= 1 + s; });
      }
      puff(tr, t, foot(at(t)), 7, .7, [-dir * .5, 0, 0]);
    });
    // a camera centre that follows the cube without copying every bounce
    const smooth = (ch, Lk) => {
      let r = new Float32Array(n); for (let i = 0; i < n; i++) r[i] = tr[ch][i] - Lk * i / n;
      const w = Math.round(.3 * RATE);
      for (let pass = 0; pass < 2; pass++) { const o2 = new Float32Array(n); let s = 0; for (let i = -w; i <= w; i++) s += r[mod(i, n)]; for (let i = 0; i < n; i++) { o2[i] = s / (2 * w + 1); s += r[mod(i + w + 1, n)] - r[mod(i - w, n)]; } r = o2; }
      for (let i = 0; i < n; i++) r[i] += Lk * i / n; return r;
    };
    tr.cx = smooth('x', tr.L[0]); tr.cy = smooth('y', tr.L[1]);
    return tr;
  }
  const camAt = (tr, u, ch) => tr[ch][Math.min(tr.n - 1, Math.floor(u * RATE))];
  // a track from a formula: fn(t) gives { p, yaw, tilt, lean, sx, sy, e }
  function param(T, L, fn) {
    const tr = newTrack(T, L);
    for (let i = 0; i < tr.n; i++) { const o = fn(i / RATE); tr.x[i] = o.p[0]; tr.y[i] = o.p[1]; tr.z[i] = o.p[2]; tr.yaw[i] = o.yaw || 0; tr.tilt[i] = o.tilt || 0; tr.lean[i] = o.lean || 0; tr.sx[i] = o.sx || 1; tr.sy[i] = o.sy || 1; tr.e[i] = o.e || 0; }
    return tr;
  }

  /* ---------- the platformer ---------- */
  const G = 55, J = 14.5;
  function simulate(o, tech, dur) {
    const dt = 1 / RATE, L = o.L || 0, plats = [];
    for (let k = L ? -2 : 0; k <= (L ? 4 : 0); k++) o.plats.forEach(p => plats.push({ ...p, x0: p.x0 + k * L, x1: p.x1 + k * L }));
    const s = { x: o.x0 || 0, y: 0, vx: 0, vy: 0, g: true, on: null, h: 1, slide: 0, skid: 0, ax: 0, gs: 1, cyc: 0, st: {}, lift: 0, liftV: 0, tg: 1, e: 0, launch: true, dt };
    const topY = (p, x) => p.y + (p.y1 != null ? (p.y1 - p.y) * clamp((x - p.x0) / (p.x1 - p.x0)) : 0) + (p.dyn ? s.lift : 0);
    s.on = plats.find(p => p.y1 == null && !p.dyn && s.x >= p.x0 && s.x <= p.x1 && Math.abs(p.y) < .01);
    const rec = [], ev = [], airs = []; let air = null, t0 = null, org = 0;
    const api = { jump(v, spin = 0, tilt = .2, quiet = false) { if (s.on && s.on.dyn && s.tech) v += s.liftV; s.vy = v; s.g = false; s.on = null; ev.push({ t: s.t, k: 'jump', quiet, dir: sgn(s.vx) }); air = { a: s.t, spin, tilt, dir: sgn(s.vx || 1) }; airs.push(air); } };
    for (let step = 0; step < RATE * 60; step++) {
      const t = s.t = step * dt, c0 = s.cyc;
      if (L) { s.cyc = Math.floor((s.x - (o.x0 || 0)) / L); if (s.cyc !== c0) s.st = {}; }
      s.xm = L ? mod(s.x, L) : s.x; s.tech = tech || s.cyc < 1; s.skid = 0;
      o.ctrl(s, api);
      if (s.cyc !== c0 && s.cyc === 1) { t0 = t; org = L; }
      if (t0 != null && (dur ? t - t0 >= dur - 1e-6 : s.cyc >= 2)) break;
      s.h = s.slide ? .55 : 1;
      if (s.g) {
        s.tg += dt; s.x += s.vx * dt; let p = s.on;
        for (const q of plats) if (q.y1 != null && s.x >= q.x0 && s.x <= q.x1) { const ty = topY(q, s.x); if (ty >= s.y - .02 && ty - s.y < .4) p = s.on = q; }
        const ramp = p.y1 != null;
        if (ramp ? (s.x > p.x1 || s.x < p.x0) : (s.x < p.x0 - .45 || s.x > p.x1 + .45)) {
          const q = plats.find(q => q !== p && q.y1 == null && s.x >= q.x0 - .45 && s.x <= q.x1 + .45 && Math.abs(topY(q, s.x) - s.y) < .05);
          if (q) s.on = q;
          else { const sl = ramp ? (p.y1 - p.y) / (p.x1 - p.x0) : 0; s.g = false; s.on = null; s.vy = sl && s.launch ? sl * s.vx * (o.launchK || 1) : 0; air = { a: t, spin: 0, tilt: sl ? 0 : .12, dir: sgn(s.vx || 1), a0: Math.atan(sl) }; airs.push(air); }
        } else s.y = topY(p, s.x);
      } else {
        s.vy -= G * s.gs * dt; const py = s.y; s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.vy < 0) for (const q of plats) { const ty = topY(q, s.x); if (s.x >= q.x0 - .45 && s.x <= q.x1 + .45 && py >= ty - (q.dyn ? .15 : .002) && s.y <= ty) { const imp = -s.vy; s.y = ty; s.vy = 0; s.g = true; s.on = q; s.tg = 0; s.gs = 1; ev.push({ t, k: 'land', imp }); if (air) air.b = t; air = null; o.onLand && o.onLand(s, imp); break; } }
      }
      for (const q of plats) {
        if (q === s.on || q.y1 != null) continue;
        const ty = topY(q, s.x), b = q.b == null ? -99 : q.b + (q.dyn ? s.lift : 0);
        if (s.y < ty - .06 && s.y + s.h > b + .06 && s.x + .5 > q.x0 && s.x - .5 < q.x1) { s.x = s.x < (q.x0 + q.x1) / 2 ? q.x0 - .5 : q.x1 + .5; s.vx = 0; }
      }
      if (t0 != null) rec.push([s.x - org, s.y, s.vx, s.vy, s.g ? 1 : 0, s.slide, s.skid, s.ax, s.e, s.g && s.on && s.on.y1 != null ? Math.atan((s.on.y1 - s.on.y) / (s.on.x1 - s.on.x0)) : 0, s.lift]);
    }
    const D = rec.length * dt, T = o.T, k = T / D, tr = newTrack(T, [L, 0, 0]), n = tr.n, m = rec.length;
    tr.dur = D; tr.lift = new Float32Array(n);
    const R = (i, c) => rec[Math.min(m - 1, Math.floor(i * m / n))][c];
    // ground angle and slide amount, smoothed
    const blur = (c, w) => { const out = new Float32Array(n); for (let i = 0; i < n; i++) { let a = 0, cnt = 0; for (let j = -w; j <= w; j++) { const q = i + j; if (q < 0 || q >= n) continue; a += R(q, c); cnt++; } out[i] = a / cnt; } return out; };
    const ga = blur(9, 8), sl = blur(5, 12);
    for (let i = 0; i < n; i++) {
      const tm = i / n * D + t0; let a = 0;
      for (const A of airs) { if (tm < A.a || (A.b != null && tm >= A.b)) continue; const f = A.b != null ? (tm - A.a) / (A.b - A.a) : clamp((tm - A.a) / .7); a += -A.dir * A.spin * sm(f) + A.dir * A.tilt * Math.sin(TAU * f) + (A.a0 || 0) * (1 - sm(f * 1.6)); }
      const g0 = ga[i]; tr.tilt[i] = g0 + a + R(i, 7);
      tr.x[i] = R(i, 0) - Math.sin(g0) * .5; tr.y[i] = R(i, 1) + .5 * Math.cos(g0); tr.e[i] = R(i, 8); tr.lift[i] = R(i, 10);
      const st = R(i, 4) ? 0 : clamp(Math.abs(R(i, 3)) / 30) * .2;
      tr.sx[i] = (1 + .6 * sl[i]) / (1 + st); tr.sy[i] = (1 - .45 * sl[i]) * (1 + st);
      if (i % 4 === 0 && R(i, 4)) {   // smoke from skids, slides and fast running
        const vx = R(i, 2), foot = [tr.x[i], R(i, 1), 0];
        if (R(i, 6)) puff(tr, i / RATE, add(foot, [sgn(vx) * .5, 0, 0]), 2, .7, [sgn(vx) * .7, 0, 0]);
        else if (R(i, 5) && Math.abs(vx) > 2) puff(tr, i / RATE, add(foot, [-sgn(vx) * .7, 0, 0]), 2, .6, [-sgn(vx) * .4, 0, 0]);
        else if (Math.abs(vx) > 7.4 && i % 16 === 0) puff(tr, i / RATE, add(foot, [-sgn(vx) * .4, 0, 0]), 1, .5, [-sgn(vx) * .5, 0, 0]);
      }
    }
    ev.forEach(e => { const t = (e.t - t0) * k; if (t < 0 || t >= T) return; (e.k === 'jump' ? tr.jumps : tr.lands).push({ ...e, t }); });
    return finish(tr, { loop: !dur });
  }
  const appr = (s, v, acc) => { s.vx += clamp(v - s.vx, -acc * s.dt, acc * s.dt); };
  const GROUND = { x0: -60, x1: 90, y: 0, b: -.5 };

  /* ---------- world pieces ---------- */
  const slab = (x0, x1, y = 0, th = .4, z0 = -.7, z1 = .7, fill) => ({ k: 'box', c: [(x0 + x1) / 2, y - th / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, th / 2, (z1 - z0) / 2], fill });
  const block = (x0, x1, y0, y1, z0 = -.7, z1 = .7, fill) => ({ k: 'box', c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], fill });
  const floorLine = (x0 = -40, x1 = 60, y = 0) => ({ k: 'path', pts: [[x0, y, 0], [x1, y, 0]], stroke: NAVY, lw: 1.6, once: true });
  const ticks = (x0 = -40, x1 = 60, y = 0) => ({ k: 'ticks', x0, x1, y, pts: [[x0, y, 0]], once: true });
  function gridLines(x0, x1, z0, z1, st = 1.5) { const it = []; for (let x = x0; x <= x1 + 1e-6; x += st) it.push({ k: 'path', pts: [[x, 0, z0], [x, 0, z1]], stroke: LINE, lw: 1 }); for (let z = z0; z <= z1 + 1e-6; z += st) it.push({ k: 'path', pts: [[x0, 0, z], [x1, 0, z]], stroke: LINE, lw: 1 }); return it; }
  function drawItems(g, c, items, L) {
    const all = [];
    (L && (L[0] || L[1]) ? [-2, -1, 0, 1, 2] : [0]).forEach(k => items.forEach(it => { if (k && it.once) return; const o = mul(L || [0, 0, 0], k), ref = add(it.c || it.p || it.pts[0], o); all.push({ it, o, d: c.ortho ? 0 : view(c, ref)[2] }); }));
    all.sort((a, b) => (a.it.layer || 0) - (b.it.layer || 0) || b.d - a.d);
    all.forEach(({ it, o }) => {
      if (it.k === 'box') box(g, c, add(it.c, o), it.h, it.R || I3, it.fill || SLAB, it.stroke || NAVY, it.lw || 1.3);
      else if (it.k === 'path') path(g, c, it.pts.map(p => add(p, o)), it.stroke || NAVY, it.lw || 1.5, it.dash);
      else if (it.k === 'ticks') { const st = L && L[0] ? L[0] / Math.round(L[0]) : 1; for (let x = it.x0; x <= it.x1; x += st) path(g, c, [[x, it.y, 0], [x - .3, it.y - .32, 0]], 'rgba(21,32,68,.3)', 1); }
      else if (it.k === 'tri') poly(g, c, it.pts.map(p => add(p, o)), it.fill || SLAB.front, NAVY, 1.3);
      else if (it.k === 'dot') { const v = view(c, add(it.p, o)); if (!c.ortho && v[2] < NEAR) return; const [x, y] = scr(c, v), r = it.r * (it.px ? 1 : (c.ortho || c.f / v[2])); g.beginPath(); g.arc(x, y, r, 0, TAU); if (it.fill) { g.fillStyle = it.fill; g.fill(); } if (it.stroke) { g.strokeStyle = it.stroke; g.lineWidth = it.lw || 1.4; g.stroke(); } }
    });
  }
  function hero(g, c, ps, arrow, shadowY) {
    const R = rot(ps.yaw, ps.tilt, ps.lean), ctr = add(ps.p, mul(R[1], (ps.sy - 1) / 2)), h = [ps.sx / 2, ps.sy / 2, c.ortho ? .5 : ps.sx / 2];
    if (shadowY != null && ps.p[1] > shadowY - .2) { const k = clamp(1 - (ps.p[1] - .5 - shadowY) / 5), pts = []; for (let i = 0; i < 14; i++) pts.push([ps.p[0] + Math.cos(i / 14 * TAU) * .62 * k, shadowY + .01, ps.p[2] + Math.sin(i / 14 * TAU) * .62 * k]); poly(g, c, pts, `rgba(21,32,68,${.16 * k})`); }
    const top = box(g, c, ctr, h, R, FACE, NAVY, 1.5);
    if (arrow && top) { const tp = add(ctr, mul(R[1], h[1])), q = (a, b) => add(tp, add(mul(R[0], a * ps.sx), mul(R[2], b * ps.sx))); poly(g, c, [q(.33, 0), q(-.2, -.27), q(-.2, .27)], '#fff'); }
  }

  /* ---------- the twenty-two tiles ---------- */
  const T = [];
  const add2 = o => T.push(o);
  let LZ = 0;
  const lazy = make => { const c = {}, id = ++LZ; return on => { if (!c[on]) { SEED = 7 + id * 13 + (on ? 0 : 5); c[on] = make(on); } return c[on]; }; };
  const simT = o => { const f = lazy(on => on ? simulate(o, true) : simulate(o, false, f(true).dur)); return f; };
  const followSide = (y = 1.25, lead = .6, s = 21) => (u, hp, tr) => side(camAt(tr, u, 'cx') + lead, y, s);
  // derivatives of a formula, for leaning with acceleration
  const dd = (f, t, h = .03) => (f(t + h) - 2 * f(t) + f(t - h)) / (h * h), d1 = (f, t, h = .02) => (f(t + h) - f(t - h)) / (2 * h);

  add2({ id: 'turn', name: 'Turn in place', T: 4.8, arrow: true, shadowY: 0,
    what: 'Shift the character’s weight so they don’t just spin on the spot.',
    without: 'Without it, the ghost turns like a turret: the same change of heading with no step and no weight.',
    cam: () => orbit([0, .45, 0], 22, 34, 6.6, 235, 100, 76), world: () => gridLines(-6, 6, -4.5, 4.5),
    trk: lazy(on => {
      const D = [PI / 2, PI, -PI / 2, PI], S = [0, PI / 2, 1.5 * PI, PI];
      const tr = param(4.8, [0, 0, 0], t => {
        const i = Math.min(3, Math.floor(t / 1.2)), u = t - i * 1.2, d = D[i], q = clamp((u - .35) / (on ? .5 : .14)), w = Math.sin(PI * q);
        if (!on) return { p: [0, .5, 0], yaw: S[i] + d * q };
        const yaw = S[i] + d * backOut(q), mid = S[i] + d / 2, c = .16 * sm((u - .22) / .13) * (1 - sm((u - .35) / .1));
        return { p: [-Math.sin(mid) * .34 * w * sgn(d), .5 + .16 * w, Math.cos(mid) * .34 * w * sgn(d)], yaw, lean: .3 * sgn(d) * w, tilt: -.14 * w, sx: 1 + c * .7, sy: 1 - c };
      });
      if (on) [0, 1, 2, 3].forEach(i => { tr.lands.push({ t: i * 1.2 + .85, imp: 7 }); puff(tr, i * 1.2 + .36, [0, 0, 0], 5, .6); });
      return finish(tr, { loop: true });
    }) });

  const mmP = t => { const a = TAU * t / 4.8; return [4.6 * Math.sin(a), .5, 2.3 * Math.sin(2 * a)]; };
  const mmYaw = t => { const a = mmP(t - .02), b = mmP(t + .02); return Math.atan2(b[2] - a[2], b[0] - a[0]); };
  add2({ id: 'match', name: 'Motion matching', T: 4.8, arrow: true, shadowY: 0,
    what: 'Find an animation that fits the current pose and the player’s intended path. The hollow dots are the path the stick asks for; the filled dots are the path just travelled.',
    without: 'Without it, the ghost snaps to the nearest of eight directions and never leans: one clip per stick direction.',
    cam: (u, hp) => orbit([hp.p[0] * .8, .3, hp.p[2] * .8], 0, 52, 8.6, 235, 100, 74), world: () => gridLines(-9, 9, -6, 6),
    extra: (g, c, u, on) => { if (!on) return; const it = []; for (let i = 1; i <= 6; i++) { const a = mmP(u - i * .13), b = mmP(u + i * .13); it.push({ k: 'dot', p: [a[0], 0, a[2]], r: 2.1, px: 1, fill: NAVY }, { k: 'dot', p: [b[0], 0, b[2]], r: 2.4, px: 1, stroke: NAVY, lw: 1.1, fill: '#fffcf4' }); } drawItems(g, c, it); },
    trk: lazy(on => {
      const tr = param(4.8, [0, 0, 0], t => {
        const yaw = mmYaw(t); if (!on) return { p: mmP(t), yaw: Math.round(yaw / (PI / 4)) * PI / 4 };
        let w = (mmYaw(t + .03) - mmYaw(t - .03)); w = Math.atan2(Math.sin(w), Math.cos(w)) / .06;
        return { p: add(mmP(t), [0, .05 * Math.abs(Math.sin(t * 13)), 0]), yaw, lean: clamp(w * .2, -.5, .5), tilt: -.1 };
      });
      if (on) for (let t = 0; t < 4.8; t += .11) { const p = mmP(t); puff(tr, t, [p[0], 0, p[2]], 1, .45); }
      return finish(tr, { loop: true });
    }) });

  const hill = x => .95 * Math.sin(TAU * x / 9);
  add2({ id: 'slope', name: 'Slope alignment', T: 2.4, L: [9, 0, 0],
    what: 'Check the ground ahead and behind to smooth out the change in angle over a hill.',
    without: 'Without it, the ghost stays upright and its corners sink into the hill.',
    cam: (u, hp) => side(9 * u / 2.4 + .3, .7), world: () => { const pts = []; for (let x = 0; x <= 9.001; x += .25) pts.push([x, hill(x), 0]); return [{ k: 'path', pts, stroke: NAVY, lw: 1.8 }]; },
    trk: lazy(on => finish(param(2.4, [9, 0, 0], t => {
      const x = 9 * t / 2.4, a = on ? Math.atan2(hill(x + .55) - hill(x - .55), 1.1) : 0, y = on ? (hill(x + .45) + hill(x - .45)) / 2 : hill(x);
      return { p: [x - Math.sin(a) * .5, y + .5 * Math.cos(a), 0], tilt: a };
    }), { loop: true })) });

  add2({ id: 'facing', name: 'Independent facing', T: 4.8, arrow: true, shadowY: 0,
    what: 'Let the player circle an enemy while keeping their aim on them.',
    without: 'Without it, the ghost faces where it walks and looks away from the target for half of every lap.',
    cam: () => orbit([0, .3, 0], 12, 38, 9.6, 235, 100, 72),
    world: () => [...gridLines(-7.5, 7.5, -4.5, 4.5), { k: 'dot', p: [0, .01, 0], r: .5, fill: 'rgba(21,32,68,.12)', layer: 1 }, { k: 'dot', p: [0, .55, 0], r: .5, fill: '#fffcf4', stroke: RED, lw: 2.2, layer: 2 }],
    trk: lazy(on => {
      const pos = t => { const th = TAU * t / 4.8; return [3.4 * Math.cos(th), .5, 2.2 * Math.sin(th)]; };
      const tr = param(4.8, [0, 0, 0], t => {
        const p = pos(t), b = pos(t + .02), d = norm(sub(b, p)), hop = .07 * Math.abs(Math.sin(t * 10.5));
        if (!on) return { p, yaw: Math.atan2(d[2], d[0]) };
        const yaw = Math.atan2(-p[2], -p[0]), f = [Math.cos(yaw), 0, Math.sin(yaw)], r = [-f[2], 0, f[0]];
        return { p: add(p, [0, hop, 0]), yaw, lean: .24 * dot(d, r), tilt: -.14 * dot(d, f) };
      });
      if (on) for (let t = 0; t < 4.8; t += .3) { const p = pos(t); puff(tr, t, [p[0], 0, p[2]], 2, .4); }
      return finish(tr, { loop: true });
    }) });

  const anX = t => t < 2.3 ? -3 + 6.45 * (1 - Math.pow(1 - t / 2.3, 2.4)) : t < 2.85 ? 3.45 : t < 3.75 ? 3.45 - 6.45 * (.5 - .5 * Math.cos(PI * Math.pow((t - 2.85) / .9, .8))) : -3;
  add2({ id: 'analog', name: 'Analog speed', T: 4.8, shadowY: 0,
    what: 'Leave enough range on the stick to walk right up to a ledge without breaking into a run. The bar is how far the stick is pushed.',
    without: 'Without it, the stick is either off or fully on: the ghost runs at full speed and goes over the edge.',
    cam: () => orbit([0, .2, 0], 16, 20, 11.2, 235, 100, 76), world: () => [slab(-4, 4, 0, .4, -1, 1)],
    hud: (g, u) => { const v = clamp(Math.abs(d1(anX, u)) / 8.5); g.fillStyle = 'rgba(21,32,68,.1)'; g.fillRect(12, 6, 54, 7); g.fillStyle = FACE.front; g.fillRect(12, 6, 54 * v, 7); g.strokeStyle = NAVY; g.lineWidth = 1; g.strokeRect(12, 6, 54, 7); },
    trk: lazy(on => {
      const tr = param(4.8, [0, 0, 0], t => {
        if (!on) { const x = -3 + 8.5 * t, tf = Math.max(0, t - 7.45 / 8.5); return { p: [x, .5 - .5 * G * tf * tf, 0], tilt: -.12 - 2 * tf }; }
        const yaw = t < 2.55 ? 0 : t < 2.8 ? PI * sm((t - 2.55) / .25) : t < 4.05 ? PI : PI + PI * sm((t - 4.05) / .25), dir = Math.cos(yaw) >= 0 ? 1 : -1;
        const teeter = inr(t, 2.25, 2.6) ? -.16 * Math.sin((t - 2.25) / .35 * PI) : 0;
        return { p: [anX(t), .5 + (t < 2.2 ? .03 * Math.abs(Math.sin(t * 9)) : 0), 0], yaw, tilt: clamp(dir * dd(anX, t) * .011, -.3, .3) + teeter };
      });
      if (on) { puff(tr, 2.9, [3.6, 0, 0], 8, .8, [.6, 0, 0]); for (let t = 3.0; t < 3.5; t += .06) puff(tr, t, [anX(t) + .5, 0, 0], 1, .5, [.5, 0, 0]); for (let t = 3.5; t < 3.75; t += .03) puff(tr, t, [anX(t) - .5, 0, 0], 2, .7, [-.7, 0, 0]); }
      return finish(tr, { loop: on });
    }) });

  add2({ id: 'quick', name: 'Quick turns', T: 2.4, arrow: true, shadowY: 0,
    what: 'Use them sparingly, as they can take away from organic movement, but they add a lot to feeling responsive.',
    without: 'Without it, the ghost has to swing round in a wide arc before it can head back.',
    cam: () => orbit([0, .3, 0], 16, 30, 10.2, 235, 100, 74), world: () => gridLines(-7.5, 7.5, -4.5, 4.5),
    trk: lazy(on => {
      const X = u => u < .95 ? -3 + 6 * u / .95 : 3 + .4 * Math.sin(PI * (u - .95) / .25), xs = t => t < 1.2 ? X(t) : -X(t - 1.2);
      const tr = param(2.4, [0, 0, 0], t => {
        if (!on) { const r = .9, s = t / 2.4 * (8.8 + TAU * r); let p, yaw; if (s < 4.4) { p = [-2.2 + s, -r]; yaw = 0; } else if (s < 4.4 + PI * r) { const a = (s - 4.4) / r; p = [2.2 + r * Math.sin(a), -r * Math.cos(a)]; yaw = a; } else if (s < 8.8 + PI * r) { p = [2.2 - (s - 4.4 - PI * r), r]; yaw = PI; } else { const a = (s - 8.8 - PI * r) / r; p = [-2.2 - r * Math.sin(a), r * Math.cos(a)]; yaw = PI + a; } return { p: [p[0], .5, p[1]], yaw }; }
        const h = t < 1.2 ? 0 : 1, u = t - h * 1.2, q = sm((u - .97) / .16), w = u > .95 ? Math.sin(PI * (u - .95) / .25) : 0;
        return { p: [xs(t), .5, 0], yaw: h * PI + PI * q, tilt: u > .95 ? .26 * w * (q < .5 ? 1 : -1) : -.1, sx: 1 + .22 * w, sy: 1 - .2 * w };
      });
      if (on) [0, 1].forEach(h => { const d = h ? -1 : 1; for (let u = .93; u < 1.14; u += .02) puff(tr, h * 1.2 + u, [d * 3.5, 0, 0], 2, .9, [d * .8, 0, 0]); for (let u = .2; u < .9; u += .12) puff(tr, h * 1.2 + u, [d * (-3 + 6 * u / .95) - d * .4, 0, 0], 1, .45, [-d * .4, 0, 0]); });
      return finish(tr, { loop: true });
    }) });

  // air steering: platforms alternate near and far, and the jump is steered across in the air
  const AIRV = 14 / 2.4, AJ = [[4.6 / AIRV, 1], [11.6 / AIRV, -1]], AIRT = 2 * J / G;
  add2({ id: 'air', name: 'Air steering', T: 2.4, L: [14, 0, 0], shadowY: null,
    what: 'Let the player line up a landing without losing forward speed.',
    without: 'Without it, the jump is fixed the moment the cube leaves the ground: the ghost sails straight on and misses the platform.',
    cam: u => orbit([14 * u / 2.4 + .8, .4, 0], 24, 24, 12.2, 235, 100, 72),
    world: () => [slab(0, 5, 0, .35, -1.9, 0), slab(7, 12, 0, .35, 0, 1.9)],
    trk: lazy(on => {
      const tr = param(2.4, [14, 0, 0], t => {
        if (!on && t >= AJ[0][0]) { const a = t - AJ[0][0]; return { p: [AIRV * t, .5 + J * a - .5 * G * a * a, -.95], tilt: .2 * Math.sin(TAU * Math.min(1, a / AIRT)) - Math.max(0, a - AIRT) * 2 }; }
        let y = .5, z = t >= AJ[0][0] && t < AJ[1][0] ? .95 : -.95, lean = 0, tilt = 0;
        AJ.forEach(([tj, d]) => { let a = t - tj; if (a < 0) a += 2.4; if (a >= AIRT) return; const f = a / AIRT; y = .5 + J * a - .5 * G * a * a; z = -d * .95 + d * 1.9 * sm(f); lean = .38 * d * Math.sin(PI * f); tilt = .2 * Math.sin(TAU * f); });
        return { p: [AIRV * t, y, z], lean, tilt, yaw: lean * .5 };
      });
      AJ.forEach(([tj], i) => { if (on || !i) tr.jumps.push({ t: tj, dir: 1 }); if (on || i) tr.lands.push({ t: mod(tj + AIRT, 2.4), imp: J }); });
      return finish(tr, { loop: on });
    }) });

  add2({ id: 'runstart', name: 'Running start', T: 2.4, L: [14.2, 0, 0],
    what: 'Let speed built on the ground carry into the jump, so a run-up clears a gap that a standing jump can’t.',
    without: 'Without it, every jump covers the same distance: the ghost’s run-up is wasted and it drops into the gap.',
    cam: followSide(), world: () => [slab(0, 6), slab(10, 12.6)],
    trk: simT({ T: 2.4, L: 14.2, x0: .6, plats: [{ x0: 0, x1: 6, y: 0, b: -.4 }, { x0: 10, x1: 12.6, y: 0, b: -.4 }],
      ctrl(s, api) {
        if (!s.g) return; const x = s.xm;
        if (x < 5.6) appr(s, 9.6, 24);
        else if (x < 7) { if (!s.tech) s.vx = 5.6; api.jump(J); }
        else if (s.vx > .05 && !s.st.w) { s.skid = s.vx > 1.5 ? 1 : 0; appr(s, 0, 42); }
        else { s.st.w = (s.st.w || 0) + s.dt; if (s.st.w > .14) { s.vx = 5.6; api.jump(J * .95); } }
      } }) });

  add2({ id: 'pivot', name: 'Pivot jump', T: 2.4,
    what: 'Reverse the stick and jump out of the skid for a higher, flipping jump back the other way.',
    without: 'Without it, the ghost skids for longer and gets the same small jump as any other.',
    cam: () => side(0, 1.7, 19), world: () => [floorLine(), ticks()],
    trk: simT({ T: 2.4, plats: [GROUND],
      ctrl(s, api) {
        if (!s.g) return; const d = s.dir || (s.dir = 1);
        if (!s.turn) { appr(s, d * 7.5, 45); if (d * s.x > 1.9 && s.tg > .12) s.turn = 1; return; }
        s.skid = 1; appr(s, 0, s.tech ? 50 : 24);
        if (Math.abs(s.vx) < .3) { s.turn = 0; s.dir = -d; s.np = (s.np || 0) + 1; if (s.np % 2 === 0) s.cyc++; if (s.tech) { s.vx = -d * 5.2; api.jump(J * 1.3, -TAU, 0); } else { s.vx = -d * 3.2; api.jump(J * .8); } }
      } }) });

  add2({ id: 'chain', name: 'Jump chaining', T: 2.4, L: [13.4, 0, 0],
    what: 'Give the next jump a bit more height if the player jumps again just as they land.',
    without: 'Without it, the ghost’s three jumps are all the same height, however well they are timed.',
    cam: followSide(1.7, .6, 19), world: () => [floorLine(), ticks()],
    trk: simT({ T: 2.4, L: 13.4, plats: [GROUND],
      ctrl(s, api) {
        if (!s.g) return; s.vx = 6.2; const n = s.st.n || 0;
        if (n === 0 ? inr(s.xm, 1, 3) : n < 3 && s.tg >= .045) { s.st.n = n + 1; api.jump(s.tech ? [10.5, 13.6, 17.6][n] : 10.5, s.tech && n === 2 ? TAU : 0, n === 2 ? 0 : .2); }
      } }) });

  add2({ id: 'hold', name: 'Hold for height', T: 2.4, L: [14, 0, 0],
    what: 'Release the jump button early for a short hop, or hold it to clear a taller obstacle. The pill lights while the button is held.',
    without: 'Without it, every jump is one height: enough for the low block, too low for the tall one.',
    cam: followSide(1.55, .6, 19), world: () => [floorLine(), ticks(), block(4.1, 4.5, 0, .5), block(10.3, 10.6, 0, 2.3)],
    hud: (g, u, tr) => { const held = pose(tr, u).e > .5; g.fillStyle = held ? FACE.front : 'rgba(21,32,68,.1)'; g.strokeStyle = NAVY; g.lineWidth = 1; g.beginPath(); g.roundRect(150, 3, 36, 13, 6.5); g.fill(); g.stroke(); g.fillStyle = held ? '#fff' : NAVY; g.font = '700 9px Jost'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('JUMP', 168, 10); },
    trk: simT({ T: 2.4, L: 14, plats: [GROUND, { x0: 4.1, x1: 4.5, y: .5, b: 0 }, { x0: 10.3, x1: 10.6, y: 2.3, b: 0 }],
      ctrl(s, api) {
        s.vx = 6.2; const x = s.xm;
        if (s.g) { s.e = 0; s.gs = 1; if (inr(x, 3.15, 3.6) && !s.st.a) { s.st.a = 1; s.hold = s.tech ? .05 : 9; api.jump(s.tech ? 18 : 14); } if (inr(x, 8.45, 8.9) && !s.st.b) { s.st.b = 1; s.hold = 9; api.jump(s.tech ? 18 : 14); } }
        else { s.hold -= s.dt; s.e = s.tech && s.hold > 0 && s.vy > 0 ? 1 : 0; s.gs = !s.tech || s.hold > 0 || s.vy <= 0 ? 1 : 3.2; }
      } }) });

  add2({ id: 'slidejump', name: 'Slide jump', T: 2.4, L: [15, 0, 0],
    what: 'Jump out of a slide to carry that speed across a gap.',
    without: 'Without it, the slide’s speed is lost on takeoff and the ghost drops into the gap.',
    cam: followSide(), world: () => [slab(-1.5, 8.5)],
    trk: simT({ T: 2.4, L: 15, x0: 0, plats: [{ x0: -1.5, x1: 8.5, y: 0, b: -.4 }],
      ctrl(s, api) {
        if (!s.g) return; const x = s.xm;
        if (inr(x, 2.6, 8.0)) { if (!s.st.s) { s.st.s = 1; s.vx = 9.6; } s.slide = 1; appr(s, 7.6, 3.5); }
        else if (s.st.s === 1 && inr(x, 8.0, 9.2)) { s.st.s = 2; s.slide = 0; s.vx = s.tech ? 10.6 : 6; api.jump(J); }
        else { s.slide = 0; appr(s, 6.2, 22); }
      } }) });

  const diveCtrl = (jx, base = 6.2) => ({
    air(s) { if (s.st.j === 1 && s.vy < 1.5) { s.st.j = 2; s.vy = -6; s.vx = 9.6; s.gs = 1.5; } if (s.st.j === 2) s.ax = Math.max(-1.05, s.ax - 9 * s.dt); },
    ground(s, api) {
      if (s.st.roll > 0) { s.st.roll -= s.dt; s.ax = -(1.05 + (TAU - 1.05) * (1 - Math.max(0, s.st.roll) / .44)); appr(s, base + .6, 4); if (s.st.roll <= 0) { s.ax = 0; s.st.j = 4; } if (Math.round(s.st.roll * RATE) % 6 === 0) s.skid = 1; return true; }
      if (s.st.rest > 0) { s.st.rest -= s.dt; s.vx = 0; return true; }
      if (inr(s.xm, jx, jx + .5) && !s.st.j) { s.st.j = 1; s.vx = base + .4; api.jump(J, 0, 0); return true; }
      return false;
    },
    land(s) { if (s.st.j !== 2) return; s.st.j = 3; if (s.tech) { s.st.roll = .44; s.vx = 8.2; } else { s.st.rest = .55; s.vx = 0; s.ax = 0; s.st.slow = 1; } } });
  const DV = diveCtrl(1.5);
  add2({ id: 'dive', name: 'Dive & roll', T: 1.6, L: [10, 0, 0],
    what: 'Roll out of a dive so you can go straight back into a run.',
    without: 'Without it, the ghost lands flat, stops dead, and has to build its speed up again from nothing.',
    cam: followSide(), world: () => [floorLine(), ticks()],
    trk: simT({ T: 1.6, L: 10, plats: [GROUND], onLand: DV.land,
      ctrl(s, api) { if (!s.g) return DV.air(s); if (!DV.ground(s, api)) appr(s, 6.2, s.st.slow ? 9 : 30); } }) });

  add2({ id: 'ramp', name: 'Ramp launch', T: 2.4, L: [16, 0, 0],
    what: 'Launch at the angle of the ramp, so a steeper ramp sends you higher.',
    without: 'Without it, the ghost leaves the ramp flat and just drops off the end.',
    cam: followSide(1.6, .6, 19), world: () => [floorLine(), ticks(), { k: 'tri', pts: [[5, 0, 0], [7.6, 1.9, 0], [7.6, 0, 0]] }],
    trk: simT({ T: 2.4, L: 16, launchK: 1.6, plats: [GROUND, { x0: 5, x1: 7.6, y: 0, y1: 1.9, b: 0 }],
      ctrl(s) { s.launch = s.tech; if (s.g) appr(s, 8, 25); } }) });

  add2({ id: 'landslide', name: 'Landing slide', T: 2.4, L: [15, 0, 0],
    what: 'Slide as you land to go straight under a low opening.',
    without: 'Without it, the ghost lands on its feet and runs into the overhang.',
    cam: followSide(1.45, .6, 19), world: () => [floorLine(), ticks(), slab(1, 5, 1.7), block(8, 11.5, .7, 2.6)],
    trk: simT({ T: 2.4, L: 15, x0: 12.5, plats: [GROUND, { x0: 1, x1: 5, y: 1.7, b: 1.3 }, { x0: 8, x1: 11.5, y: 2.6, b: .7 }],
      onLand(s) { if (s.tech && inr(s.xm, 6, 8.2) && s.y < .1) { s.slide = 1; s.vx = 8.2; } },
      ctrl(s, api) {
        if (!s.g) return; const x = s.xm;
        if (s.slide) { appr(s, 7.2, 4); if (x > 12.2) s.slide = 0; } else appr(s, 6.2, 25);
        if (inr(x, 13.85, 14.4) && !s.st.j && s.y < .1) { s.st.j = 1; api.jump(J); }
      } }) });

  add2({ id: 'vault', name: 'Vaulting', T: 2.4, L: [12, 0, 0],
    what: 'Let the player clear low obstacles without slowing down to line up a jump.',
    without: 'Without it, the ghost stops at the box, hops up from a standstill and has to build its speed again.',
    cam: followSide(), world: () => [floorLine(), ticks(), block(5.2, 5.8, 0, .9)],
    trk: simT({ T: 2.4, L: 12, plats: [GROUND, { x0: 5.2, x1: 5.8, y: .9, b: 0 }],
      ctrl(s, api) {
        if (!s.g) return; const x = s.xm;
        if (s.tech) { s.vx = 6.5; if (inr(x, 4.0, 4.4) && !s.st.j) { s.st.j = 1; api.jump(12.7, PI / 2, 0, true); } return; }
        if (!s.st.j && inr(x, 2.9, 4.7)) { appr(s, 0, 15); if (s.vx < .1) { s.st.w = (s.st.w || 0) + s.dt; if (s.st.w > .16) { s.st.j = 1; s.vx = 3.2; api.jump(J); } } } else appr(s, 6.5, s.st.j ? 9 : 30);
      } }) });

  // wall kick: the level repeats upward
  const WK = { H: 1.7, d: .6 };
  add2({ id: 'wallkick', name: 'Wall kick', T: 2.4, L: [0, WK.H * 4, 0],
    what: 'Kick off one wall toward the other to climb a narrow shaft.',
    without: 'Without it, the ghost reaches the far wall and can only slide back down it.',
    cam: (u, hp, tr) => side(0, camAt(tr, u, 'cy') + .9, 19, 100, 68),
    world: () => [block(-2.75, -2.3, -3, 4), block(2.3, 2.75, -3, 4), { k: 'path', pts: [[-2.75, 0, 0], [-2.3, 0, 0]], stroke: NAVY, lw: 1, layer: 1 }, { k: 'path', pts: [[2.3, 3.4, 0], [2.75, 3.4, 0]], stroke: NAVY, lw: 1, layer: 1 }],
    trk: lazy(on => {
      const tr = param(2.4, [0, WK.H * 4, 0], t => {
        const i = Math.min(3, Math.floor(t / WK.d)), u = t - i * WK.d, s = i % 2 ? 1 : -1;
        if (!on && i >= 1) { const sl = t - WK.d; return { p: [1.8, WK.H + .5 - 1.6 * sl - 2.2 * sl * sl, 0], sx: .94, sy: 1.06 }; }
        const q = clamp((u - .09) / (WK.d - .09)), w = u < .09 ? Math.sin(PI * u / .09) : 0;
        return { p: [s * 1.8 * (1 - 2 * q) + s * .12 * w, i * WK.H + .5 + WK.H * q * (2.25 - 1.25 * q), 0], tilt: -s * .42 * Math.sin(PI * q), sx: 1 - .32 * w, sy: 1 + .3 * w };
      });
      for (let i = 0; i < (on ? 4 : 1); i++) { const s = i % 2 ? 1 : -1; puff(tr, i * WK.d + .06, [s * 2.25, i * WK.H + .3, 0], 9, .8, [-s * .3, -.5, 0]); }
      return finish(tr, { loop: on });
    }) });

  add2({ id: 'lift', name: 'Lift momentum', T: 2.4, L: [15, 0, 0],
    what: 'Add some of the lift’s upward speed to the jump, so you can reach a higher platform.',
    without: 'Without it, the jump ignores the lift: the ghost comes up short and hits the side of the ledge.',
    cam: (u, hp, tr) => side(camAt(tr, u, 'cx') + .5, 2.6, 15.5, 100, 76),
    world: (u, tr) => [slab(-4, 2), { ...slab(2, 4.4, pose(tr, u).e, .3), fill: { top: '#fff', front: '#fffaf0', side: SLAB.side } }, block(6.2, 11, -1.2, 4.3)],
    trk: (() => { const f = simT({ T: 2.4, L: 15, x0: 0, plats: [{ x0: -4, x1: 2, y: 0, b: -.4 }, { x0: 2, x1: 4.4, y: 0, b: -.3, dyn: true }, { x0: 6.2, x1: 11, y: 4.3, b: -1.2 }],
      ctrl(s, api) {
        const onLift = s.g && s.on && s.on.dyn, was = s.lift; s.lift += clamp((onLift ? 2.3 : 0) - s.lift, -6 * s.dt, 5.4 * s.dt); s.liftV = (s.lift - was) / s.dt;
        if (!s.g) return;
        if (onLift) { s.vx = s.xm < 3.1 ? 6.8 : 0; if (s.lift >= 1.55 && !s.st.j) { s.st.j = 1; s.vx = 6; api.jump(J); } } else appr(s, 6.8, 30);
      } }); return on => { const tr = f(on); if (!tr.eSet) { tr.eSet = 1; for (let i = 0; i < tr.n; i++) tr.e[i] = tr.lift[i]; } return tr; }; })() });

  // swing release: swing, let go, fly to the next rope
  const SW = { R: 3.2, py: 4.6, A: 1.0, th1: .85, ts: .55, tf: .65 };
  SW.w = Math.acos(-SW.th1 / SW.A) / SW.ts; SW.om = SW.A * SW.w * Math.sin(SW.w * SW.ts);
  SW.rel = [SW.R * Math.sin(SW.th1), SW.py - SW.R * Math.cos(SW.th1)]; SW.v = [SW.R * SW.om * Math.cos(SW.th1), SW.R * SW.om * Math.sin(SW.th1)];
  SW.D = SW.rel[0] + SW.v[0] * SW.tf + SW.R * Math.sin(SW.A); SW.g = 2 * (SW.v[1] * SW.tf - (SW.py - SW.R * Math.cos(SW.A) - SW.rel[1])) / (SW.tf * SW.tf);
  add2({ id: 'swing', name: 'Swing release', T: 1.2, L: [SW.D, 0, 0],
    what: 'Keep your speed and direction as you let go, so you can time the release for height or distance.',
    without: 'Without it, letting go throws the speed away and the ghost drops straight down.',
    cam: (u, hp, tr) => side(camAt(tr, u, 'cx') + .4, 2.6, 15.5, 100, 72),
    world: () => [{ k: 'path', pts: [[-.8, SW.py, 0], [.8, SW.py, 0]], stroke: NAVY, lw: 1.8 }, { k: 'dot', p: [0, SW.py, 0], r: 3, px: 1, fill: '#fffcf4', stroke: NAVY, lw: 1.5, layer: 1 }, { k: 'path', pts: [[-20, -1.3, 0], [30, -1.3, 0]], stroke: LINE, lw: 1.2, once: true }],
    extra: (g, c, u, on, ps) => { if (u < SW.ts) { const R = rot(0, ps.tilt, 0); path(g, c, [[0, SW.py, 0], add(ps.p, mul(R[1], .5))], NAVY, 1.5); } },
    trk: lazy(on => finish(param(1.2, [SW.D, 0, 0], t => {
      if (t < SW.ts) { const th = -SW.A * Math.cos(SW.w * t); return { p: [SW.R * Math.sin(th), SW.py - SW.R * Math.cos(th), 0], tilt: th, sy: 1.06, sx: .95 }; }
      const a = t - SW.ts, f = a / SW.tf;
      if (!on) return { p: [SW.rel[0], SW.rel[1] - 20 * a * a, 0], tilt: SW.th1 * (1 - sm(f * 2)) };
      return { p: [SW.rel[0] + SW.v[0] * a, SW.rel[1] + SW.v[1] * a - .5 * SW.g * a * a, 0], tilt: SW.th1 - (SW.th1 + SW.A + PI / 2) * sm(f) };
    }), { loop: on })) });

  const cvZ = x => 1.5 * Math.sin(TAU * x / 12);
  add2({ id: 'carve', name: 'Carve a turn', T: 2.4, L: [12, 0, 0], shadowY: 0,
    what: 'Lean into tighter turns and ease back upright as you straighten out.',
    without: 'Without it, the ghost stays bolt upright through every bend.',
    cam: u => orbit([12 * u / 2.4 + .6, .3, 0], 38, 30, 9.4, 235, 100, 72),
    world: () => [-1.15, 1.15].map(o => { const pts = []; for (let x = 0; x <= 12.001; x += .3) pts.push([x, 0, cvZ(x) + o]); return { k: 'path', pts, stroke: NAVY, lw: 1.7 }; }),
    trk: lazy(on => {
      const yawAt = x => Math.atan(d1(cvZ, x, .05));
      const tr = param(2.4, [12, 0, 0], t => { const x = 5 * t, w = (yawAt(x + .15) - yawAt(x - .15)) / .06; return { p: [x, .5, cvZ(x)], yaw: yawAt(x), lean: on ? clamp(w * .3, -.62, .62) : 0 }; });
      if (on) for (let t = 0; t < 2.4; t += .035) { const x = 5 * t, l = tr.lean[Math.floor(t * RATE)]; if (Math.abs(l) > .3) puff(tr, t, [x - .3, 0, cvZ(x) - sgn(l) * .35], 1, .6, [-.4, 0, -sgn(l) * .7]); }
      return finish(tr, { loop: true });
    }) });

  const WRV = 16 / 2.4;
  add2({ id: 'wallrun', name: 'Wall run', T: 2.4, L: [16, 0, 0], shadowY: null,
    what: 'Run along a wall to cross a gap, then jump off it to the far side.',
    without: 'Without it, the ghost’s jump is a plain jump and falls into the gap.',
    cam: u => orbit([WRV * u + .6, 1.0, 0], 26, 18, 12.6, 235, 100, 74),
    world: () => [slab(-3, 5, 0, .35, -1, 1.2), { ...block(5.6, 12.4, -.7, 3.5, -1.3, -1.02), fill: { top: '#fbf5e6', front: '#f6eedb', side: SLAB.side } }],
    trk: lazy(on => {
      const tj = 4.6 / WRV, tw = 6.2 / WRV, te = 11.8 / WRV, tl = 13.8 / WRV;
      const tr = param(2.4, [16, 0, 0], t => {
        const x = WRV * t;
        if (!on && t >= tj) { const a = t - tj; return { p: [x, .5 + J * a - .5 * G * a * a, 0], tilt: .2 * Math.sin(TAU * Math.min(1, a / AIRT)) - Math.max(0, a - AIRT) * 1.6 }; }
        if (t < tj || t >= tl) return { p: [x, .5, 0] };
        if (t < tw) { const q = (t - tj) / (tw - tj), e = 1 - (1 - q) * (1 - q); return { p: [x, .5 + 1.5 * e, -.52 * sm(q)], lean: -.5 * sm(q), tilt: .15 * (1 - q) }; }
        if (t < te) { const q = (t - tw) / (te - tw); return { p: [x, 2.0 + .22 * Math.sin(PI * q) - .55 * q * q, -.52], lean: -.5, tilt: -.08 + .05 * Math.sin(q * 26) }; }
        const q = (t - te) / (tl - te); return { p: [x, lerp(1.45, .5, q * q) + .75 * Math.sin(PI * q) * (1 - q * .4), -.52 * (1 - sm(q))], lean: -.5 * (1 - sm(q * 1.5)), tilt: -.25 * Math.sin(PI * q) };
      });
      tr.jumps.push({ t: tj, dir: 1 }); if (on) { tr.jumps.push({ t: te, dir: 1, quiet: true }); tr.lands.push({ t: tl, imp: 13 }); for (let t = tw; t < te; t += .03) puff(tr, t, [WRV * t - .3, 1.45, -.98], 1, .45, [-.3, 0, .1]); }
      return finish(tr, { loop: on });
    }) });

  const RLV = 14 / 2.4, RJ = 12.4, RAIR = 2 * RJ / G;
  add2({ id: 'rail', name: 'Rail transfer', T: 2.4, L: [14, 0, 0], shadowY: null,
    what: 'Extend the rail a little past the takeoff point to allow for a late jump. The dashed blue line is the extra rail.',
    without: 'Without it, the rail ends where it is drawn: the ghost drops off before the late press arrives.',
    cam: u => orbit([RLV * u + .7, .2, 0], 28, 24, 11.2, 235, 100, 70),
    world: () => { const rail = (x0, x1, z) => [{ k: 'box', c: [(x0 + x1) / 2, -.08, z], h: [(x1 - x0) / 2, .08, .09], fill: { top: '#fff', front: SLAB.front, side: SLAB.side } }, { k: 'box', c: [x0 + .9, -.75, z], h: [.06, .6, .06] }, { k: 'box', c: [x1 - .9, -.75, z], h: [.06, .6, .06] }]; return [...rail(0, 5.2, -.85), ...rail(7, 12.2, .85)]; },
    extra: (g, c, u, on) => { if (on) [0, 1].forEach(i => [-1, 0, 1].forEach(k => path(g, c, [[5.2 + i * 7 + k * 14, 0, i ? .85 : -.85], [5.95 + i * 7 + k * 14, 0, i ? .85 : -.85]], FACE.front, 2.2, [3, 3]))); },
    trk: lazy(on => {
      const JT = [[5.65 / RLV, 1], [12.65 / RLV, -1]];
      const tr = param(2.4, [14, 0, 0], t => {
        const x = RLV * t;
        if (!on && x > 5.65) { const a = t - 5.65 / RLV; return { p: [x, .5 - .5 * G * a * a, -.85], tilt: -1.8 * a }; }
        let y = .5, z = (t >= JT[0][0] && t < JT[1][0]) ? .85 : -.85, lean = 0, tilt = .04 * Math.sin(t * 31);
        JT.forEach(([tj, d]) => { let a = t - tj; if (a < 0) a += 2.4; if (a >= RAIR) return; const f = a / RAIR; y = .5 + RJ * a - .5 * G * a * a; z = -d * .85 + d * 1.7 * sm(f); lean = .3 * d * Math.sin(PI * f); tilt = .2 * Math.sin(TAU * f); });
        return { p: [x, y, z], lean, tilt };
      });
      if (on) { JT.forEach(([tj]) => { tr.jumps.push({ t: tj, dir: 1 }); tr.lands.push({ t: mod(tj + RAIR, 2.4), imp: 9 }); }); for (let i = 0; i < tr.n; i += 5) if (Math.abs(tr.y[i] - .5) < .01) puff(tr, i / RATE, [tr.x[i] - .45, 0, tr.z[i]], 1, .7, [-.9, .3, 0], true); }
      return finish(tr, { loop: on });
    }) });

  /* ---------- the chain: one long course ---------- */
  const CL = 34, CDV = diveCtrl(6.4, 6.5);
  const coursePlats = [{ x0: -10.5, x1: 19, y: 0, b: -.5 }, { x0: 3.2, x1: 3.5, y: 2.3, b: 0 }, { x0: 14, x1: 17, y: 2.4, b: .7 }, { x0: 26, x1: 28.6, y: 0, y1: 1.9, b: 0 }];
  const chainTrack = lazy(() => simulate({ T: P, L: CL, launchK: 1.6, plats: coursePlats, onLand: CDV.land,
    ctrl(s, api) {
      const x = s.xm; s.launch = true;
      if (!s.g) return CDV.air(s);
      if (CDV.ground(s, api)) return;
      if (inr(x, 12.9, 18.6)) { if (!s.st.s) { s.st.s = 1; s.vx = 9.2; } s.slide = 1; appr(s, 7.6, 3); }
      else if (s.st.s === 1 && inr(x, 18.6, 20)) { s.st.s = 2; s.slide = 0; s.vx = 10.6; api.jump(J); }
      else { s.slide = 0; appr(s, inr(x, 23, 29) ? 8 : 6.6, 25); if (inr(x, 1.4, 1.9) && !s.st.a) { s.st.a = 1; api.jump(18); } }
    } }, true));
  const courseItems = (z0 = -1.3, z1 = 1.3) => [slab(-10.5, 19, 0, .5, z0, z1), block(3.2, 3.5, 0, 2.3, z0 * .6, z1 * .6), block(14, 17, .7, 2.4, z0, z1),
    { k: 'box', c: [27.3, .95, 0], h: [1.61, .05, (z1 - z0) / 2], R: rot(0, Math.atan2(1.9, 2.6), 0) }, block(28.5, 28.6, 0, 1.9, z0, z1)];
  // stopping after each move: the same poses on a clock that pauses at every landing
  const REST = .42;
  function stopClock() {
    const tr = chainTrack(true); if (tr.stops) return tr.stops;
    const ts = [5.9, 12.75, 24.6, 33].map(x => { let i = 0; while (i < tr.n - 1 && tr.x[i] < x) i++; return i / RATE; });
    return tr.stops = { ts, dur: P + REST * ts.length };
  }
  function stopTime(t) { const { ts } = stopClock(); let u = t; for (const tj of ts) { if (u <= tj) break; u = Math.max(tj, u - REST); } return Math.min(P - 1e-4, u); }
  const TILE_CHAIN = {
    id: 'chainmoves', name: 'Chaining moves', wide: true,
    what: 'When you’re chaining a lot of movements together, it’s important that it feels fluid and cohesive. A long held jump into a dive into a slide should feel like one momentum carries you through all of the movements.',
    without: 'Without it, the ghost stops after every move and starts the next one from rest. The next slide plays both runs in full.',
  };
  function drawChainTile(g, u, ghost, w) {
    const tr = chainTrack(true), hp = pose(tr, u), a = TAU * u / P;
    const cam = mkCam(orbit([camAt(tr, u, 'cx') + 1.2, 1.1, 0], 18 + 34 * Math.sin(a - .6), 15 + 9 * Math.sin(a * 2 + .5), 13.5 - 2.2 * Math.sin(a - .6), 300, w / 2, 76));
    drawItems(g, cam, courseItems(), [CL, 0, 0]);
    smoke(g, cam, tr, u);
    if (ghost) { g.save(); g.globalAlpha = .3; hero(g, cam, pose(tr, stopTime(u))); g.restore(); }
    hero(g, cam, hp);
  }

  /* ---------- drawing one tile, in its 200 x 136 frame ---------- */
  const LW = 200, LH = 136;
  function drawTile(g, tl, t, ghost) {
    const u = mod(t, tl.T), tr = tl.trk(true), hp = pose(tr, u), cam = mkCam(tl.cam(u, hp, tr));
    drawItems(g, cam, tl.world(u, tr), tl.L);
    if (ghost) {
      const gt = tl.trk(false), gp = pose(gt, u), far = Math.hypot(gt.x[gt.n - 1] - tr.x[tr.n - 1], gt.y[gt.n - 1] - tr.y[tr.n - 1]) > .4;
      g.save(); g.globalAlpha = .32 * (far ? clamp((tl.T - u) / .18) : 1);
      tl.extra && tl.extra(g, cam, u, false, gp); hero(g, cam, gp, tl.arrow); g.restore();
    }
    tl.extra && tl.extra(g, cam, u, true, hp);
    smoke(g, cam, tr, u);
    // a smear on the fastest frames
    const pv = pose(tr, u - .02), sp = Math.hypot(hp.p[0] - pv.p[0], hp.p[1] - pv.p[1], hp.p[2] - pv.p[2]) / .02;
    if (sp > 10.5) [.036, .018].forEach((d, i) => { g.save(); g.globalAlpha = .13 + .1 * i; hero(g, cam, pose(tr, u - d), tl.arrow); g.restore(); });
    hero(g, cam, hp, tl.arrow, tl.shadowY);
    tl.hud && tl.hud(g, u, tr);
  }

  /* ---------- slide 1: the grid ---------- */
  const scenes = {};
  const COLS = 6, ROWS = 4, GAP = 10, TW = (W - GAP * (COLS - 1)) / COLS, TH = (H - GAP * (ROWS - 1)) / ROWS, HEAD = 22;
  const SC = Math.min(TW / LW, (TH - HEAD) / LH), TILES = [...T, TILE_CHAIN];
  const rectOf = i => { const c = i % COLS, r = Math.floor(i / COLS); return [c * (TW + GAP), r * (TH + GAP), i === 22 ? TW * 2 + GAP : TW, TH]; };
  canvasDemo('grid', (s, cv, g) => {
    const st = { play: true, t: 0, frozen: false, ghost: false, pick: 0, key: '' };
    const playBtn = $(s, '.fm-play'), ghostBtn = $(s, '.fm-ghost');
    playBtn.onclick = () => { st.play = !st.play; playBtn.classList.toggle('on', st.play); playBtn.textContent = st.play ? '❚❚ Pause' : '▶ Play'; };
    ghostBtn.onclick = () => { st.ghost = !st.ghost; ghostBtn.classList.toggle('on', st.ghost); };
    cv.addEventListener('pointerdown', e => {
      const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) * W / b.width, y = (e.clientY - b.top) * H / b.height;
      const i = TILES.findIndex((_, j) => { const [tx, ty, tw, th] = rectOf(j); return x >= tx && x <= tx + tw && y >= ty && y <= ty + th; });
      if (i >= 0) st.pick = i;
    });
    cv.style.cursor = 'pointer';
    function render() {
      const u = mod(st.t, P);
      g.clearRect(0, 0, W, H);
      TILES.forEach((tc, i) => {
        const [x, y, tw, th] = rectOf(i);
        g.save();
        g.fillStyle = 'rgba(255,252,244,.94)'; g.beginPath(); g.roundRect(x, y, tw, th, 12); g.fill();
        g.beginPath(); g.roundRect(x, y, tw, th, 12); g.clip();
        g.save(); g.translate(x + (tw - (tc.wide ? tw / SC : LW) * SC) / 2, y + HEAD); g.scale(SC, SC);
        if (tc.wide) drawChainTile(g, u, st.ghost, tw / SC); else drawTile(g, tc, u, st.ghost);
        g.restore();
        g.font = '800 14px Montserrat'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        g.lineWidth = 4; g.strokeStyle = 'rgba(255,252,244,.9)'; g.strokeText(tc.name, x + 11, y + 15); g.fillStyle = C.ink; g.fillText(tc.name, x + 11, y + 15);
        g.restore();
        if (i === st.pick) { g.strokeStyle = C.navy; g.lineWidth = 3; g.beginPath(); g.roundRect(x + 1.5, y + 1.5, tw - 3, th - 3, 11); g.stroke(); }
      });
      if (st.key !== st.pick) { st.key = st.pick; const tc = TILES[st.pick]; say($(s, '.sh-pick'), `<b>${tc.name}</b><p>${tc.what}</p><p>${tc.without}</p>`); }
    }
    scenes.grid = { seek(t, ghost) { st.frozen = true; st.t = t; if (ghost != null) st.ghost = ghost; render(); }, dur: () => P };
    return dt => { if (st.play && !st.frozen) st.t += Math.min(dt, .05); render(); };
  });

  /* ---------- slide 2: carry the momentum, or stop after each move ---------- */
  canvasDemo('chain', (s, cv, g) => {
    const st = { play: true, t: 0, frozen: false, slow: false, key: '' };
    const playBtn = $(s, '.ch-play'), slowBtn = $(s, '.ch-slow');
    playBtn.onclick = () => { st.play = !st.play; playBtn.classList.toggle('on', st.play); playBtn.textContent = st.play ? '❚❚ Pause' : '▶ Play'; };
    $(s, '.ch-restart').onclick = () => { st.t = 0; };
    slowBtn.onclick = () => { st.slow = !st.slow; slowBtn.classList.toggle('on', st.slow); };
    const tr = chainTrack(true), SD = stopClock().dur, DUR = Math.ceil((SD + .7) * 10) / 10, LANE = 158, TOPS = [0, LANE + 10];
    const LANES = [['Carry momentum', t => Math.min(t, P - 1e-4), P, FACE.front], ['Stop after each move', stopTime, SD, '#9a8f74']];
    const X0 = tr.x[0], speedAt = (clock, t) => Math.abs(pose(tr, clock(t + .1)).p[0] - pose(tr, clock(t - .1)).p[0]) / .2;
    const GX = 60, GW = W - 80, GT = 2 * LANE + 38, GH = H - GT - 28, VMAX = 12.5;
    function render() {
      const t = st.t;
      g.clearRect(0, 0, W, H);
      LANES.forEach(([name, clock, dur, col], i) => {
        const y0 = TOPS[i], u = clock(Math.max(0, t));
        g.save(); g.fillStyle = 'rgba(255,252,244,.94)'; g.beginPath(); g.roundRect(0, y0, W, LANE, 12); g.fill(); g.clip();
        const cam = mkCam(side(X0 + CL / 2, 1.55, 28.5, W / 2, y0 + 92));
        drawItems(g, cam, courseItems(-.7, .7), [CL, 0, 0]);
        smoke(g, cam, tr, u); hero(g, cam, pose(tr, u));
        g.font = '800 15px Montserrat'; g.fillStyle = C.ink; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(name, 14, y0 + 16);
        g.fillStyle = col; g.fillRect(14, y0 + 26, 40, 4);
        g.font = '700 15px Jost'; g.textAlign = 'right'; g.fillStyle = C.ink; g.fillText(t >= dur ? `finished in ${dur.toFixed(1)} s` : `${Math.max(0, t).toFixed(1)} s`, W - 14, y0 + 16);
        g.restore();
      });
      g.fillStyle = 'rgba(255,252,244,.94)'; g.beginPath(); g.roundRect(0, GT - 14, W, H - GT + 14, 12); g.fill();
      g.font = '800 14px Montserrat'; g.fillStyle = C.ink; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('Speed over time', 14, GT + 2);
      g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(GX, GT + 14); g.lineTo(GX, GT + GH); g.lineTo(GX + GW, GT + GH); g.stroke();
      g.font = '500 12px Jost'; g.fillStyle = C.muted; g.textAlign = 'center';
      for (let k = 0; k <= Math.floor(DUR); k++) g.fillText(`${k} s`, GX + GW * k / DUR, GT + GH + 13);
      LANES.forEach(([, clock, dur, col]) => {
        g.strokeStyle = col; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath();
        for (let i = 0; i <= 400; i++) { const tt = DUR * i / 400; if (tt > dur) break; const v = tt < .03 ? 0 : speedAt(clock, tt), px = GX + GW * tt / DUR, py = GT + GH - (GH - 18) * clamp(v / VMAX); i ? g.lineTo(px, py) : g.moveTo(px, py); }
        g.stroke();
      });
      const px = GX + GW * clamp(t / DUR); g.strokeStyle = NAVY; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, GT + 10); g.lineTo(px, GT + GH); g.stroke();
      const phase = t < P ? 0 : t < SD ? 1 : 2;
      if (phase !== st.key) {
        st.key = phase;
        say($(s, '.ch-out'), [
          'Both runs use the same moves on the same course: a held jump, a dive and roll, a slide, a slide jump and a ramp launch.',
          `Carrying momentum, the chain is one run of ${P.toFixed(1)} s, and the speed curve never touches zero.`,
          `Stopping after each move, the same chain takes ${SD.toFixed(1)} s and the speed curve drops to zero four times: the player gets a list of separate moves, not one movement.`][phase]);
      }
    }
    scenes.chain = { seek(t) { st.frozen = true; st.t = t; render(); }, dur: () => DUR };
    return dt => { if (st.play && !st.frozen) { st.t += Math.min(dt, .05) * (st.slow ? .5 : 1); if (st.t > DUR) st.t = 0; } render(); };
  });

  window.__seek = (t, which = 'grid') => which === 'ghost' ? scenes.grid.seek(t, true) : scenes[which].seek(t);
  window.__dur = (which = 'grid') => (which === 'ghost' ? scenes.grid : scenes[which]).dur();
  window.__ftm = { T, chainTrack, drawTile, drawChainTile: typeof drawChainTile === 'function' ? drawChainTile : null };
})();
