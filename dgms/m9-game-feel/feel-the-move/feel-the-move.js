/* Feel the Move (DGMS Module 9, game feel: movement).
   Slide 1: twenty-two movement techniques, one per tile, plus a chaining tile. Every tile is a small 3D scene drawn
   with a hand-rolled projector (flat side-on for the platforming tiles, perspective for the rest), with a camera that
   follows the cube so every loop is seamless. "Ghost" overlays the same move without the technique.
   Slide 2: the chain again, carrying momentum against stopping after every move, with both speed curves.
   The engine (projector, tracks, platformer, feel pass, grid) is ../shared/cube-kit.js.
   The cube has no face; on tiles where facing matters, the white triangle on its top always points along its heading. */
(function () {
  const { $, canvasDemo, say, C, clamp, lerp, W, H, TAU, PI, NAVY, RED, LINE, FACE, SLAB, sm, mod, inr, sgn, backOut, rnd, add, sub, mul, dot, cross, norm, rot, I3, mkCam, side, orbit, view, scr, NEAR, clipPoly, poly, seg, path, FACES, box, RATE, CH, newTrack, pose, puff, SPR, smoke, finish, camAt, param, G, J, simulate, appr, GROUND, slab, block, floorLine, ticks, gridLines, drawItems, hero, T, add2, lazy, simT, followSide, dd, d1, LW, LH, drawTile, scenes, gridScene } = window.CUBE;
  const P = 4.8;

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
  add2({ id: 'match', zoom: 1.05, name: 'Motion matching', T: 4.8, arrow: true, shadowY: 0,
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

  add2({ id: 'facing', zoom: 1.05, name: 'Independent facing', T: 4.8, arrow: true, shadowY: 0,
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
  add2({ id: 'analog', zoom: 1.05, name: 'Analog speed', T: 4.8, shadowY: 0,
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

  add2({ id: 'quick', zoom: 1.05, name: 'Quick turns', T: 2.4, arrow: true, shadowY: 0,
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
    id: 'chainmoves', name: 'Chaining moves', wide: 2, draw: (g, u, ghost, w) => drawChainTile(g, u, ghost, w),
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
  gridScene([...T, TILE_CHAIN], P);
  window.__ftm = { T, chainTrack, drawTile, drawChainTile };
})();
