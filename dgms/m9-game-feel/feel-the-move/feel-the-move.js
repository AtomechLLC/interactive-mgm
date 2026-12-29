/* Feel the Move (DGMS Module 9, game feel: movement).
   Slide 1: twenty-two movement techniques, one per tile, plus a chaining tile, drawn as a plain blue square in the
   course palette. "Ghost" overlays the same move without the technique.
   Slide 2: one chain of moves, played twice on the same course: once carrying momentum from move to move, once stopping
   after each move, with both speed curves underneath.
   Every frame is a pure function of time in the loop, so window.__seek replays exactly for the GIF recorder.
   The square has no face, so there is no sprite facing to mirror; on the top-down tiles the white triangle is the
   facing, and it always points along the heading being drawn. */
(function () {
  const { $, $$, canvasDemo, say } = FPF.kit;
  const C = TD.C, { clamp, lerp } = TD;
  const W = 1040, H = 585, TAU = Math.PI * 2;
  const BLUE = '#5562eb', NAVY = C.navy, RED = C.red, PLAT = '#efe5cc', LINE = '#e2d8bf', WALL = '#f4eedf';
  const LW = 200, LH = 136, GY = 112, S = 20, P = 3.2;
  const sm = k => { k = clamp(k); return k * k * (3 - 2 * k); };
  const frac = v => v - Math.floor(v);
  const halfH = a => S / 2 * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)));   // half the height of a turned square

  /* ---------- drawing helpers, in a tile's 200 x 136 frame ---------- */
  let CAP = null, JUICE = null;
  function box(g, cx, cy, a = 0, sx = 1, sy = 1, s = S) {
    if (CAP) { if (!CAP.length) CAP.push([cx, cy, a, sx, sy]); return; }
    if (JUICE) {   // the automatic squash, stretch and air tilt, applied to the body only, bottom edge kept on the floor
      const j = JUICE; JUICE = null;
      cy += s / 2 * sy * (1 - j.sy) * Math.cos(a); a += j.a; sx *= j.sx; sy *= j.sy;
      if (j.trail) j.trail.forEach(([px, py, pa, psx, psy], i) => { g.save(); g.globalAlpha *= .1 + .05 * i; box(g, px, py, pa, psx, psy, s); g.restore(); });
    }
    g.save(); g.translate(cx, cy); g.rotate(a); g.scale(sx, sy);
    g.fillStyle = BLUE; g.strokeStyle = NAVY; g.lineWidth = 1.6 / Math.sqrt(sx * sy); g.lineJoin = 'round';
    g.beginPath(); g.rect(-s / 2, -s / 2, s, s); g.fill(); g.stroke(); g.restore();
  }
  const stand = (g, x, y, sx = 1, sy = 1) => box(g, x, y - S * sy / 2, 0, sx, sy);   // bottom edge on a floor at y
  const turned = (g, x, y, a) => box(g, x, y - halfH(a), a);                          // a turned square resting on a floor at y
  function top(g, x, y, h, k = 1) {   // top-down: the triangle points along heading h
    box(g, x, y, h, k, k, 24);
    g.save(); g.translate(x, y); g.rotate(h); g.scale(k, k);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(8, 0); g.lineTo(-4, -6.5); g.lineTo(-4, 6.5); g.closePath(); g.fill(); g.restore();
  }
  function plat(g, x, y, w, h = 7) { g.fillStyle = PLAT; g.strokeStyle = NAVY; g.lineWidth = 1.4; g.beginPath(); g.rect(x, y, w, h); g.fill(); g.stroke(); }
  function floor(g, x0, x1, y = GY) { g.strokeStyle = NAVY; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
  function tdGrid(g) {
    g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath();
    for (let x = 10; x < LW; x += 30) { g.moveTo(x, 6); g.lineTo(x, LH - 6); }
    for (let y = 8; y < LH; y += 30) { g.moveTo(4, y); g.lineTo(LW - 4, y); }
    g.stroke();
  }
  const nz = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const nodust = () => {};   // events are found and dusted automatically by juiced() below
  // one dust particle, a pure function of its age: it bursts out, slows, rises a little, grows and fades
  function mote(g, x, y, age, seed, bias = 0, life = .6, power = 1) {
    if (age < 0 || age > life) return;
    const r1 = nz(seed, 1), r2 = nz(seed, 2), r3 = nz(seed, 3), q = age / life;
    const ang = -Math.PI * (.02 + .96 * r1), sp = (30 + 75 * r2) * power;
    const k = (1 - Math.exp(-age * 6)) / 6;
    const px = x + (Math.cos(ang) * sp + bias * 40 * power) * k, py = y + Math.sin(ang) * sp * .55 * k - 7 * age;
    const sz = (1.6 + 4.2 * r3) * (.75 + q * 1.1) * Math.min(1.3, .8 + power * .35);
    const al = 1 - q * q; g.fillStyle = r3 < .16 ? `rgba(40,38,48,${.85 * al})` : r3 < .55 ? `rgba(120,111,96,${.62 * al})` : `rgba(170,160,140,${.55 * al})`;
    g.beginPath(); g.arc(px, py, sz, 0, TAU); g.fill();
  }
  function burst(g, x, y, age, seed, n = 12, power = 1, bias = 0) { for (let i = 0; i < n; i++) mote(g, x + (nz(seed, i + 9) - .5) * 20, y, age, seed * 31 + i, bias, .45 + .3 * nz(seed, i + 40), power); }
  function dust(g, x, y, age, dir = 0, n = 3) { burst(g, x, y, age, Math.round(x * 7 + y), n * 3, .8, dir * .6); }
  function sparks(g, x, y, u) {
    g.strokeStyle = C.gold; g.lineWidth = 1.6; g.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const a = Math.PI + .5 + i * .45 + Math.sin(u * 40 + i) * .25, r = 5 + 4 * frac(u * 7 + i * .3); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r, y - Math.abs(Math.sin(a)) * r); g.stroke(); }
  }
  const fadeIO = (u, a = .15) => clamp(Math.min(u / a, (P - u) / a));
  const hop = (k, h) => -h * 4 * k * (1 - k);   // a parabola from 0 back to 0 with its peak at -h
  // a ballistic arc in px/s: y down is positive
  const arcY = (y0, vy, g0, t) => y0 + vy * t + .5 * g0 * t * t;

  /* ---------- the twenty-two techniques ----------
     Each has scene(g, u), the level drawn once, and hero(g, u, on), the square with the technique on or off. */
  const T = [];
  const add = (id, name, what, without, scene, hero) => T.push({ id, name, what, without, scene, hero });

  add('turn', 'Turn in place', 'Shift the character’s weight so they don’t just spin on the spot.',
    'Without it, the ghost turns like a turret on the spot: the same change of heading with no step and no weight.',
    tdGrid, (g, u, on) => {
      const d = on ? .55 : .14; let h = 0, k = 0;
      [.55, 2.15].forEach(t0 => { const q = clamp((u - t0) / d); h += Math.PI * (on ? sm(q) : q); if (q > 0 && q < 1) k = q; });
      let x = 100, y = 68, sc = 1;
      if (on && k) {   // the weight moves onto the pivot foot: the body swings round it and dips
        const w = Math.sin(k * Math.PI), side = h + Math.PI / 2;
        x += Math.cos(side) * 8 * w; y += Math.sin(side) * 8 * w; sc = 1 - .1 * w;
        g.fillStyle = 'rgba(21,32,68,.35)'; g.beginPath(); g.arc(100 - Math.cos(side) * 6, 68 - Math.sin(side) * 6, 3, 0, TAU); g.fill();
        for (let i = 0; i < 6; i++) mote(g, 100 - Math.cos(side) * 6, 72 - Math.sin(side) * 6, k * .5 * (.5 + i / 12), Math.round(h * 10) * 7 + i, 0, .45, .45);
      }
      top(g, x, y, h, sc);
    });

  const mmP = u => { const a = TAU * u / P; return [100 + 70 * Math.sin(a), 68 + 34 * Math.sin(2 * a)]; };
  const mmH = u => { const [x0, y0] = mmP(u - .02), [x1, y1] = mmP(u + .02); return Math.atan2(y1 - y0, x1 - x0); };
  add('match', 'Motion matching', 'Find an animation that fits the current pose and the player’s intended path. The hollow dots are the path the stick asks for, the filled dots the path just travelled.',
    'Without it, the ghost snaps to the nearest of eight directions: one clip per stick direction.',
    tdGrid, (g, u, on) => {
      const [x, y] = mmP(u);
      if (on) {
        for (let i = 1; i <= 5; i++) {
          const [px, py] = mmP(u - i * .09), [fx, fy] = mmP(u + i * .09);
          g.fillStyle = NAVY; g.beginPath(); g.arc(px, py, 2.2, 0, TAU); g.fill();
          g.strokeStyle = NAVY; g.lineWidth = 1.2; g.beginPath(); g.arc(fx, fy, 2.8, 0, TAU); g.stroke();
        }
        top(g, x, y, mmH(u));
      } else top(g, x, y, Math.round(mmH(u) / (Math.PI / 4)) * Math.PI / 4);
    });

  const hill = x => 78 + 22 * Math.sin((x - 10) / 180 * TAU * .9);
  add('slope', 'Slope alignment', 'Check the ground ahead and behind to smooth out the change in angle over a hill.',
    'Without it, the ghost stays upright and its corners sink into the hill.',
    g => { g.strokeStyle = NAVY; g.lineWidth = 1.8; g.beginPath(); for (let x = 0; x <= LW; x += 4) x ? g.lineTo(x, hill(x)) : g.moveTo(x, hill(x)); g.stroke(); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u); const x = 10 + 180 * u / P;
      if (on) { const a = Math.atan2(hill(x + 11) - hill(x - 11), 22); box(g, x + Math.sin(a) * S / 2, hill(x) - Math.cos(a) * S / 2, a); }
      else box(g, x, hill(x) - S / 2);
    });

  add('facing', 'Independent facing', 'Let the player circle an enemy while keeping their aim on them.',
    'Without it, the ghost faces where it walks and looks away from the target for half of every lap.',
    g => { tdGrid(g); g.fillStyle = '#fffcf4'; g.strokeStyle = RED; g.lineWidth = 2.4; g.beginPath(); g.arc(100, 68, 9, 0, TAU); g.fill(); g.stroke(); },
    (g, u, on) => {
      const th = TAU * u / P, x = 100 + 70 * Math.cos(th), y = 68 + 40 * Math.sin(th);
      top(g, x, y, on ? Math.atan2(68 - y, 100 - x) : Math.atan2(40 * Math.cos(th), -70 * Math.sin(th)));
    });

  add('analog', 'Analog speed', 'Leave enough range on the stick to walk right up to a ledge without breaking into a run. The bar is how far the stick is pushed.',
    'Without it, the stick is either off or fully on: the ghost runs at full speed and goes over the edge.',
    g => plat(g, 10, 92, 150, 9),
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u, .12);
      let x, y = 92, stick;
      if (on) {
        if (u < 1.6) { const k = u / 1.6; x = 30 + 120 * (1 - (1 - k) ** 2); stick = 1 - k; }
        else if (u < 2.0) { x = 150; stick = 0; }
        else { x = 150 - 120 * sm((u - 2) / 1.1); stick = u < 3.1 ? .45 : 0; }
        g.fillStyle = 'rgba(21,32,68,.12)'; g.fillRect(12, 12, 56, 7);
        g.fillStyle = BLUE; g.fillRect(12, 12, 56 * stick, 7); g.strokeStyle = NAVY; g.lineWidth = 1; g.strokeRect(12, 12, 56, 7);
      } else {
        x = 30 + 125 * u; const over = (x - 162) / 125;
        if (over > 0) y = 92 + 300 * over * over;
      }
      stand(g, x, y);
    });

  add('quick', 'Quick turns', 'Use them sparingly, as they can take away from organic movement, but they add a lot to feeling responsive.',
    'Without it, the ghost swings round in a wide arc before it can head back.',
    tdGrid, (g, u, on) => {
      if (on) {
        const half = u < 1.6 ? 0 : 1, v = u - half * 1.6, dir = half ? -1 : 1, x0 = half ? 160 : 40;
        let x, h = half * Math.PI;
        if (v < 1.3) x = x0 + dir * 114 * v / 1.3;
        else { const q = (v - 1.3) / .3; x = x0 + dir * (114 + 6 * sm(q * 2)); h += Math.PI * sm((q - .15) / .3); dust(g, x - dir * 6, 80, v - 1.3, -dir); }
        top(g, x, 68, h);
      } else {
        const L = 240 + TAU * 20, s = L * u / P;
        let x, y, h;
        if (s < 120) { x = 40 + s; y = 48; h = 0; }
        else if (s < 120 + Math.PI * 20) { const f = -Math.PI / 2 + (s - 120) / 20; x = 160 + 20 * Math.cos(f); y = 68 + 20 * Math.sin(f); h = f + Math.PI / 2; }
        else if (s < 240 + Math.PI * 20) { x = 160 - (s - 120 - Math.PI * 20); y = 88; h = Math.PI; }
        else { const f = Math.PI / 2 + (s - 240 - Math.PI * 20) / 20; x = 40 + 20 * Math.cos(f); y = 68 + 20 * Math.sin(f); h = f + Math.PI / 2; }
        top(g, x, y, h);
      }
    });

  add('air', 'Air steering', 'Let the player line up a landing without losing forward speed.',
    'Without it, the jump is fixed the moment the square leaves the ground: the ghost falls short into the gap.',
    g => { plat(g, -2, 86, 62, 50); plat(g, 140, 100, 62, 40); g.fillStyle = NAVY; g.fillRect(163, 96, 4, 4); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      let x, y = 86;
      if (u < .4) x = 20 + 75 * u;
      else if (u < 1.3) { const k = (u - .4) / .9; x = 50 + (on ? 70 * k + 45 * sm(k) : 70 * k); y = lerp(86, 100, k) + hop(k, 38); }
      else { const d = u - 1.3; if (on) { x = 165 + 10 * sm(d / .4); y = 100; nodust(g, 165, 100, d); } else { x = 120 + 78 * d; y = 100 + 300 * d * d + 15 * d; } }
      stand(g, x, y);
    });

  add('runstart', 'Running start', 'Let speed built on the ground carry into the jump, so a run-up clears a gap that a standing jump can’t.',
    'Without it, every jump covers the same distance: the ghost’s run-up is wasted and it drops into the gap.',
    g => { plat(g, -2, 96, 72, 40); plat(g, 130, 96, 72, 40); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      let x, y = 96;
      if (u < 1) { x = 10 + 55 * u * u; nodust(g, 4, 96, u - .05, -1); }
      else if (u < 1.8) { const k = (u - 1) / .8; x = 65 + (on ? 100 : 35) * k; y = 96 + hop(k, on ? 30 : 22); }
      else { const d = u - 1.8; if (on) { x = 165 + 12 * sm(d / .4); nodust(g, 165, 96, d); } else { x = 100 + 40 * d; y = 96 + 300 * d * d; } }
      stand(g, x, y);
    });

  add('pivot', 'Pivot jump', 'Reverse the stick and jump during the skid for a higher, flipping jump back the other way.',
    'Without it, a jump out of a turn is the same as any other jump.',
    g => floor(g, 0, LW),
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u, .1);
      const T1 = on ? 1.0 : .6, Hh = on ? 62 : 28, X2 = on ? 70 : 90, land = 1.05 + T1;
      if (u < .8) stand(g, 30 + 100 * u, GY);
      else if (u < 1.05) { const q = (u - .8) / .25; stand(g, 110 + 8 * sm(q), GY, 1 + .1 * Math.sin(q * Math.PI), 1 - .1 * Math.sin(q * Math.PI)); nodust(g, 122, GY, u - .8, 1); }
      else if (u < land) { const k = (u - 1.05) / T1, a = on ? -TAU * sm(k) : 0; box(g, lerp(118, X2, k), GY + hop(k, Hh) - halfH(a), a); }
      else { const d = u - land; nodust(g, X2, GY, d); stand(g, lerp(X2, 30, sm((d - .2) / (2.95 - land))), GY); }
    });

  add('chain', 'Jump chaining', 'Give the next jump a bit more height if the player jumps again just as they land.',
    'Without it, the ghost’s three jumps are all the same height, however well they are timed.',
    g => floor(g, 0, LW),
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      const x = 15 + 170 * u / P, J = on ? [[.3, .55, 16], [.88, .7, 30], [1.61, .95, 56]] : [[.3, .55, 16], [.88, .55, 16], [1.46, .55, 16]];
      let y = GY;
      J.forEach(([t0, d, h], i) => { const k = (u - t0) / d; if (k >= 0 && k <= 1) y = GY + hop(k, h); if (i === 2 || !on) nodust(g, x, GY, u - t0 - d); });
      stand(g, x, y);
    });

  add('hold', 'Hold for height', 'Release the jump button early for a short hop, or hold it to clear a taller obstacle. The pill lights while the button is held.',
    'Without it, every jump is one height: enough for the low block, too low for the tall one.',
    g => { floor(g, 0, LW); plat(g, 64, GY - 10, 12, 10); plat(g, 138, GY - 40, 12, 40); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      let x = 10 + 180 * u / P, y = GY, held = false;
      const jump = (xa, xb, h) => { if (x > xa && x < xb) { const k = (x - xa) / (xb - xa); y = GY + hop(k, h); if (k < (h > 30 ? .5 : .18)) held = true; } };
      if (on) { jump(44, 96, 18); jump(108, 180, 58); }
      else {
        jump(44, 96, 30);
        if (x > 108) {   // the fixed jump meets the tall block's face and drops down it
          const xc = 128, tc = (xc - 10) * P / 180;
          if (x < xc) jump(108, 180, 30);
          else { const k = (xc - 108) / 72, yc = GY + hop(k, 30); x = xc; y = Math.min(GY, yc + 300 * (u - tc) ** 2); }
        }
      }
      if (on) {
        g.fillStyle = held ? BLUE : 'rgba(21,32,68,.1)'; g.strokeStyle = NAVY; g.lineWidth = 1;
        g.beginPath(); g.roundRect(12, 10, 34, 13, 6.5); g.fill(); g.stroke();
        g.fillStyle = held ? '#fff' : NAVY; g.font = '700 9px Jost'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('JUMP', 29, 16.8);
      }
      stand(g, x, y);
    });

  add('slidejump', 'Slide jump', 'Jump out of a slide to carry that speed across a gap.',
    'Without it, the slide’s speed is lost on takeoff and the ghost drops into the gap.',
    g => { plat(g, -2, 100, 102, 40); plat(g, 140, 100, 62, 40); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      const slideK = u < .5 ? 0 : u < 1.1 ? sm((u - .5) / .12) : 1 - sm((u - 1.1) / .15);
      const sx = 1 + .55 * slideK, sy = 1 - .5 * slideK;
      let x, y = 100;
      if (u < .5) x = 10 + 70 * u;
      else if (u < 1.1) { x = 45 + 50 * (u - .5) / .6; nodust(g, x - 12, 100, frac((u - .5) / .15) * .3, -1, 2); }
      else if (on ? u < 1.8 : u < 1.6) { const T1 = on ? .7 : .5, k = (u - 1.1) / T1; x = 95 + (on ? 70 : 17) * k; y = 100 + hop(k, on ? 28 : 20); }
      else if (on) { const d = u - 1.8; x = 165 + 18 * sm(d / .5); nodust(g, 165, 100, d); }
      else { const d = u - 1.6; x = 112 + 25 * d; y = 100 + 300 * d * d + 30 * d; }
      stand(g, x, y, sx, sy);
    });

  add('dive', 'Dive & roll', 'Roll out of a dive so you can go straight back into a run.',
    'Without it, the ghost lands flat, lies still, and starts again from a walk.',
    g => floor(g, 0, LW),
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      if (u < .6) return stand(g, 15 + 75 * u, GY);
      if (u < 1.2) { const k = (u - .6) / .6, a = Math.PI / 4 * sm(k * 1.4); box(g, 60 + 52 * k, GY + hop(k, 22) - halfH(a), a); return; }
      const d = u - 1.2;
      if (on) {
        if (d < .8) { const q = d / .8; turned(g, 112 + 70 * q, GY, Math.PI / 4 + 7 * Math.PI / 4 * q); nodust(g, 112, GY, d); }
        else stand(g, 182 + 8 * sm((d - .8) / .4), GY);
      } else {
        nodust(g, 112, GY, d);
        if (d < .15) turned(g, 112, GY, Math.PI / 4 * (1 - d / .15));
        else if (d < 1.0) stand(g, 112, GY, 1.15, .85);
        else stand(g, 112 + 40 * ((d - 1) / 1) ** 2, GY, 1, 1);
      }
    });

  add('ramp', 'Ramp launch', 'Launch at the angle of the ramp, so a steeper ramp sends you higher.',
    'Without it, the ghost leaves the ramp flat and drops off the end.',
    g => { floor(g, 0, LW); g.fillStyle = PLAT; g.strokeStyle = NAVY; g.lineWidth = 1.4; g.beginPath(); g.moveTo(80, GY); g.lineTo(110, GY - 40); g.lineTo(110, GY); g.closePath(); g.fill(); g.stroke(); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      const al = Math.atan2(40, 30);
      if (u < .7) return stand(g, 10 + 100 * u, GY);
      if (u < 1.0) { const q = (u - .7) / .3, a = -al * sm(q * 4); box(g, 80 + 30 * q + Math.sin(a) * S / 2, GY - 40 * q - Math.cos(a) * S / 2, a); return; }
      const t = u - 1.0, vx = 95, vy = on ? -147 : 0, y = arcY(GY - 40, vy, 500, t), land = on ? .79 : .4;
      if (t < land) { const a = on ? -al * (1 - sm(t / .6)) : 0; box(g, 110 + vx * t, y - halfH(a), a); }
      else { const d = t - land, xl = 110 + vx * land; stand(g, xl + 60 * (1 - Math.exp(-d * 3)) * .5, GY); nodust(g, xl, GY, d); }
    });

  add('landslide', 'Landing slide', 'Slide as you land to go straight under a low opening.',
    'Without it, the ghost lands on its feet and runs into the overhang.',
    g => { floor(g, 0, LW); plat(g, -2, 60, 52, GY - 60); plat(g, 120, 30, 55, GY - 16 - 30); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      if (u < .4) return stand(g, 10 + 100 * u, 60);
      const tf = Math.sqrt(2 * 52 / 600);
      if (u < .4 + tf) { const t = u - .4; return stand(g, 50 + 100 * t, 60 + 300 * t * t); }
      const d = u - .4 - tf, xl = 50 + 100 * tf;
      nodust(g, xl, GY, d);
      if (on) {
        const xx = Math.min(192, xl + 100 * d), k = sm(d / .1) * (1 - sm((xx - 178) / 10));
        stand(g, xx, GY, 1 + .6 * k, 1 - .5 * k);
        if (xx < 178) nodust(g, xx - 14, GY, frac(d / .15) * .3, -1, 2);
      } else {
        const hit = (110 - xl) / 100;
        if (d < hit) stand(g, xl + 100 * d, GY, d < .1 ? 1.15 : 1, d < .1 ? .85 : 1);
        else { const e = d - hit; stand(g, 110 - 6 * Math.sin(clamp(e / .25) * Math.PI / 2), GY, e < .08 ? .85 : 1, e < .08 ? 1.15 : 1); }
      }
    });

  add('vault', 'Vaulting', 'Let the player clear low obstacles without slowing down to line up a jump.',
    'Without it, the ghost stops at the box, hops over from a standstill and builds its speed up again.',
    g => { floor(g, 0, LW); plat(g, 100, GY - 22, 22, 22); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      if (on) {
        const x = 10 + 75 * Math.min(u, 2.4);
        if (x > 72 && x < 150) { const k = (x - 72) / 78, a = .35 * Math.sin(Math.PI * k); box(g, x, GY - 27 * Math.sin(Math.PI * k) ** .35 - halfH(a), a); }
        else stand(g, x, GY);
      } else {
        if (u < 1.2) stand(g, 10 + 78 * sm(u / 1.2 * .5 + .5) * 2 - 78, GY);
        else if (u < 1.7) stand(g, 88, GY);
        else if (u < 2.35) { const k = (u - 1.7) / .65; stand(g, 88 + 46 * k, GY + hop(k, 36)); }
        else stand(g, 134 + 60 * ((u - 2.35) / .85) ** 2, GY);
      }
    });

  add('wallkick', 'Wall kick', 'Kick off one wall toward the other to climb a narrow shaft.',
    'Without it, the ghost slides down every wall it reaches and ends up where it started.',
    g => { floor(g, 60, 140); plat(g, 52, 6, 8, GY - 6); plat(g, 140, 6, 8, GY - 6); },
    (g, u, on) => {
      const L = 70, R = 130, hopTo = (a, b, t0, d) => { const k = (u - t0) / d; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k) - 10 * Math.sin(Math.PI * k)]; };
      let p = [L, 102];
      if (on) {
        const pts = [[L, 102], [R, 80], [L, 58], [R, 36], [L, 16]];
        g.globalAlpha *= clamp(Math.min(u / .15, (2.7 - u) / .2));
        for (let i = 0; i < 4; i++) { const t0 = .3 + i * .45; if (u >= t0) { p = u < t0 + .45 ? hopTo(pts[i], pts[i + 1], t0, .45) : pts[i + 1]; if (i) dust(g, pts[i][0] + (pts[i][0] < 100 ? -10 : 10), pts[i][1], u - t0, 0, 2); } }
      } else {
        if (u > .3 && u < .75) p = hopTo([L, 102], [R, 70], .3, .45);
        else if (u >= .75 && u < 1.6) p = [R, lerp(70, 102, sm((u - .75) / .85))];
        else if (u >= 1.6 && u < 2.05) p = hopTo([R, 102], [L, 70], 1.6, .45);
        else if (u >= 2.05) p = [L, lerp(70, 102, sm((u - 2.05) / .85))];
      }
      box(g, p[0], p[1]);
    });

  const liftY = u => u < .7 ? 112 : u < 1.3 ? 112 - 80 * (u - .7) : u < 2.0 ? 64 : u < 2.6 ? 64 + 80 * (u - 2.0) : 112;
  add('lift', 'Lift momentum', 'Add some of the lift’s upward speed to the jump, so you can reach a higher platform.',
    'Without it, the jump ignores the lift: the ghost comes up short and hits the side of the ledge.',
    (g, u) => { floor(g, 0, LW, 126); plat(g, 118, 44, 84, 82); plat(g, 30, liftY(u), 44, 7); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      if (u < 1.25) return stand(g, 52, liftY(u));
      const t = u - 1.25, vy = on ? -220 : -140, y0 = 68;
      if (on) {
        const tl = (220 + Math.sqrt(220 * 220 - 4 * 300 * 24)) / 600;
        if (t < tl) stand(g, 52 + 120 * t, arcY(y0, vy, 600, t));
        else { const d = t - tl, xl = 52 + 120 * tl; stand(g, xl + 22 * sm(d / .4), 44); nodust(g, xl, 44, d); }
      } else {
        const tc = (108 - 52) / 120;
        if (t < tc) stand(g, 52 + 120 * t, arcY(y0, vy, 600, t));
        else { const yc = arcY(y0, vy, 600, tc), d = t - tc; stand(g, 108, Math.min(126, yc + 300 * d * d)); }
      }
    });

  const SW = { px: 70, py: 18, L: 56, A: .85, w: TAU / 1.5 };
  SW.tr = (2.5 * Math.PI + Math.asin(.45 / SW.A)) / SW.w;
  const swTh = t => SW.A * Math.sin(SW.w * t - Math.PI / 2);
  add('swing', 'Swing release', 'Keep your speed and direction as you let go, so you can time the release for height or distance.',
    'Without it, letting go throws the speed away and drops the ghost straight down.',
    g => { floor(g, 0, LW, 126); plat(g, 150, 100, 52, 26); g.strokeStyle = NAVY; g.lineWidth = 1.6; g.beginPath(); g.moveTo(SW.px - 14, SW.py); g.lineTo(SW.px + 14, SW.py); g.stroke(); g.fillStyle = '#fffcf4'; g.beginPath(); g.arc(SW.px, SW.py, 3, 0, TAU); g.fill(); g.stroke(); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      const R = SW.L + S / 2;
      if (u < SW.tr) {
        const th = swTh(u), x = SW.px + R * Math.sin(th), y = SW.py + R * Math.cos(th);
        g.strokeStyle = NAVY; g.lineWidth = 1.4; g.beginPath(); g.moveTo(SW.px, SW.py); g.lineTo(SW.px + SW.L * Math.sin(th), SW.py + SW.L * Math.cos(th)); g.stroke();
        return box(g, x, y, -th);
      }
      const th = swTh(SW.tr), om = SW.A * SW.w * Math.cos(SW.w * SW.tr - Math.PI / 2), x0 = SW.px + R * Math.sin(th), y0 = SW.py + R * Math.cos(th), t = u - SW.tr;
      if (on) {
        const vx = R * om * Math.cos(th), vy = -R * om * Math.sin(th), ty = 100 - S / 2;
        const tl = (-vy + Math.sqrt(vy * vy + 2 * 500 * (ty - y0))) / 500;
        if (t < tl) box(g, x0 + vx * t, arcY(y0, vy, 500, t), -th * (1 - sm(t / tl)));
        else { const d = t - tl, xl = x0 + vx * tl; stand(g, Math.min(190, xl + 14 * sm(d / .3)), 100); nodust(g, xl, 100, d); }
      } else {
        const ty = 126 - S / 2, tl = Math.sqrt(2 * (ty - y0) / 500);
        if (t < tl) box(g, x0, arcY(y0, 0, 500, t), -th * (1 - sm(t / tl)));
        else { stand(g, x0, 126); nodust(g, x0, 126, t - tl); }
      }
    });

  // carve a turn is seen from behind: the road bends left and right and the square rolls into each bend
  const bend = u => Math.sin(TAU * u / P);
  add('carve', 'Carve a turn', 'Lean into tighter turns and ease back upright as you straighten out. Seen from behind.',
    'Without it, the ghost stays bolt upright through every bend.',
    (g, u) => {
      const b = bend(u), pt = d => [100 + b * d * d * 62, 34 + 98 * (1 - d) ** 1.8], hw = d => 6 + 60 * (1 - d) ** 1.8;
      g.strokeStyle = NAVY; g.lineWidth = 1.6;
      [-1, 1].forEach(s => { g.beginPath(); for (let i = 0; i <= 24; i++) { const d = i / 24, [x, y] = pt(d), xx = x + s * hw(d); i ? g.lineTo(xx, y) : g.moveTo(xx, y); } g.stroke(); });
      g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 34); g.lineTo(LW, 34); g.stroke();
      g.fillStyle = 'rgba(21,32,68,.35)';
      for (let i = 0; i < 6; i++) { const d = 1 - frac(i / 6 + u * .8); if (d > .95) continue; const [x, y] = pt(d), w = 1 + 3 * (1 - d) ** 1.8; g.fillRect(x - w / 2, y - w * 1.5, w, w * 3); }
    },
    (g, u, on) => {
      const lean = on ? .5 * bend(u - .12) : 0;
      g.fillStyle = 'rgba(21,32,68,.15)'; g.beginPath(); g.ellipse(100 + lean * 6, 118, 13, 3, 0, 0, TAU); g.fill();
      g.save(); g.translate(100, 118); g.rotate(lean); box(g, 0, -S / 2 - 2, 0, 1.1, 1.1); g.restore();
      if (on && Math.abs(lean) > .2) for (let k = 0; k < 8; k++) {   // grit thrown off the outside edge in a hard lean
        const ph = u * 6 + k / 8, age = frac(ph) * .45, sd = Math.floor(ph) * 17 + k;
        mote(g, 100 - Math.sign(lean) * 12, 120, age, sd, -Math.sign(lean) * .9, .45, .6 * Math.min(1, (Math.abs(lean) - .2) * 4));
      }
    });

  add('wallrun', 'Wall run', 'Run along a wall to cross a gap, then jump off it to the far side.',
    'Without it, the ghost’s jump is a plain jump and falls into the gap.',
    g => { g.fillStyle = WALL; g.strokeStyle = '#cbbf9f'; g.lineWidth = 1; g.beginPath(); g.rect(56, 26, 96, 62); g.fill(); g.stroke(); g.beginPath(); for (let r = 1; r < 4; r++) { const y = 26 + r * 15.5; g.moveTo(56, y); g.lineTo(152, y); for (let x = 56 + (r % 2) * 12; x < 152; x += 24) { g.moveTo(x, y); g.lineTo(x, y - 15.5); } } g.stroke(); plat(g, -2, 100, 57, 40); plat(g, 150, 100, 52, 40); },
    (g, u, on) => {
      g.globalAlpha *= fadeIO(u);
      if (u < .45) return stand(g, 10 + 90 * u, 100);
      if (!on) { const t = u - .45, k = t / .5; if (k < 1) return stand(g, 50 + 46 * k, 100 + hop(k, 22)); const d = t - .5; return stand(g, 96 + 30 * d, 100 + 300 * d * d + 20 * d); }
      if (u < .7) { const k = (u - .45) / .25; return box(g, lerp(50, 68, k), lerp(90, 70, k) - 6 * Math.sin(Math.PI * k), -.2 * k); }
      if (u < 1.5) {
        const k = (u - .7) / .8, x = 68 + 70 * k;
        g.fillStyle = 'rgba(21,32,68,.3)';
        for (let i = 0; i < 6; i++) { const fx = 70 + i * 12; if (fx < x - 6) g.fillRect(fx, 80 + (i % 2) * 3 + 2 * k * k, 4, 2); }
        return box(g, x, 70 + 6 * k * k, -.2);
      }
      if (u < 1.85) { const k = (u - 1.5) / .35; return box(g, lerp(138, 168, k), lerp(76, 90, k) - 8 * Math.sin(Math.PI * k), -.2 * (1 - k)); }
      const d = u - 1.85; nodust(g, 168, 100, d); stand(g, 168 + 10 * sm(d / .3), 100);
    });

  add('rail', 'Rail transfer', 'Extend the rail a little past the takeoff point to allow for a late jump. The dashed line is the extra rail.',
    'Without it, the rail ends where it is drawn: the ghost drops off before the late press and falls.',
    g => {
      g.strokeStyle = NAVY; g.lineWidth = 3; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(8, 50); g.lineTo(100, 50); g.moveTo(118, 88); g.lineTo(196, 88); g.stroke();
      g.lineWidth = 1.4; g.beginPath(); [30, 78, 140, 180].forEach(x => { const y = x < 110 ? 50 : 88; g.moveTo(x, y); g.lineTo(x, y + 14); }); g.stroke();
    },
    (g, u, on) => {
      if (on) { g.save(); g.strokeStyle = BLUE; g.lineWidth = 2.4; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(100, 50); g.lineTo(114, 50); g.stroke(); g.restore(); }
      g.globalAlpha *= fadeIO(u);
      const press = 1.1;
      if (u >= press && u < press + .25 && on) { const k = (u - press) / .25; g.strokeStyle = `rgba(85,98,235,${1 - k})`; g.lineWidth = 1.5; g.beginPath(); g.arc(110, 40, 10 + 10 * k, 0, TAU); g.stroke(); }
      if (u < press && (on || u < .98)) { const x = 15 + 86.4 * u; sparks(g, x - 8, 50, u); return stand(g, x, 50); }
      if (!on) { const d = u - .98; return stand(g, 100 + 86 * d, 50 + 300 * d * d); }
      if (u < press + .55) { const k = (u - press) / .55; return stand(g, lerp(110, 150, k), lerp(50, 88, k) + hop(k, 18)); }
      const d = u - press - .55, x = Math.min(190, 150 + 80 * d); sparks(g, x - 8, 88, u); stand(g, x, 88);
    });

  /* ---------- the automatic juice ----------
     juiced() samples a hero's pose over the last 0.6 s and the next 0.17 s (fn drawn into a context that ignores every
     call), finds takeoffs, landings, skids, slides and fast runs from the motion of its bottom edge, then draws dust
     for them and draws the hero with crouch, stretch, landing squash, air tilt and a speed trail. Pure function of u. */
  const NG = new Proxy({}, { get: () => () => {}, set: () => true });
  function juiced(g, fn, u, o = {}) {
    const h = 1 / 60, N0 = 36, N1 = 10, umax = o.umax ?? P; u = Math.round(u * 60) / 60;
    const X = [], B = [], SX = [], PS = [];
    for (let i = -N0; i <= N1; i++) {
      CAP = []; fn(NG, clamp(u + i * h, 0, umax - 1e-4)); const p = CAP[0] || [0, 0, 0, 1, 1]; CAP = null;
      const [cx, cy, a, sx, sy] = p; PS.push(p); X.push(cx); SX.push(sx);
      B.push(cy + S / 2 * (Math.abs(Math.cos(a)) * sy + Math.abs(Math.sin(a)) * sx));
    }
    const n = X.length, i0 = N0, vx = i => (X[i + 1] - X[i]) / h, vy = i => (B[i + 1] - B[i]) / h;
    const ay = i => (vy(i) - vy(i - 1)) / h, inAir = i => i > 0 && i < n - 1 && ay(i) > 150;
    const abs = i => Math.round((u + (i - i0) * h) * 60), sgn = v => v < 0 ? -1 : 1;
    let land = null, take = null, nextTake = null, nextLand = null;
    for (let i = 1; i < n - 1; i++) {
      const a0 = vy(i - 1), a1 = vy(i), isLand = a0 > 50 && Math.abs(a1) < 15, isTake = Math.abs(a0) < 15 && a1 < -100;
      if (i <= i0) { if (isLand) land = [i, a0]; if (isTake) take = [i, a1]; }
      else { if (isTake && !nextTake) nextTake = [i, a1]; if (isLand && !nextLand) nextLand = [i, a0]; }
    }
    // dust: bursts on takeoff and landing, sprays while skidding and sliding, kicks while running fast
    if (!o.noDust) for (let i = 1; i <= i0; i++) {
      if (o.after && (u + (i - i0) * h) < o.after) continue;
      const age = (i0 - i) * h, v = vx(i), f = abs(i), ground = Math.abs(vy(i)) < 15 && !inAir(i);
      const a0 = vy(i - 1), a1 = vy(i);
      if (a0 > 50 && Math.abs(a1) < 15) { const k = clamp(a0 / 260); burst(g, X[i], B[i], age, f, Math.round(12 + 16 * k), .8 + .7 * k); }
      if (Math.abs(a0) < 15 && a1 < -100) burst(g, X[i], B[i], age, f, 10, .75, -sgn(v) * .4);
      if (!ground || f % 2) continue;
      const dec = sgn(v) * (v - vx(i - 1)) / h;
      if (Math.abs(v) > 20 && dec < -300) for (let k = 0; k < 3; k++) mote(g, X[i] + sgn(v) * S * .4, B[i], age, f * 5 + k, sgn(v) * .6, .55, .8);
      else if (SX[i] > 1.3 && Math.abs(v) > 20) for (let k = 0; k < 3; k++) mote(g, X[i] - sgn(v) * S * .5, B[i], age, f * 5 + k, -sgn(v) * .4, .55, .7);
      else if (Math.abs(v) > 85 && f % 4 === 0) for (let k = 0; k < 2; k++) mote(g, X[i] - sgn(v) * S * .4, B[i], age, f * 5 + k, -sgn(v) * .5, .4, .55);
    }
    // body: crouch before a takeoff, stretch after it, squash and spring back on landing, tilt in the air
    let sx = 1, sy = 1, tilt = 0, trail = null;
    if (!o.noSquash) {
      if (land && !(o.after && u - (i0 - land[0]) * h < o.after)) { const tL = (i0 - land[0]) * h; if (tL < .26) { const amt = .42 * clamp(land[1] / 260), q = tL / .26, f = (1 - q) ** 2 * Math.cos(q * 4.2); sx *= 1 + amt * f; sy *= 1 - amt * f; } }
      if (take) { const tT = (i0 - take[0]) * h; if (tT < .18) { const st = .3 * (1 - tT / .18) ** 2; sy *= 1 + st; sx /= 1 + st; } }
      if (nextTake) { const uT = (nextTake[0] - i0) * h; if (uT < .09) { const c = .26 * sm(1 - uT / .09); sy *= 1 - c; sx *= 1 + c * .7; } }
    }
    if (!o.noTilt && inAir(i0)) {
      let a = i0, b = i0; while (a > 1 && inAir(a - 1)) a--; while (b < n - 2 && inAir(b + 1)) b++;
      tilt = .24 * clamp(vx(i0) / 170, -1, 1) * sm(Math.min(i0 - a, b - i0) * h / .1);
    }
    if (!o.noTrail && inAir(i0) && Math.hypot(vx(i0), vy(i0)) > 220) trail = [PS[i0 - 6], PS[i0 - 4], PS[i0 - 2]];
    JUICE = { a: tilt, sx, sy, trail }; fn(g, u); JUICE = null;
  }

  /* ---------- the chain: one course, in world units, ground at y = 0 and up negative ---------- */
  const AL = Math.atan2(36, 40), CC = (-20 + 170 * Math.tan(AL)) / (170 * 170), END = 1060;
  function pose(x) {   // centre x, centre y, angle, stretch x, stretch y
    const up = (b, a = 0, sx = 1, sy = 1) => [x, b - (a ? halfH(a) : S * sy / 2), a, sx, sy];
    if (x < 140) return up(0);
    if (x < 330) { const k = (x - 140) / 190; return up(hop(k, 86), Math.PI / 4 * sm((x - 230) / 80)); }
    if (x < 400) return up(0, Math.PI / 4 + 7 * Math.PI / 4 * (x - 330) / 70);
    if (x < 440) return up(0);
    if (x < 570) { const f = sm((x - 440) / 14); return up(0, 0, 1 + .55 * f, 1 - .5 * f); }
    if (x < 690) { const k = (x - 570) / 120, f = 1 - sm(k / .2); return up(hop(k, 34), 0, 1 + .55 * f, 1 - .5 * f); }
    if (x < 720) { const f = x < 702 ? Math.sin((x - 690) / 12 * Math.PI) : 0; return up(0, 0, 1 + .15 * f, 1 - .15 * f); }
    if (x < 760) { const q = (x - 720) / 40, a = -AL * sm(q * 3); return [x + Math.sin(a) * S / 2, -36 * q - Math.cos(a) * S / 2, a, 1, 1]; }
    if (x < 930) { const d = x - 760, a = -AL * (1 - sm(d / 100)); return up(-36 - Math.tan(AL) * d + CC * d * d, a); }
    const f = x < 944 ? Math.sin((x - 930) / 14 * Math.PI) : 0; return up(-56, 0, 1 + .15 * f, 1 - .15 * f);
  }
  function course(g) {
    g.fillStyle = PLAT; g.strokeStyle = NAVY; g.lineWidth = 1.5;
    const r = (x, y, w, h) => { g.beginPath(); g.rect(x, y, w, h); g.fill(); g.stroke(); };
    r(-80, 0, 660, 70); r(660, 0, 60, 70); r(580, 44, 80, 26); r(760, 40, 140, 30); r(900, -56, 260, 126);
    g.beginPath(); g.moveTo(720, 0); g.lineTo(760, -36); g.lineTo(760, 40); g.lineTo(720, 40); g.closePath(); g.fill(); g.stroke();
    r(215, -52, 14, 52);   // the tall block the held jump clears
    r(470, -72, 75, 57);   // the low overhang the slide passes under
  }
  function chainFx() {}   // dust comes from juiced()
  const heroAt = (g, x) => { const [cx, cy, a, sx, sy] = pose(x); box(g, cx, cy, a, sx, sy); };
  // timing: carrying momentum, one smooth run; stopping, each move ends at rest and the next starts from rest
  const V = END / (3.0 - .25 * (1 - Math.exp(-3.0 / .25)));
  const xCarry = t => Math.min(END, V * (t - .25 * (1 - Math.exp(-t / .25))));
  const JOINTS = [0, 110, 400, 705, 960, END], VS = .8 * V, RAMP = .2, REST = .35;
  const SEG = JOINTS.slice(1).map((b, i) => { const L = b - JOINTS[i]; return { a: JOINTS[i], L, d: L / VS + RAMP }; });
  const STOP_DUR = SEG.reduce((s, q) => s + q.d + REST, 0) - REST;
  function xStop(t) {
    for (const q of SEG) {
      if (t < q.d) {   // a trapezoid speed profile: RAMP seconds up to VS, steady, RAMP seconds down
        const up = .5 * VS * RAMP;
        if (t < RAMP) return q.a + .5 * VS * t * t / RAMP;
        if (t > q.d - RAMP) { const r = q.d - t; return q.a + q.L - .5 * VS * r * r / RAMP; }
        return q.a + up + VS * (t - RAMP);
      }
      t -= q.d; if (t < REST) return q.a + q.L; t -= REST;
    }
    return END;
  }
  const CARRY_DUR = 3.0;
  const TILE_CHAIN = {
    id: 'chainmoves', name: 'Chaining moves', wide: true,
    what: 'When you’re chaining a lot of movements together, it’s important that it feels fluid and cohesive. A long held jump into a dive into a slide should feel like one momentum carries you through all of the movements.',
    without: 'Without it, the ghost stops after every move and starts the next one from rest. The next slide plays both runs in full.',
  };

  /* ---------- slide 1: the grid ---------- */
  const scenes = {}, FLAT = new Set(['turn', 'match', 'facing', 'quick', 'carve']);
  const OPT = { slope: { noTilt: true, noDust: true, noSquash: true }, swing: { noTilt: true, after: SW.tr + .02 }, rail: { noDust: true }, wallkick: { noTilt: true } };   // top-down and rear views: no automatic juice
  const COLS = 6, ROWS = 4, GAP = 10, TW = (W - GAP * (COLS - 1)) / COLS, TH = (H - GAP * (ROWS - 1)) / ROWS, HEAD = 24;
  const SC = Math.min(TW / LW, (TH - HEAD - 4) / LH), TILES = [...T, TILE_CHAIN];
  const rectOf = i => { const c = i % COLS, r = Math.floor(i / COLS); return [c * (TW + GAP), r * (TH + GAP), i === 22 ? TW * 2 + GAP : TW, TH]; };
  function drawChainTile(g, u, ghost, lw) {
    const x = xCarry(Math.min(u, CARRY_DUR)), cam = clamp(x - lw * .36, -60, 1160 - lw);
    g.save(); g.translate(-cam, 110);
    course(g);
    if (ghost) { g.save(); g.globalAlpha = .3; juiced(g, (gg, uu) => heroAt(gg, xStop(uu)), u, { umax: STOP_DUR }); g.restore(); }
    g.globalAlpha = fadeIO(u); juiced(g, (gg, uu) => heroAt(gg, xCarry(Math.min(uu, CARRY_DUR))), u, { umax: P });
    g.restore();
  }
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
      const u = st.t % P;
      g.clearRect(0, 0, W, H);
      TILES.forEach((tc, i) => {
        const [x, y, tw, th] = rectOf(i);
        g.save();
        g.fillStyle = 'rgba(255,252,244,.92)'; g.beginPath(); g.roundRect(x, y, tw, th, 12); g.fill();
        g.font = '800 14px Montserrat'; g.fillStyle = C.ink; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(tc.name, x + 11, y + 15);
        g.beginPath(); g.roundRect(x, y, tw, th, 12); g.clip();
        g.translate(x + (tw - (tc.wide ? tw / SC : LW) * SC) / 2, y + HEAD); g.scale(SC, SC);
        if (tc.wide) drawChainTile(g, u, st.ghost, tw / SC);
        else {
          tc.scene(g, u);
          const flat = FLAT.has(tc.id), o = OPT[tc.id] || {};
          const draw = on => flat ? tc.hero(g, u, on) : juiced(g, (gg, uu) => tc.hero(gg, uu, on), u, o);
          if (st.ghost) { g.save(); g.globalAlpha = .3; draw(false); g.restore(); }
          g.save(); draw(true); g.restore();
        }
        g.restore();
        if (i === st.pick) { g.strokeStyle = C.navy; g.lineWidth = 3; g.beginPath(); g.roundRect(x + 1.5, y + 1.5, tw - 3, th - 3, 11); g.stroke(); }
      });
      if (st.key !== st.pick) {
        st.key = st.pick; const tc = TILES[st.pick];
        say($(s, '.sh-pick'), `<b>${tc.name}</b><p>${tc.what}</p><p>${tc.without}</p>`);
      }
    }
    scenes.grid = { seek(t, ghost) { st.frozen = true; st.t = t; if (ghost != null) st.ghost = ghost; render(); }, dur: () => P };
    return dt => { if (st.play && !st.frozen) st.t += dt; render(); };
  });

  /* ---------- slide 2: carry the momentum, or stop after each move ---------- */
  canvasDemo('chain', (s, cv, g) => {
    const st = { play: true, t: 0, frozen: false, slow: false, key: '' };
    const playBtn = $(s, '.ch-play'), slowBtn = $(s, '.ch-slow');
    playBtn.onclick = () => { st.play = !st.play; playBtn.classList.toggle('on', st.play); playBtn.textContent = st.play ? '❚❚ Pause' : '▶ Play'; };
    $(s, '.ch-restart').onclick = () => { st.t = 0; };
    slowBtn.onclick = () => { st.slow = !st.slow; slowBtn.classList.toggle('on', st.slow); };
    const DUR = Math.ceil((STOP_DUR + .8) * 10) / 10, K = 1032 / 1200, LANE = 152, TOPS = [0, LANE + 12];
    const LANES = [['Carry momentum', xCarry, CARRY_DUR, BLUE], ['Stop after each move', xStop, STOP_DUR, '#9a8f74']];
    const spd = (fx, t) => Math.abs(fx(t + .02) - fx(t - .02)) / .04;
    const VMAX = V * 1.05, GX = 60, GW = W - 80, GT = 2 * LANE + 40, GH = H - GT - 30;
    function render() {
      const t = st.t;
      g.clearRect(0, 0, W, H);
      LANES.forEach(([name, fx, dur, col], i) => {
        const y0 = TOPS[i], tt = Math.min(t, dur), x = fx(tt);
        g.save(); g.fillStyle = 'rgba(255,252,244,.92)'; g.beginPath(); g.roundRect(0, y0, W, LANE, 12); g.fill(); g.clip();
        g.font = '800 15px Montserrat'; g.fillStyle = C.ink; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(name, 14, y0 + 16);
        g.fillStyle = col; g.fillRect(14, y0 + 26, 40, 4);
        g.font = '700 15px Jost'; g.textAlign = 'right'; g.fillStyle = C.ink;
        g.fillText(t >= dur ? `finished in ${dur.toFixed(1)} s` : `${tt.toFixed(1)} s`, W - 14, y0 + 16);
        g.translate(W / 2 - 1200 * K / 2 + 60 * K, y0 + 124); g.scale(K, K);
        course(g); juiced(g, (gg, uu) => heroAt(gg, fx(uu)), t, { umax: DUR + 1 });
        g.restore();
      });
      // the two speed curves, with a playhead
      g.fillStyle = 'rgba(255,252,244,.92)'; g.beginPath(); g.roundRect(0, GT - 14, W, H - GT + 14, 12); g.fill();
      g.font = '800 14px Montserrat'; g.fillStyle = C.ink; g.textAlign = 'left'; g.fillText('Speed over time', 14, GT + 2);
      g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(GX, GT + 14); g.lineTo(GX, GT + GH); g.lineTo(GX + GW, GT + GH); g.stroke();
      g.font = '500 12px Jost'; g.fillStyle = C.muted; g.textAlign = 'center';
      for (let s2 = 0; s2 <= Math.floor(DUR); s2++) g.fillText(`${s2} s`, GX + GW * s2 / DUR, GT + GH + 13);
      LANES.forEach(([, fx, dur, col]) => {
        g.strokeStyle = col; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath();
        for (let i = 0; i <= 300; i++) { const tt = DUR * i / 300, v = tt > dur ? 0 : spd(fx, tt), px = GX + GW * tt / DUR, py = GT + GH - (GH - 18) * v / VMAX; i ? g.lineTo(px, py) : g.moveTo(px, py); }
        g.stroke();
      });
      const px = GX + GW * clamp(t / DUR); g.strokeStyle = NAVY; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, GT + 10); g.lineTo(px, GT + GH); g.stroke();
      const phase = t < CARRY_DUR ? 0 : t < STOP_DUR ? 1 : 2;
      if (phase !== st.key) {
        st.key = phase;
        say($(s, '.ch-out'), [
          'Both runs use the same moves on the same course: a held jump, a dive and roll, a slide, a slide jump and a ramp launch.',
          `Carrying momentum, the chain is one run of ${CARRY_DUR.toFixed(1)} s and the speed curve stays high from the first step to the last.`,
          `Stopping after each move, the same chain takes ${STOP_DUR.toFixed(1)} s, and the speed curve drops to zero four times: the player gets a list of separate moves rather than one movement.`][phase]);
      }
    }
    scenes.chain = { seek(t) { st.frozen = true; st.t = t; render(); }, dur: () => DUR };
    return dt => { if (st.play && !st.frozen) { st.t += dt * (st.slow ? .5 : 1); if (st.t > DUR) st.t = 0; } render(); };
  });

  window.__seek = (t, which = 'grid') => which === 'ghost' ? scenes.grid.seek(t, true) : scenes[which].seek(t);
  window.__dur = (which = 'grid') => (which === 'ghost' ? scenes.grid : scenes[which]).dur();
})();
