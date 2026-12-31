/* Feel the Move, Part 2 (DGMS Module 9, game feel: movement).
   Slide 1: twenty-one more movement techniques, one per tile, plus a chaining tile. "Ghost" overlays the same move
   without the technique.
   Slide 2: the double jump, adding to the vertical speed against setting it, at three moments of the first jump.
   The engine (projector, tracks, platformer, feel pass, grid) is ../shared/cube-kit.js.
   The cube has no face; on tiles where facing matters, the white triangle on its top always points along its heading. */
(function () {
  const { $, canvasDemo, say, C, clamp, lerp, W, H, TAU, PI, NAVY, RED, LINE, FACE, SLAB, sm, mod, inr, sgn, rnd, add, sub, mul, rot, mkCam, side, orbit, view, scr, path, box, RATE, pose, puff, smoke, finish, camAt, param, G, J, simulate, appr, GROUND, slab, block, floorLine, ticks, gridLines, drawItems, hero, T, add2, lazy, simT, followSide, scenes, gridScene } = window.CUBE;
  const P = 4.8, DT = 1 / RATE;
  const cam3 = () => orbit([0, .3, 0], 16, 30, 10.2, 235, 100, 74);
  const follow3 = (lead = .5, z = 0) => (u, hp, tr) => orbit([camAt(tr, u, 'cx') + lead, .3, z], 16, 30, 10.2, 235, 100, 74);
  const grid0 = () => gridLines(-7.5, 7.5, -4.5, 4.5);
  // a floor grid that repeats every L along x
  const gridL = (L, z0 = -4.5, z1 = 4.5, st = 1.5) => { const it = []; for (let x = 0; x < L - 1e-6; x += st) it.push({ k: 'path', pts: [[x, 0, z0], [x, 0, z1]], stroke: LINE, lw: 1 }); for (let z = z0; z <= z1 + 1e-6; z += st) it.push({ k: 'path', pts: [[0, 0, z], [L, 0, z]], stroke: LINE, lw: 1 }); return it; };
  const unwrap = tr => { for (let i = 1; i < tr.n; i++) { while (tr.yaw[i] - tr.yaw[i - 1] > PI) tr.yaw[i] -= TAU; while (tr.yaw[i] - tr.yaw[i - 1] < -PI) tr.yaw[i] += TAU; } return tr; };
  // a track from a formula fn(t, on), with an optional pass for events and smoke
  const P3 = (Tt, L, fn, post, loopGhost = true) => lazy(on => { const tr = unwrap(param(Tt, L, t => fn(t, on))); post && post(tr, on); return finish(tr, { loop: on || loopGhost }); });
  // a track from a table of poses built step by step
  const tab = (Tt, L, arr) => param(Tt, L, t => arr[Math.min(arr.length - 1, Math.round(t * RATE))]);
  const hop = (f, h) => 4 * h * f * (1 - f);
  // a cube standing on its base at (xb, yb), leaning by th about that base
  const onBase = (xb, yb, th) => [xb - .5 * Math.sin(th), yb + .5 * Math.cos(th), 0];
  // a loop round a rounded rectangle: arc centres at (+-a, +-b), radius r, q in 0..1, heading h
  function rrect(a, b, r, q) {
    const cs = [[a, -b], [a, b], [-a, b], [-a, -b]], arc = PI / 2 * r; let s = mod(q, 1) * (4 * a + 4 * b + TAU * r);
    for (let i = 0; i < 4; i++) {
      const h = i * PI / 2, len = i % 2 ? 2 * b : 2 * a, c0 = cs[(i + 3) % 4], c1 = cs[i];
      if (s < len) return { x: c0[0] + r * Math.sin(h) + Math.cos(h) * s, z: c0[1] - r * Math.cos(h) + Math.sin(h) * s, h, arc: 0, i };
      s -= len;
      if (s < arc) { const hh = h + s / r; return { x: c1[0] + r * Math.sin(hh), z: c1[1] - r * Math.cos(hh), h: hh, arc: 1, i }; }
      s -= arc;
    }
    return { x: -a, z: -b - r, h: TAU, arc: 0, i: 0 };
  }
  const ring = (g, c, p, r, alpha, col = NAVY) => { const pts = []; for (let i = 0; i <= 20; i++) pts.push([p[0] + Math.cos(i / 20 * TAU) * r, p[1], p[2] + Math.sin(i / 20 * TAU) * r]); g.save(); g.globalAlpha *= alpha; path(g, c, pts, col, 1.4); g.restore(); };
  const LEAN = 1;    // sign that tips the top of the cube toward the inside of a left-hand (yaw increasing) turn

  /* ---------- the twenty-one tiles ---------- */
  add2({ id: 'inertial', zoom: 1.08, name: 'Inertial blending', T: 2.4, shadowY: 0,
    what: 'Switch animations straight away, then ease out the differences in pose and velocity so there’s no sudden pop.',
    without: 'Without it, the ghost snaps from one pose and speed to the next on the frame the animation changes: full speed at once, then a dead stop.',
    cam: cam3, world: grid0,
    trk: lazy(on => {
      // every 0.6 s the target jumps to the other side: a dash, a settle, a hold
      const n = Math.round(2.4 * RATE), arr = [], X = 2.7, MOVE = .2; let x = -X, v = 0, th = 0, w = 0;
      for (let lap = 0; lap < 3; lap++) for (let i = 0; i < n; i++) {
        const t = i / RATE, k = Math.floor(t / .6), u = t - k * .6, d = k % 2 ? -1 : 1, tx = d * X;
        if (on) {   // position chases the target on a spring, the lean chases the acceleration on a second one
          const acc = (tx - x) * 330 - v * 27; v += acc * DT; x += v * DT;
          w += ((-.0105 * acc - th) * 520 - w * 30) * DT; th += w * DT;
        } else { const q = clamp(u / MOVE); x = -d * X + 2 * d * X * q; v = q < 1 ? 2 * d * X / MOVE : 0; th = q < 1 ? -.3 * d : 0; }
        if (lap === 2) arr.push({ p: [x, .5, 0], tilt: clamp(th, -.6, .6), sx: 1 + Math.abs(v) * .008, sy: 1 - Math.abs(v) * .006 });
      }
      const tr = tab(2.4, [0, 0, 0], arr);
      for (let k = 0; k < 4; k++) { const d = k % 2 ? -1 : 1; for (let u = 0; u < .1; u += .025) puff(tr, k * .6 + u, [-d * X - d * .4, 0, 0], on ? 3 : 2, .8, [-d * .7, 0, 0]); if (on) for (let u = .16; u < .3; u += .03) puff(tr, k * .6 + u, [d * X + d * .5, 0, 0], 2, .6, [d * .6, 0, 0]); }
      return finish(tr, { loop: true });
    }) });

  const L8 = a => [3.6 * Math.sin(a), 1.7 * Math.sin(2 * a)];
  add2({ id: 'lean', zoom: 1.08, name: 'Procedural leaning', T: 2.4, arrow: true, shadowY: 0,
    what: 'Use speed and turn radius to work out how far the character leans into a turn.',
    without: 'Without it, the ghost stays bolt upright through every bend, like a piece sliding on a board.',
    cam: cam3, world: grid0,
    trk: P3(2.4, [0, 0, 0], (t, on) => {
      const k = TAU / 2.4, a = k * t, h = .012, yawAt = a => { const p = L8(a + h), q = L8(a - h); return Math.atan2(p[1] - q[1], p[0] - q[0]); };
      const [x, z] = L8(a), p1 = L8(a + h), p0 = L8(a - h), sp = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / (2 * h) * k;
      let dy = yawAt(a + .05) - yawAt(a - .05); while (dy > PI) dy -= TAU; while (dy < -PI) dy += TAU;
      return { p: [x, .5, z], yaw: yawAt(a), lean: on ? LEAN * clamp(dy / .1 * k * sp * .016, -.62, .62) : 0, tilt: on ? -.08 : 0 };
    }, (tr, on) => { if (on) for (let t = 0; t < 2.4; t += .08) { const [x, z] = L8(TAU * t / 2.4); puff(tr, t, [x, 0, z], 1, .4); } }) });

  add2({ id: 'landing', name: 'Landing anticipation', T: 1.2, shadowY: 0,
    what: 'Use fall speed and distance to the ground to time when the character braces for impact.',
    without: 'Without it, the ghost holds its air pose all the way down and only reacts once it has already hit.',
    cam: () => orbit([0, 1.3, 0], 16, 22, 11, 235, 100, 78), world: grid0,
    trk: P3(1.2, [0, 0, 0], (t, on) => {
      if (t >= .9) return { p: [0, .5, 0] };
      const f = t / .9, y = .5 + hop(f, 3.1), brace = sm((f - .72) / .24);
      if (!on) return { p: [0, y, 0], tilt: .5 * sm(f * 3), yaw: .5 * sm(f * 2) };
      return { p: [0, y, 0], tilt: .5 * sm(f * 3) * (1 - brace), yaw: .5 * sm(f * 2) * (1 - brace), sy: 1 + .2 * brace * (1 - sm((f - .93) / .07) * .6), sx: 1 - .1 * brace };
    }, (tr, on) => { tr.jumps.push({ t: 0, quiet: !on }); tr.lands.push({ t: .9, imp: on ? 20 : 9, quiet: !on }); }) });

  add2({ id: 'distance', name: 'Distance matching', T: 2.4, L: [9, 0, 0], shadowY: 0,
    what: 'Match the stopping animation to the distance left, so the last step lands where it should.',
    without: 'Without it, the stop always plays at the same length: the ghost overshoots the mark and has to slide back onto it.',
    cam: follow3(.3), world: () => [...gridL(9, -3, 3), { k: 'path', pts: [[-.75, .01, -.75], [.75, .01, -.75], [.75, .01, .75], [-.75, .01, .75], [-.75, .01, -.75]], stroke: NAVY, lw: 1.5 }],
    trk: P3(2.4, [9, 0, 0], (t, on) => {
      const E = q => { q = clamp(q); return 1 - Math.pow(1 - q, 3) * (1 + 3 * q); }, xa = t => 9 * E(t / 1.3), acc = (xa(t + .03) - 2 * xa(t) + xa(t - .03)) / .0009;
      const over = on ? 0 : 1.25 * sm((t - .75) / .4) * (1 - sm((t - 1.5) / .7));
      return { p: [xa(t) + over, .5, 0], tilt: clamp(-.011 * acc, -.45, .45) * (on ? 1 : .5) + (on ? 0 : .18 * sm((t - 1.2) / .1) * (1 - sm((t - 1.5) / .5))) };
    }, (tr, on) => { for (let t = .55; t < 1.1; t += .04) puff(tr, t, [tr.x[Math.round(t * RATE)] + .5, 0, 0], on ? 2 : 1, .6, [.7, 0, 0]); }) });

  const TA = { a: 2.3, b: .8, r: .95 };
  add2({ id: 'turnant', zoom: 1.05, name: 'Turn anticipation', T: 4.8, shadowY: 0,
    what: 'Let the head and shoulders lead the way into a turn.',
    without: 'Without it, the ghost’s head stays locked to its body and only finds the corner once the body is already turning.',
    cam: () => orbit([0, .2, 0], 14, 36, 10.6, 235, 100, 76),
    world: () => [slab(-4.3, 4.3, 0, .22, -2.9, 2.9), { k: 'path', pts: [[-2.3, .01, -.8], [2.3, .01, -.8], [2.3, .01, .8], [-2.3, .01, .8], [-2.3, .01, -.8]], stroke: NAVY, lw: 1.3, layer: 1 }],
    over: (g, c, u, on, ps) => { const R = rot(ps.yaw + ps.e, ps.tilt, ps.lean); box(g, c, add(ps.p, [0, .5 + .07, 0]), [.36, .07, .13], R, { top: '#fff', front: '#efeaff', side: '#d9d3f5' }, NAVY, 1.1); },
    trk: P3(4.8, [0, 0, 0], (t, on) => {
      const q = t / 4.8, o = rrect(TA.a, TA.b, TA.r, q), ah = rrect(TA.a, TA.b, TA.r, q + .075), bh = rrect(TA.a, TA.b, TA.r, q - .02);
      let d = ah.h - o.h; if (d < -PI) d += TAU; let l = o.h - bh.h; if (l < -PI) l += TAU;
      return { p: [o.x, .5, o.z], yaw: o.h, e: on ? d * .85 : 0, lean: on ? LEAN * l * 1.2 : 0 };
    }) });

  add2({ id: 'follow', name: 'Follow-through', T: 2.4,
    what: 'Let the upper body carry forward a bit after the feet plant on a hard stop.',
    without: 'Without it, the whole ghost freezes on the same frame, as if it had no weight above its feet.',
    cam: () => side(0, 1.7, 19), world: () => [floorLine(), ticks()],
    trk: P3(2.4, [0, 0, 0], (t, on) => {
      const h = t < 1.2 ? 0 : 1, u = t - 1.2 * h, d = h ? -1 : 1, run = .5, xb = d * (u < run ? -3 + 6 * Math.pow(u / run, 1.9) : 3), a = u - run;
      const th = u < run ? -.2 * sm(u / .1) + .06 * sm((u - .25) / .25) : on ? -(.14 * Math.exp(-12 * a) + .5 * Math.exp(-4.6 * a) * Math.sin(11.5 * a)) : 0;
      return { p: onBase(xb, 0, d * th), tilt: d * th, sx: on && a > 0 ? 1 + .1 * Math.exp(-8 * a) : 1, sy: on && a > 0 ? 1 - .1 * Math.exp(-8 * a) : 1 };
    }, (tr, on) => { [0, 1].forEach(h => { const d = h ? -1 : 1; for (let u = .45; u < .68; u += .025) puff(tr, h * 1.2 + u, [d * 3.5, 0, 0], on ? 3 : 2, .8, [d * .8, 0, 0]); }); }) });

  add2({ id: 'contact', name: 'Contact locking', T: 2.4,
    what: 'Keep a planted foot in place so it doesn’t slide as you turn.',
    without: 'Without it, the ghost’s body moves faster than its feet turn, so the corner it stands on skates along the floor.',
    cam: () => side(0, 1.7, 19), world: () => [floorLine(), ticks()],
    extra: (g, c, u, on, ps) => { if (!on) return; const [x, y] = scr(c, view(c, [ps.e, 0, 0])); g.strokeStyle = NAVY; g.lineWidth = 1.3; g.beginPath(); g.ellipse(x, y + 2.5, 7, 2.2, 0, 0, TAU); g.stroke(); },
    trk: P3(2.4, [0, 0, 0], (t, on) => {
      const k = Math.min(5, Math.floor(t / .4)), q = t / .4 - k, back = k >= 3, n = back ? k - 3 : k, d = back ? -1 : 1, ph = PI / 2 * (.5 - .5 * Math.cos(PI * Math.pow(q, 1.25)));
      const stride = on ? 1 : 1.55, c0 = d * (-1.5 * stride + n * stride), piv = c0 + d * .5;
      if (on) return { p: [piv + d * (-.5 * Math.cos(ph) + .5 * Math.sin(ph)), .5 * Math.sin(ph) + .5 * Math.cos(ph), 0], tilt: -d * ph, e: piv };
      return { p: [c0 + d * stride * q, .5 * Math.sin(ph) + .5 * Math.cos(ph), 0], tilt: -d * ph };
    }, (tr, on) => { if (on) for (let k = 0; k < 6; k++) { const d = k >= 3 ? -1 : 1, n = k >= 3 ? k - 3 : k; puff(tr, mod(k * .4 + .38, 2.4), [d * (-1.5 + n + 1.5), 0, 0], 3, .5); } }) });

  const ST = [[0, 0], [2, 0], [2, .5], [3, .5], [3, 1], [4, 1], [4, 1.5], [5, 1.5], [5, 2], [10, 2], [10, 1.5], [11, 1.5], [11, 1], [12, 1], [12, .5], [13, .5], [13, 0], [16, 0]];
  const stepH = x => { x = mod(x, 16); return x < 2 ? 0 : x < 6 ? (Math.floor(x - 2) + 1) * .5 : x < 10 ? 2 : x < 14 ? 2 - (Math.floor(x - 10) + 1) * .5 : 0; };
  const stepS = x => { let a = 0; for (let i = -8; i <= 8; i++) a += stepH(x + i * .11); return a / 17; };
  add2({ id: 'step', name: 'Step smoothing', T: 2.4, L: [16, 0, 0],
    what: 'Let the controller climb each step while the body moves smoothly up the stairs.',
    without: 'Without it, the ghost’s body pops up and down with every step the controller takes.',
    cam: (u, hp, tr) => side(camAt(tr, u, 'cx') + .5, camAt(tr, u, 'cy') + .7, 17, 100, 80),
    world: () => [{ k: 'path', pts: ST.map(([x, y]) => [x, y, 0]), stroke: NAVY, lw: 1.6 }],
    trk: P3(2.4, [16, 0, 0], (t, on) => {
      const x = 16 * t / 2.4;
      if (!on) return { p: [x, .5 + Math.max(stepH(x + .45), stepH(x - .45)), 0] };
      const th = Math.atan((stepS(x + .15) - stepS(x - .15)) / .3);
      return { p: [x - .5 * Math.sin(th), Math.max(stepS(x), stepH(x) - .25) + .12 * Math.abs(Math.sin(th)) + .5 * Math.cos(th), 0], tilt: th };
    }, (tr, on) => { if (on) for (let x = 2; x <= 13; x += 1) puff(tr, x * 2.4 / 16, [x - .3, stepH(x - .5), 0], 2, .4, [-.3, 0, 0]); }) });

  const WX = [0, 3, 7.5, 10, 13];
  add2({ id: 'warp', name: 'Motion warping', T: 2.4, L: [13, 0, 0], shadowY: null,
    what: 'Adjust how far a jump animation travels to land on platforms at different distances.',
    without: 'Without it, every jump covers the same distance, so the ghost lands off-centre and then misses a platform altogether.',
    cam: u => orbit([13 * u / 2.4 + .9, .5, 0], 24, 24, 12.4, 235, 100, 74),
    world: () => WX.slice(0, 4).map(x => slab(x - .95, x + .95, 0, .4, -1, 1)),
    trk: P3(2.4, [13, 0, 0], (t, on) => {
      const i = Math.min(3, Math.floor(t / .6)), u = t - i * .6, f = clamp((u - .14) / .46);
      if (on) return { p: [lerp(WX[i], WX[i + 1], sm(f) * .3 + f * .7), .5 + hop(f, 1.5), 0], tilt: .2 * Math.sin(TAU * f) };
      if (t < 1.34) return { p: [3.25 * (i + f), .5 + hop(f, 1.5), 0], tilt: .2 * Math.sin(TAU * f) };
      const a = t - .74; return { p: [3.25 + 3.25 * a / .46, .5 + hop(a / .46, 1.5), 0], tilt: -.6 * (a - .46) };
    }, (tr, on) => { for (let i = 0; i < 4; i++) { if (on || i < 2) tr.jumps.push({ t: i * .6 + .14, dir: 1 }); if (on || i < 2) tr.lands.push({ t: i * .6, imp: 12 }); } }, false) });

  add2({ id: 'apex', name: 'Apex hang', T: 1.2, L: [9, 0, 0],
    what: 'Ease off gravity at the top of a jump to give yourself more time to line up a landing.',
    without: 'Without it, the ghost’s jump is a plain arc that comes down short of the far platform.',
    cam: (u, hp, tr) => side(camAt(tr, u, 'cx') + .5, 1.9, 17, 100, 82), world: () => [slab(0, 3, 0, .4)],
    extra: (g, c, u, on, ps) => { if (!on) return; const tr = T.find(t => t.id === 'apex').trk(true); g.fillStyle = NAVY; for (let k = 1; k < 9; k++) { const q = pose(tr, u - k * .055); if (q.p[1] < .7) continue; const [x, y] = scr(c, view(c, q.p)); g.globalAlpha = .55 * (1 - k / 9); g.beginPath(); g.arc(x, y, 1.6, 0, TAU); g.fill(); } g.globalAlpha = 1; },
    trk: simT({ T: 1.2, L: 9, plats: [{ x0: 0, x1: 3, y: 0, b: -.4 }],
      ctrl(s, api) {
        if (!s.g) { s.gs = s.tech && Math.abs(s.vy) < 5 ? .33 : 1; return; }
        appr(s, 7.5, 60); if (inr(s.xm, 2.5, 3) && !s.st.j) { s.st.j = 1; api.jump(J); }
      } }) });

  add2({ id: 'velproj', name: 'Velocity projection', T: 2.4, L: [12, 0, 0], arrow: true, shadowY: 0,
    what: 'Remove the part of your velocity pointing into a wall, so you keep moving along it.',
    without: 'Without it, touching the wall kills all of the ghost’s speed and it sticks there until the player steers away.',
    cam: follow3(.6, .3), world: () => [...gridL(12, -3, 4.5), block(3.6, 8.4, 0, 1.5, -1.4, -1.1)],
    trk: lazy(on => {
      const n = Math.round(2.4 * RATE), arr = []; let x = -24, yaw = .54, z = 2.4, vz = 3.3, vx = 5;
      for (let lap = 0; lap < 3; lap++) for (let i = 0; i < n; i++) {
        const t = i / RATE, toward = t < 1.4; vz += ((toward ? -3.3 : 3.3) - vz) * (1 - Math.exp(-DT / .07));
        z += vz * DT; const hit = toward && z <= -.6; if (hit) { z = -.6; vz = 0; } if (i === 0) z = 2.4 - .16;
        if (hit && !on) vx = 0; else vx += (5 - vx) * (1 - Math.exp(-DT / (on ? .01 : .16)));
        x += vx * DT;
        const ty = hit ? (on ? 0 : -.54) : Math.atan2(vz, 5); yaw += (ty - yaw) * (1 - Math.exp(-DT / .05));
        if (lap === 2) arr.push({ p: [x, .5, z], yaw, lean: on ? (hit ? .12 : clamp((toward ? -3.3 : 3.3) - vz, -3, 3) * .09) : 0 });
      }
      const x0 = arr[0].p[0]; arr.forEach(a => { a.p[0] -= x0; });
      const tr = tab(2.4, [12, 0, 0], arr);
      for (let t = 1.0; t < 1.4; t += .035) puff(tr, t, [arr[Math.round(t * RATE)].p[0] + .2, .1, -1.05], on ? 2 : 1, .5, [on ? -.6 : 0, 0, .2]);
      return finish(tr, { loop: on });
    }) });

  const plx = u => u < .9 ? 3 * (u / .9) * (u / .9) : 3 * (1 - sm((u - .9) / .7));
  add2({ id: 'carry', name: 'Momentum carry', T: 1.6, L: [10, 0, 0], shadowY: null,
    what: 'Take a moving platform’s speed into your jump to clear a wider gap.',
    without: 'Without it, the jump only has the ghost’s own speed, and it drops into the gap.',
    cam: u => orbit([10 * u / 1.6 + 1.2, .5, 0], 24, 22, 12.6, 235, 100, 74),
    world: u => [{ ...slab(plx(u) - 1.25, plx(u) + 1.25, 0, .4, -1, 1), fill: { top: '#fff', front: '#fffaf0', side: SLAB.side } }],
    trk: P3(1.6, [10, 0, 0], (t, on) => {
      if (t < .9) return { p: [plx(t), .5, 0], tilt: -.1 * (t / .9) };
      const a = t - .9; if (on) { const f = a / .7; return { p: [3 + 7 * f, .5 + hop(f, 1.8), 0], tilt: .22 * Math.sin(TAU * f) }; }
      const f = a / .5; return { p: [3 + 3.3 * a, .5 + hop(f, 1.2), 0], tilt: .2 * Math.sin(TAU * Math.min(1, f)) - Math.max(0, f - 1) * .8 };
    }, (tr, on) => { tr.jumps.push({ t: .9, dir: 1 }); tr.lands.push({ t: 0, imp: 14 }); for (let t = .35; t < .9; t += .07) puff(tr, t, [plx(t) - 1.2, -.1, 0], 1, .45, [-.5, 0, 0]); }, false) });

  const djRing = id => (g, c, u, on, ps) => { const tr = T.find(t => t.id === id).trk(on), j = tr.jumps[1]; if (!j) return; const a = u - j.t; if (a < 0 || a > .32) return; const p = pose(tr, j.t).p; const [x, y] = scr(c, view(c, [p[0], p[1] - .55, 0])), r = (.5 + 2.6 * a) * c.ortho; g.save(); g.globalAlpha *= 1 - a / .32; g.strokeStyle = NAVY; g.lineWidth = 1.4; g.beginPath(); g.ellipse(x, y, r, r * .28, 0, 0, TAU); g.stroke(); g.restore(); };
  add2({ id: 'double', name: 'Double jump', T: 2.4, L: [12, 0, 0],
    what: 'Set your vertical speed to a fixed upward value and leave your horizontal speed alone.',
    without: 'Without it, the second jump only adds to the vertical speed: used while falling, most of it goes into slowing the fall.',
    cam: followSide(2.1, .6, 17), world: () => [floorLine(), ticks(), block(7.6, 8.4, 0, 2.6)],
    extra: djRing('double'),
    trk: simT({ T: 2.4, L: 12, plats: [GROUND, { x0: 7.6, x1: 8.4, y: 2.6, b: 0 }],
      ctrl(s, api) {
        if (s.g) { appr(s, 5, 40); if (inr(s.xm, 2.6, 3.1) && !s.st.j) { s.st.j = 1; s.st.tj = s.t; api.jump(17); } return; }
        if (s.st.j === 1 && s.t - s.st.tj > .55) { s.st.j = 2; if (s.tech) api.jump(15.5, 0, .25); else { api.jump(s.vy + 14, 0, 0, true); } }
      } }) });

  const bump = d => sm((d + .3) / .13) * (1 - sm((d - .1) / .24));
  add2({ id: 'sidestep', name: 'Quick sidestep', T: 2.4, L: [12, 0, 0], shadowY: 0,
    what: 'Give the player a short burst of sideways movement to dodge without breaking stride.',
    without: 'Without it, the ghost can only keep running, and takes the hit.',
    cam: follow3(.6), world: () => [...gridL(12, -3, 3), ...[4, 10].flatMap(x => [{ k: 'dot', p: [x, .45, 0], r: .45, fill: '#fffcf4', stroke: NAVY, lw: 1.4 }, { k: 'path', pts: [[x, .9, 0], [x - .12, .45, 0], [x, 0, 0]], stroke: NAVY, lw: 1 }])],
    trk: P3(2.4, [12, 0, 0], (t, on) => {
      const x = 5 * t;
      if (!on) { let tilt = 0, y = .5; [.8, 2.0].forEach(tc => { const d = t - tc + .1; if (d > 0) { tilt += .5 * Math.exp(-5 * d) * Math.sin(18 * d); y += .35 * Math.exp(-6 * d) * Math.abs(Math.sin(9 * d)); } }); return { p: [x, y, 0], tilt }; }
      const z = 1.35 * bump(t - .8) - 1.35 * bump(t - 2.0), dz = (1.35 * bump(t + .01 - .8) - 1.35 * bump(t + .01 - 2.0) - z) / .01, k = Math.min(1, Math.abs(dz) / 10);
      return { p: [x, .5, z], lean: -LEAN * clamp(dz * .055, -.55, .55) * -1, yaw: clamp(dz * .02, -.3, .3), sx: 1 + .12 * k, sy: 1 - .1 * k };
    }, (tr, on) => { if (on) [[.5, 1], [.92, -1], [1.7, -1], [2.12, 1]].forEach(([t, d]) => { for (let a = 0; a < .1; a += .025) puff(tr, t + a, [5 * (t + a), 0, tr.z[Math.round((t + a) * RATE)] - d * .4], 3, .8, [0, 0, -d * .8]); }); }) });

  add2({ id: 'mantle', name: 'Mantling', T: 2.4, L: [12, 0, 0], shadowY: null,
    what: 'Let the player pull themselves up if they just miss the top of a ledge.',
    without: 'Without it, a jump that is a little short hits the wall, and the ghost slides back down it.',
    cam: (u, hp, tr) => orbit([camAt(tr, u, 'cx') + .5, 1.5, 0], 22, 13, 12.8, 235, 100, 74),
    world: () => [slab(0, 12, 0, .3, -1.2, 1.2), block(5, 9, 0, 2.6, -1.2, 1.2)],
    trk: P3(2.4, [12, 0, 0], (t, on) => {
      const tj = .58, V = 5.61;
      if (t < tj) return { p: [2.9 - V * (tj - t), .5, 0] };
      const a = t - tj, yj = .5 + J * a - .5 * G * a * a;
      if (a < .32) return { p: [2.9 + 5 * a, yj, 0], tilt: .15 * Math.sin(PI * a / .32) };
      if (!on) { const b = a - .32; return { p: [4.5, Math.max(.5, 2.33 - .5 * 30 * b * b), 0], tilt: -.12 * Math.exp(-4 * b), sy: 1 }; }
      if (t < .96) return { p: [4.5, 2.33 - .1 * sm((t - .9) / .06), 0], tilt: -.1 };
      if (t < 1.24) { const q = sm((t - .96) / .28); return { p: [4.5 + .08 * q, 2.23 + .87 * q, 0], tilt: -.1 - .3 * Math.sin(PI * q), sy: 1 + .14 * Math.sin(PI * q) }; }
      if (t < 1.4) { const q = sm((t - 1.24) / .16); return { p: [4.58 + .92 * q, 3.1, 0], tilt: -.25 * Math.sin(PI * q) }; }
      if (t < 2.0) return { p: [5.5 + 4 * (t - 1.4) / .6, 3.1, 0] };
      const b = t - 2.0, y = 3.1 - .5 * G * b * b; if (y > .5) return { p: [9.5 + 5 * b, y, 0], tilt: -.25 * sm(b / .3), sy: 1 + .12 * sm(b / .3) };
      return { p: [9.5 + 5 * .3075 + V * (b - .3075), .5, 0] };
    }, (tr, on) => { tr.jumps.push({ t: .58, dir: 1 }); if (on) { tr.lands.push({ t: 2.3075, imp: 17 }); puff(tr, .92, [4.9, 2.6, 0], 5, .5); puff(tr, 1.3, [5.2, 2.6, 0], 4, .5); } else { tr.lands.push({ t: 1.28, imp: 10 }); for (let t = .92; t < 1.25; t += .05) puff(tr, t, [4.95, tr.y[Math.round(t * RATE)], 0], 1, .4); } }, false) });

  // a bead on a bowl y = k x^2 under gravity: it hangs at the top and whips through the bottom
  const PK = .33, PA = 2.75;
  const pumpTrack = on => {
    const run = (g, c, steps, h) => { const xs = []; let x = -PA, v = 0; for (let i = 0; i < steps; i++) { const acc = -(4 * PK * PK * x * v * v + 2 * g * PK * x) / (1 + 4 * PK * PK * x * x) - c * v; v += acc * h; x += v * h; xs.push([x, v]); } return xs; };
    // find the half period at g = 1, then pick g so that one swing takes 0.8 s
    const probe = run(1, 0, 40000, .001); let th = probe.findIndex(([, v], i) => i > 100 && v <= 0) * .001; const g = (th / .8) * (th / .8);
    const n = Math.round(1.6 * RATE), xs = on ? run(g, 0, n, DT) : run(g, .75, n, DT), arr = [];
    for (let i = 0; i < n; i++) {
      const [x, v] = xs[i], t = i / RATE, u = t % .8, slope = Math.atan(2 * PK * x), down = x * v < 0, sp = Math.abs(v) * Math.sqrt(1 + 4 * PK * PK * x * x);
      // crouch on the way down, extend through the bottom, relax at the top
      let sy = 1; if (on) { const cr = sm(u / .16) * (1 - sm((u - .34) / .08)), ex = sm((u - .34) / .08) * (1 - sm((u - .58) / .2)); sy = 1 - .4 * cr + .3 * ex; }
      arr.push({ p: [x - .5 * Math.sin(slope), PK * x * x + .5 * Math.cos(slope), 0], tilt: slope, sy, sx: 1 / Math.pow(sy, .8), e: sp });
    }
    if (on) { const e = arr[n - 1].p, f = arr[0].p; f[0] = e[0]; f[1] = e[1]; }
    const tr = tab(1.6, [0, 0, 0], arr);
    if (on) [0, .8].forEach((t0, k) => { const d = k ? -1 : 1; for (let u = .3; u < .52; u += .02) { const [x] = xs[Math.round((t0 + u) * RATE)]; puff(tr, t0 + u, [x - d * .5, PK * x * x + .05, 0], 2, .6, [-d * .7, .2, 0]); } puff(tr, t0 + .04, [-d * PA, PK * PA * PA, 0], 2, .35, [d * .3, 0, 0]); });
    return finish(tr, { loop: on });
  };
  add2({ id: 'pump', name: 'Slope pumping', T: 1.6, zoom: 1,
    what: 'Crouch on the way down and extend through the bottom to gain speed up the other side.',
    without: 'Without it, the ghost just rides the slope, and every swing ends lower than the one before.',
    cam: () => side(0, 1.75, 27, 100, 78),
    world: () => [{ k: 'path', pts: Array.from({ length: 41 }, (_, i) => { const x = -3.25 + 6.5 * i / 40; return [x, PK * x * x, 0]; }), stroke: NAVY, lw: 1.6 }],
    trk: lazy(pumpTrack) });

  const CS = { a: 2.3, b: .75, r: 1.15 }, CPOST = [[CS.a, -CS.b], [CS.a, CS.b], [-CS.a, CS.b], [-CS.a, -CS.b]];
  add2({ id: 'corner', zoom: 1.05, name: 'Corner swing', T: 2.4, arrow: true, shadowY: 0,
    what: 'Swing around an anchor to take a tight turn without losing speed.',
    without: 'Without it, the ghost has to brake for every corner and build its speed back up on the straight.',
    cam: () => orbit([0, .2, 0], 14, 36, 10.8, 235, 100, 76),
    world: () => [...grid0(), ...CPOST.map(([x, z]) => ({ ...block(x - .14, x + .14, 0, .8, z - .14, z + .14), fill: { top: '#fff', front: '#fffaf0', side: SLAB.side } }))],
    extra: (g, c, u, on, ps) => { if (ps.e > 0) { const [x, z] = CPOST[Math.round(ps.e) - 1]; path(g, c, [[x, .75, z], add(ps.p, [0, .2, 0])], NAVY, 1.5); } },
    trk: lazy(on => {
      const n = Math.round(2.4 * RATE), arr = []; let q = 0, lean = 0, sp = 1;
      for (let i = 0; i < n; i++) {
        const o = rrect(CS.a, CS.b, CS.r, q); sp += ((on || !o.arc ? 1 : .22) - sp) * (1 - Math.exp(-DT / (o.arc ? .05 : .28)));
        lean += ((o.arc && on ? .5 : 0) - lean) * (1 - Math.exp(-DT / .06));
        arr.push({ p: [o.x, .5, o.z], yaw: o.h, lean: LEAN * lean, e: on && o.arc ? o.i + 1 : 0 }); q += sp / n;
      }
      const tr = unwrap(tab(2.4, [0, 0, 0], arr));
      if (on) for (let t = 0; t < 2.4; t += .05) { const a = arr[Math.min(n - 1, Math.round(t * RATE))]; if (a.e) puff(tr, t, [a.p[0], 0, a.p[2]], 1, .5); }
      return finish(tr, { loop: on });
    }) });

  add2({ id: 'slam', name: 'Slam bounce', T: 2.4, L: [12, 0, 0],
    what: 'Turn a downward slam into a higher jump on impact.',
    without: 'Without it, the slam just ends on the ground, and the ghost never reaches the high platform.',
    cam: (u, hp, tr) => side(camAt(tr, u, 'cx') + .5, 2.5, 15.5, 100, 78), world: () => [floorLine(), ticks(), slab(6, 9.5, 3.4, .4)],
    trk: simT({ T: 2.4, L: 12, plats: [GROUND, { x0: 6, x1: 9.5, y: 3.4, b: 3.0 }],
      onLand(s) { if (s.st.j === 2) { s.st.j = 3; if (s.tech) s.st.b = 1; } },
      ctrl(s, api) {
        if (!s.g) { if (s.st.j === 1 && s.vy < 1) { s.st.j = 2; s.vy = -34; } return; }
        if (s.st.b) { s.st.b = 0; api.jump(22, 0, .16); return; }
        appr(s, 5, 40); if (inr(s.xm, 1.5, 2) && !s.st.j) { s.st.j = 1; api.jump(J, 0, 0); }
      } }) });

  const SB = { A: 3, B: 1.1 }, SBV = (4 * SB.A + 4 * SB.B + PI) / 2.4;
  add2({ id: 'surface', name: 'Surface running', T: 2.4,
    what: 'Carry your speed around corners as you run from the floor onto a wall.',
    without: 'Without it, the ghost only knows the floor: it runs straight off the edge.',
    cam: () => side(0, 0, 15, 100, 74), world: () => [{ ...block(-SB.A, SB.A, -SB.B, SB.B, -.5, .5), once: true }],
    trk: P3(2.4, [0, 0, 0], (t, on) => {
      const t1 = 2 * SB.A / SBV;
      if (!on && t > t1) { const a = t - t1; return { p: [SB.A + SBV * a, SB.B + .5 - .5 * G * a * a, 0], tilt: -2.2 * a }; }
      const o = rrect(SB.A, SB.B, .5, t / 2.4); return { p: [o.x, -o.z, 0], tilt: -o.h, sx: 1.06, sy: .95 };
    }, (tr, on) => { for (let t = 0; t < (on ? 2.4 : .7); t += .04) { const o = rrect(SB.A, SB.B, .5, t / 2.4 - .012); puff(tr, t, [o.x + .5 * Math.sin(o.h) * 0 - .5 * Math.sin(-o.h), -o.z - .5 * Math.cos(o.h), 0], 1, .4); } }, false) });

  const GF = (t, on) => {
    const up = t >= .5 && t < .85, dn = t >= 1.7 && t < 2.05;
    if (up) { const f = (t - .5) / .35; return { y: .5 + 3 * f * f, tilt: -PI * sm(f), sy: 1 + .25 * Math.sin(PI * f), air: 1 }; }
    if (dn) { const f = (t - 1.7) / .35; return { y: 3.5 - 3 * f * f, tilt: -PI - PI * sm(f), sy: 1 + .25 * Math.sin(PI * f), air: 1 }; }
    return t < .5 ? { y: .5, tilt: 0 } : t < 1.7 ? { y: 3.5, tilt: -PI } : { y: .5, tilt: -TAU };
  };
  add2({ id: 'gravity', name: 'Gravity flip', T: 2.4, L: [12, 0, 0],
    what: 'Keep your forward speed as you switch between the floor and ceiling.',
    without: 'Without it, every flip throws the forward speed away, and the ghost has to start running again from nothing.',
    cam: followSide(2, .6, 17),
    world: () => [floorLine(), ticks(), { k: 'path', pts: [[-40, 4, 0], [60, 4, 0]], stroke: NAVY, lw: 1.6, once: true }, block(5, 6.3, 0, 1.3), block(11, 12.3, 2.7, 4)],
    trk: lazy(on => {
      const n = Math.round(2.4 * RATE), arr = []; let x = 0, v = 5;
      for (let lap = 0; lap < 2; lap++) for (let i = 0; i < n; i++) {
        const t = i / RATE, o = GF(t, on); if (on) v = 5; else if (o.air) v = 0; else v = Math.min(5, v + 9 * DT);
        x += v * DT; if (lap === 1) arr.push({ p: [x, o.y, 0], tilt: o.tilt, sy: o.sy || 1, sx: 1 / (o.sy || 1) });
      }
      const x0 = on ? arr[0].p[0] : arr[0].p[0]; arr.forEach(a => { a.p[0] -= x0; });
      const tr = tab(2.4, [12, 0, 0], arr), at = t => arr[Math.round(t * RATE)].p[0];
      tr.lands.push({ t: .85, imp: 14, foot: [at(.85), 3.95, 0] }, { t: 2.05, imp: 14 });
      [.5, 1.7].forEach((t, k) => puff(tr, t, [at(t), k ? 3.95 : 0, 0], 6, .7, [-.4, 0, 0]));
      if (on) for (let t = 0; t < 2.4; t += .12) { const o = GF(t); if (!o.air) puff(tr, t, [at(t) - .4, o.y > 2 ? 3.9 : 0, 0], 1, .4, [-.4, 0, 0]); }
      return finish(tr, { loop: on });
    }) });

  const HT = [[-2.7, 1.6, 1.1], [2.6, 2.0, .5], [-.2, 1.4, -1.9]];
  add2({ id: 'homing', name: 'Homing chain', T: 2.4, shadowY: 0,
    what: 'Let the player bounce from target to target without touching the ground.',
    without: 'Without it, one hit ends the attack: the ghost drops to the floor and has to start again.',
    cam: () => orbit([0, .9, 0], 16, 26, 11, 235, 100, 78),
    world: () => [...grid0(), ...HT.flatMap(p => [{ k: 'dot', p, r: .42, fill: '#fffcf4', stroke: NAVY, lw: 1.4 }, { k: 'path', pts: [add(p, [0, .42, 0]), add(p, [-.1, 0, 0]), add(p, [0, -.42, 0])], stroke: NAVY, lw: 1 }, { k: 'dot', p: [p[0], .01, p[2]], r: .12, fill: 'rgba(21,32,68,.18)' }])],
    extra: (g, c, u, on) => { if (!on) return; const k = Math.floor(u / .8), a = u - k * .8; if (a < .25) { const p = HT[k % 3]; const [x, y] = scr(c, view(c, p)), r = (.5 + 3 * a) * c.f / view(c, p)[2]; g.save(); g.globalAlpha = 1 - a / .25; g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.restore(); } },
    trk: P3(2.4, [0, 0, 0], (t, on) => {
      const k = Math.floor(t / .8) % 3, a = t - Math.floor(t / .8) * .8, A = HT[k], B = HT[(k + 1) % 3], yaw = Math.atan2(B[2] - A[2], B[0] - A[0]);
      if (!on && t > .02) { const H0 = HT[0], y = Math.max(.5, H0[1] + .75 + 5 * t - .5 * 40 * t * t), m = Math.min(t, .55); return { p: [H0[0] + 1.2 * m, y, H0[2] + .9 * m], tilt: -1.1 * sm(m / .5) * (t < .56 ? 1 : 0), yaw: Math.atan2(HT[1][2] - H0[2], HT[1][0] - H0[0]) }; }
      const q = clamp((a - .22) / .58), e = Math.pow(q, 2.4), rec = Math.sin(PI * clamp(a / .3)) * .9 * (1 - q);
      const p = [lerp(A[0], B[0], e), lerp(A[1], B[1], e) + .75 + rec + .5 * Math.sin(PI * q) * (1 - q), lerp(A[2], B[2], e)];
      return { p, yaw, tilt: -.5 * q + .5 * (1 - sm(a / .2)), sx: 1 + .3 * e, sy: 1 - .2 * e + .25 * (1 - sm(a / .15)) };
    }, (tr, on) => { if (on) HT.forEach((p, k) => puff(tr, k * .8, add(p, [0, .3, 0]), 10, 1, [0, .2, 0], true)); else { puff(tr, 0, add(HT[0], [0, .3, 0]), 8, .9, [0, .2, 0], true); tr.lands.push({ t: .56, imp: 12 }); } }) });

  /* ---------- the chain: one course through several of the moves ---------- */
  const CL = 34;
  const coursePlats = [{ x0: -5, x1: 11, y: 0, b: -.5 }, { x0: 7, x1: 7.8, y: 2.6, b: 0 }, { x0: 17, x1: 29, y: 0, b: -.5 }, { x0: 24.5, x1: 28, y: 3.4, b: 3 }];
  const chainTrack = lazy(() => simulate({ T: P, L: CL, plats: coursePlats,
    onLand(s) { if (s.st.sl === 2) { s.st.sl = 3; s.st.b = 1; } },
    ctrl(s, api) {
      const x = s.xm;
      if (!s.g) {
        if (s.st.j === 1 && s.t - s.st.tj > .55) { s.st.j = 2; api.jump(15.5, 0, .25); }
        if (s.st.h === 1) s.gs = Math.abs(s.vy) < 5 ? .33 : 1;
        if (s.st.sl === 1 && s.vy < 1) { s.st.sl = 2; s.vy = -34; }
        return;
      }
      if (s.st.b) { s.st.b = 0; api.jump(22, 0, .16); return; }
      appr(s, x > 8 && x < 30 ? 7.5 : 6, 40);
      if (inr(x, 1.4, 1.9) && !s.st.j) { s.st.j = 1; s.st.tj = s.t; api.jump(17); }
      else if (inr(x, 10.4, 10.95) && !s.st.h) { s.st.h = 1; api.jump(J); }
      else if (inr(x, 19.6, 20.2) && !s.st.sl) { s.st.h = 2; s.st.sl = 1; api.jump(J, 0, 0); }
    } }, true));
  const courseItems = () => [slab(-5, 11, 0, .5, -1.3, 1.3), block(7, 7.8, 0, 2.6, -.8, .8), slab(17, 29, 0, .5, -1.3, 1.3), slab(24.5, 28, 3.4, .4, -1.3, 1.3)];
  function drawChainTile(g, u, ghost, w) {
    const tr = chainTrack(true), hp = pose(tr, u), a = TAU * u / P;
    const cam = mkCam(orbit([camAt(tr, u, 'cx') + 1.2, 1.6, 0], 14 + 30 * Math.sin(a - .6), 13 + 8 * Math.sin(a * 2 + .5), 14.5 - 2 * Math.sin(a - .6), 300, w / 2, 80));
    drawItems(g, cam, courseItems(), [CL, 0, 0]);
    smoke(g, cam, tr, u);
    const pv = pose(tr, u - .02), sp = Math.hypot(hp.p[0] - pv.p[0], hp.p[1] - pv.p[1]) / .02;
    if (sp > 12) [.036, .018].forEach((d, i) => { g.save(); g.globalAlpha = .13 + .1 * i; hero(g, cam, pose(tr, u - d)); g.restore(); });
    hero(g, cam, hp);
  }
  const TILE_CHAIN = {
    id: 'chainmoves', name: 'Chaining moves', wide: 3, draw: drawChainTile,
    what: 'One run through several of the moves above: a double jump over a wall, an apex hang across a gap, then a slam bounce up to a high platform.',
    without: 'Each move hands its speed to the next one, so the run reads as one movement and not as a list of separate tricks.',
  };
  gridScene([...T, TILE_CHAIN], P);

  /* ---------- slide 2: the double jump, add or set ---------- */
  canvasDemo('double', (s, cv, g) => {
    const st = { play: true, t: 0, frozen: false, lock: -1, key: '' };
    const playBtn = $(s, '.dj-play'), modes = [...s.querySelectorAll('.dj-mode')];
    playBtn.onclick = () => { st.play = !st.play; playBtn.classList.toggle('on', st.play); playBtn.textContent = st.play ? '❚❚ Pause' : '▶ Play'; };
    modes.forEach((b, i) => { b.onclick = () => { st.lock = st.lock === i ? -1 : i; st.t = 0; }; });
    const V1 = 17, V2 = 15, VX = 5.4, TJ = .3, DEL = [V1 / G, .5, .68], NAMES = ['at the top of the first jump', 'just past the top', 'while falling fast'], SEG = 2.4;
    const SC2 = 62, cam = mkCam(side(4.4, 1.1, SC2, W / 2, H / 2 + 10));
    const yAt = (t, d, set) => {   // height of the cube's base
      if (t < TJ) return 0; const a = t - TJ; if (a < d) return V1 * a - .5 * G * a * a;
      const y0 = V1 * d - .5 * G * d * d, v0 = set ? V2 : V1 - G * d + V2, b = a - d; return y0 + v0 * b - .5 * G * b * b;
    };
    const px = p => scr(cam, view(cam, p));
    const COL = [FACE.front, '#9a8f74'];
    function render() {
      const cyc = st.lock >= 0 ? st.lock : Math.floor(mod(st.t, SEG * 3) / SEG), t = st.lock >= 0 ? mod(st.t, SEG) : mod(st.t, SEG), d = DEL[cyc], tt = Math.min(t, TJ + d + .64);
      g.clearRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,252,244,.94)'; g.beginPath(); g.roundRect(0, 0, W, H, 12); g.fill();
      g.save(); g.beginPath(); g.roundRect(0, 0, W, H, 12); g.clip();
      // the ledge the jump starts from
      box(g, cam, [-.2, -3, 0], [2.4, 3, .5], undefined, SLAB, NAVY, 1.4);
      const y0 = V1 * d - .5 * G * d * d, tdj = TJ + d;
      [1, 0].forEach(k => {   // k = 0: set, k = 1: add
        const set = !k, col = COL[k];
        g.fillStyle = col;
        for (let a = TJ; a < tt; a += .03) { const [x, y] = px([VX * a, yAt(a, d, set) + .5, 0]); g.globalAlpha = a < tdj ? .35 : .8; g.beginPath(); g.arc(x, y, a < tdj ? 2 : 2.6, 0, TAU); g.fill(); }
        g.globalAlpha = 1;
        const v0 = set ? V2 : V1 - G * d + V2, gain = v0 > 0 ? v0 * v0 / (2 * G) : 0;
        if (t > tdj + .1) {   // the height the second jump added
          const xr = px([VX * tdj + (k ? 1.5 : .5), 0, 0])[0], ya = px([0, y0 + .5, 0])[1], yb = px([0, y0 + gain + .5, 0])[1], q = clamp((t - tdj - .1) / .3);
          g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(xr, ya); g.lineTo(xr, lerp(ya, yb, q)); g.stroke(); g.beginPath(); g.moveTo(xr - 7, ya); g.lineTo(xr + 7, ya); g.stroke();
          if (q >= 1) { g.beginPath(); g.moveTo(xr - 7, yb); g.lineTo(xr + 7, yb); g.stroke(); g.font = '700 15px Jost'; g.fillStyle = C.ink; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(`+${gain.toFixed(1)} m`, xr + 12, (ya + yb) / 2 + (gain < .3 ? (k ? 12 : -12) : 0)); }
        }
      });
      if (t > tdj && t < tdj + .32) { const a = t - tdj; g.save(); g.globalAlpha = 1 - a / .32; const [x, y] = px([VX * tdj, y0, 0]); g.strokeStyle = NAVY; g.lineWidth = 1.6; g.beginPath(); g.ellipse(x, y + 4, (.5 + 2.6 * a) * SC2, (.14 + .7 * a) * SC2, 0, 0, TAU); g.stroke(); g.restore(); }
      [1, 0].forEach(k => {
        const set = !k, vy = (yAt(tt + .01, d, set) - yAt(tt - .01, d, set)) / .02, stz = tt > TJ ? clamp(Math.abs(vy) / 30) * .2 : 0;
        g.save(); if (k) g.globalAlpha = .9;
        box(g, cam, [VX * tt, yAt(tt, d, set) + .5, k ? -.01 : 0], [.5 / (1 + stz), .5 * (1 + stz), .5], rot(0, tt > TJ ? clamp(vy / 60, -.3, .3) : 0, 0), k ? { top: '#cfc6ad', front: '#b9ae90', side: '#a59a7c' } : FACE, NAVY, 1.5);
        g.restore();
      });
      g.restore();
      g.textBaseline = 'middle'; g.textAlign = 'left';
      [['Set the vertical speed', COL[0]], ['Add to the vertical speed', COL[1]]].forEach(([name, col], i) => { g.fillStyle = col; g.fillRect(W - 250, 22 + i * 26, 26, 6); g.font = '800 15px Montserrat'; g.fillStyle = C.ink; g.fillText(name, W - 216, 25 + i * 26); });
      g.font = '800 17px Montserrat'; g.fillStyle = C.ink; g.fillText(`Second jump ${NAMES[cyc]}`, 18, 26);
      modes.forEach((b, i) => b.classList.toggle('on', st.lock === i));
      if (st.key !== cyc) {
        st.key = cyc;
        say($(s, '.dj-out'), [
          'At the top of the first jump the cube is not moving up or down, so adding and setting give the same second jump.',
          'Just past the top the cube is already falling. Setting the speed still gives the full second jump. Adding it has to cancel the fall first, and little is left over.',
          'Falling fast is when the player needs the height the most. Setting the speed gives the same full jump as always. Adding it only slows the fall: the cube keeps going down.'][cyc]);
      }
    }
    scenes.double = { seek(t) { st.frozen = true; st.lock = -1; st.t = t; render(); }, dur: () => SEG * 3 };
    return dt => { if (st.play && !st.frozen) st.t += Math.min(dt, .05); render(); };
  });

  window.__ftm = { T, chainTrack, drawTile: window.CUBE.drawTile, drawChainTile };
})();
