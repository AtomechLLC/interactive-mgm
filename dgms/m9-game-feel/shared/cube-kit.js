/* Cube kit: the shared engine behind the movement-feel pages of DGMS Module 9 (Feel the Move, Move with Weight).
   A hand-rolled 3D projector on a 2D canvas, pose tracks, a tiny platformer, the feel pass and the tile grid.

   How it is built:
   - simulate() runs a tiny platformer (gravity, platforms, ramps, a lift) driven by a per-tile controller, lets it
     settle for one lap of a periodic level, then records the next lap. The ghost starts that lap from the same state
     with the technique switched off, so physics decides how it fails.
   - param() records a track from a formula for the tiles that are not platforming.
   - finish() adds the feel: crouch before a jump, stretch after it, a springy squash on landing, and smoke.
   A track is a table of poses, so every frame is a pure function of time and window.__seek replays exactly.
   Pages read everything from window.CUBE. */
(function () {
  const { $, canvasDemo, say } = FPF.kit;
  const C = TD.C, { clamp, lerp } = TD;
  const W = 1040, H = 585, TAU = Math.PI * 2, PI = Math.PI;
  const NAVY = C.navy, RED = C.red, LINE = '#ddd2b6';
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
    for (let i = 0; i < n * 2; i++) {
      const a = rnd() * TAU, sp = (.6 + 2.2 * rnd()) * pow, r = rnd();
      let t0 = t + rnd() * .05, q = [p[0] + (rnd() - .5) * .5, p[1] + rnd() * .12, p[2] + (rnd() - .5) * .5];
      if (t0 >= tr.T) { t0 -= tr.T; q = sub(q, tr.L); } else if (t0 < 0) { t0 += tr.T; q = add(q, tr.L); }
      tr.parts.push({ t0, p: q, v: [Math.cos(a) * sp + bias[0] * 2.4 * pow, (.25 + 1.3 * rnd()) * pow + bias[1] * 2, Math.sin(a) * sp * .6 + bias[2] * 2.4 * pow], life: .28 + .5 * rnd(), r: (.12 + .26 * rnd()) * (.75 + .3 * pow), kind: gold ? 2 : r < .3 ? 1 : 0 });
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
    tr.lands.forEach(({ t, imp, quiet, foot: at0 }) => {
      const amt = .55 * clamp(imp / 20), i = at(t);
      if (!quiet) span(t, .34, (j, q) => { const f = (1 - q) * (1 - q) * Math.cos(q * 6.2); tr.sy[j] *= 1 - amt * f; tr.sx[j] *= 1 + amt * f; });
      puff(tr, t, at0 || foot(i), Math.round(5 + imp * .8), .55 + imp / 22);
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
    const api = { jump(v, spin = 0, tilt = .2, quiet = false) { if (s.on && s.on.dyn && s.tech) v += s.liftV; if (air) air.b = s.t; s.vy = v; s.g = false; s.on = null; ev.push({ t: s.t, k: 'jump', quiet, dir: sgn(s.vx) }); air = { a: s.t, spin, tilt, dir: sgn(s.vx || 1) }; airs.push(air); } };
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
  function groundRing(g, c, p, r, alpha) {
    g.save(); g.globalAlpha *= alpha; g.strokeStyle = NAVY; g.lineWidth = 1.2;
    if (c.ortho) { const [x, y] = scr(c, view(c, p)); g.beginPath(); g.ellipse(x, y, r * c.ortho, r * c.ortho * .2, 0, 0, TAU); g.stroke(); }
    else { const pts = []; for (let i = 0; i <= 24; i++) pts.push([p[0] + Math.cos(i / 24 * TAU) * r, p[1] + .02, p[2] + Math.sin(i / 24 * TAU) * r]); path(g, c, pts, NAVY, 1.2); }
    g.restore();
  }
  /* ---------- drawing one tile, in its 200 x 136 frame ---------- */
  const LW = 200, LH = 136;
  function drawTile(g, tl, t, ghost) {
    const u = mod(t, tl.T), tr = tl.trk(true), hp = pose(tr, u), cam = mkCam(tl.cam(u, hp, tr)), Z = tl.zoom || 1.3;
    g.save(); g.translate(cam.cx, cam.cy + 6); g.scale(Z, Z); g.translate(-cam.cx, -cam.cy - 6);
    drawItems(g, cam, tl.world(u, tr), tl.L);
    // a ring on the ground under every hard landing
    tr.lands.forEach(l => {
      if (l.quiet || l.imp < 12) return; let a = u - l.t, sh = 0; if (a < 0) { a += tl.T; sh = 1; } if (a > .3) return;
      const ps = pose(tr, l.t); let f = l.foot || [ps.p[0], ps.p[1] - .5 * Math.cos(ps.tilt), ps.p[2]]; if (sh && tl.L) f = sub(f, tl.L);
      groundRing(g, cam, f, .55 + (2.2 + l.imp * .07) * a, (1 - a / .3) * .8);
    });
    if (ghost) {
      const gt = tl.trk(false), gp = pose(gt, u), far = Math.hypot(gt.x[gt.n - 1] - tr.x[tr.n - 1], gt.y[gt.n - 1] - tr.y[tr.n - 1]) > .4;
      g.save(); g.globalAlpha = .32 * (far ? clamp((tl.T - u) / .18) : 1);
      tl.extra && tl.extra(g, cam, u, false, gp); hero(g, cam, gp, tl.arrow); tl.over && tl.over(g, cam, u, false, gp); g.restore();
    }
    tl.extra && tl.extra(g, cam, u, true, hp);
    smoke(g, cam, tr, u);
    // a smear on the fastest frames
    const pv = pose(tr, u - .02), sp = Math.hypot(hp.p[0] - pv.p[0], hp.p[1] - pv.p[1], hp.p[2] - pv.p[2]) / .02;
    if (sp > 4.5) { const k = clamp((sp - 4.5) / 7), n = 6, base = g.globalAlpha; for (let i = n; i >= 1; i--) { g.globalAlpha = base * .2 * k * (1 - (i - 1) / n); hero(g, cam, pose(tr, u - i * .0085), tl.arrow); } g.globalAlpha = base; }
    hero(g, cam, hp, tl.arrow, tl.shadowY);
    tl.over && tl.over(g, cam, u, true, hp);
    g.restore();
    tl.hud && tl.hud(g, u, tr);
  }

  /* ---------- slide 1: the grid ---------- */
  const scenes = {};
  const COLS = 6, ROWS = 4, GAP = 10, TW = (W - GAP * (COLS - 1)) / COLS, TH = (H - GAP * (ROWS - 1)) / ROWS, HEAD = 22;
  const SC = Math.min(TW / LW, (TH - HEAD) / LH);
  // TILES: the page's tiles in reading order. A tile with wide: n spans n columns and draws itself with draw(g, u, ghost, w).
  function gridScene(TILES, P) {
  const slots = []; { let k = 0; TILES.forEach(tc => { slots.push(k); k += tc.wide ? +tc.wide || 2 : 1; }); }
  const rectOf = i => { const k = slots[i], c = k % COLS, r = Math.floor(k / COLS), n = TILES[i].wide ? +TILES[i].wide || 2 : 1; return [c * (TW + GAP), r * (TH + GAP), TW * n + GAP * (n - 1), TH]; };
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
        if (tc.wide) tc.draw(g, u, st.ghost, tw / SC); else drawTile(g, tc, u, st.ghost);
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

  }
  window.__seek = (t, which = 'grid') => which === 'ghost' ? scenes.grid.seek(t, true) : scenes[which].seek(t);
  window.__dur = (which = 'grid') => (which === 'ghost' ? scenes.grid : scenes[which]).dur();
  window.CUBE = { $, canvasDemo, say, C, clamp, lerp, W, H, TAU, PI, NAVY, RED, LINE, FACE, SLAB, sm, mod, inr, sgn, backOut, rnd, add, sub, mul, dot, cross, norm, rot, I3, mkCam, side, orbit, view, scr, NEAR, clipPoly, poly, seg, path, FACES, box, RATE, CH, newTrack, pose, puff, SPR, smoke, finish, camAt, param, G, J, simulate, appr, GROUND, slab, block, floorLine, ticks, gridLines, drawItems, hero, T, add2, lazy, simT, followSide, dd, d1, LW, LH, drawTile, scenes, gridScene, groundRing };
})();
