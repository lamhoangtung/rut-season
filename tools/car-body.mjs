// A car of the last thirty years from a page of measurements: hatchback, estate, off-roader or van. The surface comes from four curves
// (side, top, front, rear); shut lines, lamps, windows and pillars are lines on it, so every gap is shared by the panels beside it.
import { skin, prof, ss, clamp, lerp, sideP, topP, frontP, rearP, overP, wrapP, lift, into, rnd, arc, V } from './car-lib.mjs';
import { PART, LAMP, lampBox, shrink, seat, person, steering, mirror, wiper, plate, house } from './car-parts.mjs';
const { mad } = V,
  deg = 180 / Math.PI,
  // half an outline from the middle line outwards and back, made whole
  sym = P => [...P, ...P.map(p => [-p[0], ...p.slice(1)]).reverse()],
  f1 = (g, d) => (typeof g === 'function' ? g : () => g ?? d);

export function body(s) {
  const { W, FZ, RZ, WR, AR, zf, zr } = s,
    side = prof(s.side),
    top = prof(s.top),
    front = prof(s.front),
    rear = prof(s.rear),
    belt = prof(s.belt),
    flare = s.flare ?? 0.012,
    crown = s.crown ?? 0.05,
    hood = s.hoodCrown ?? 0.035,
    hw = (y, z) => {
      const a = Math.hypot(z - FZ, y - WR),
        b = Math.hypot(z - RZ, y - WR),
        d = Math.min(a, b) - AR;
      return (
        side(y) * (1 - (s.nose ?? 0.09) * ss(FZ - 0.5, zf, z) ** 1.8 - (s.tail ?? 0.06) * ss(-RZ - 0.5, -zr, -z) ** 1.7) +
        (y < belt(z) ? flare * (1 - ss(0.0, 0.16, d)) * (1 - ss(0.75, 1, y)) : 0) +
        (s.crease ? s.crease(y, z) : 0)
      );
    },
    R0 = s.edge ?? 0.075,
    S = skin({
      hw,
      top: (z, x) => top(z) - (z > s.cowl[0] ? hood : crown) * (x / W) ** 2 + (s.hood ? s.hood(z, x) : 0),
      zf: (y, x) => front(y) - (s.bow ?? 0.16) * (x / W) ** (s.bowP ?? 2.6) + (s.face ? s.face(y, x) : 0),
      zr: (y, x) => rear(y) + (s.bowR ?? 0.1) * (x / W) ** 2.8,
      rT: z => lerp(s.edgeHood ?? R0 * 0.8, R0, ss(s.cowl[0] + 0.1, s.cowl[0] - 0.4, z)),
      rF: s.rF ?? 0.05,
      rR: s.rR ?? 0.06,
    }),
    // round the shoulder of the car, whatever its height is there
    // (where the top slopes, as over the front screen, its rounding reaches further down)
    ys = z => top(z) - (z > s.cowl[0] ? hood : crown) * 0.8 - R0 * Math.hypot(1, (top(z + 0.03) - top(z - 0.03)) / 0.06),
    // at a sloping tail it has to stay inside the car as well
    sloping = !s.bed && rear(top(zr) - 0.1) - rear(top(zr) - 0.3) > 0.06,
    ye = z => {
      const far = y => rear(y) + (s.bowR ?? 0.1) * 0.4 > z - R0;
      let lo = belt(z) * 0.8,
        hi = ys(z);
      if (!sloping || !far(hi)) return hi;
      for (let i = 0; i < 24; i++) far((lo + hi) / 2) ? (hi = (lo + hi) / 2) : (lo = (lo + hi) / 2);
      return lo;
    },
    round = y => overP(z => hw(y(z), z) - R0, y, R0),
    kept = new Map(), // asked for the same places again and again
    yc = z => kept.get(z) ?? (kept.set(z, ye(z)), kept.get(z)),
    over = round(yc),
    along = round(ys),
    nose = wrapP(W - 0.24, zf - 0.34, 0.22, 1),
    tail = wrapP(W - (s.tailWrap ?? 0.2), zr + (s.tailWrap ?? 0.2) + 0.1, s.tailWrap ?? 0.2, -1),
    back = rearP(zr + 0.9),
    // the line where side and top meet: along the bonnet, the front screen and the roof
    lim = f1(s.seam, 1.05),
    E = z => over.inv(S.hit(along.ray(z, ys(z) + R0 * lim(z)))),
    eLine = (z0, z1, n = 14) => Array.from({ length: n + 1 }, (_, i) => E(lerp(z0, z1, i / n))),
    [zc] = s.cowl,
    zt = s.screenTop,
    y0 = s.sill,
    ang = y => Math.asin(clamp((y - WR) / AR, -1, 1)) * deg,
    aSill = ang(y0),
    circ = (cz, a0, a1, r = AR, n = 14) => arc(cz, WR, r, a0, a1, n),
    P3 = (pj, L, st) => lift(S, pj, L, st),
    to = (pj, L) => into(pj, L);
  const o = { S, hw, over, nose, tail, back, top, belt, E, yc };
  // ---- lines
  const lampF = s.lampF, // [a or {z}, y] points: inner top, … the tip on the wing, … inner bottom
    na = p => (typeof p[0] === 'object' ? nose.at(p[0].z) : p[0]),
    ta = p => (typeof p[0] === 'object' ? tail.at(p[0].z) : p[0]),
    LFt = lampF.top.map(p => [na(p), p[1]]),
    LFb = lampF.bottom.map(p => [na(p), p[1]]), // from the tip back to the inner side
    LRt = s.lampR.top.map(p => [ta(p), p[1]]),
    LRb = s.lampR.bottom.map(p => [ta(p), p[1]]),
    bed = s.bed, // a pickup: the cab ends at bed.cab, what comes behind is s.rearEnd
    xh = bed ? null : prof(s.hatch), // half width of the tail door by height
    [hb, ht] = bed ? [0, 0] : [s.hatch[0][0], s.hatch[s.hatch.length - 1][0]],
    hatchLine = (a, b, n = 10) => Array.from({ length: n + 1 }, (_, i) => (y => [xh(y), y])(lerp(a, b, i / n))),
    HL = bed ? null : P3(back, hatchLine(ht, LRt[0][1]), 0.1),
    zR = bed ? bed.roof : HL[0][2]; // where the roof ends
  o.zR = zR;
  o.make = M => {
    const lod = M.lod,
      crease = (s.lines || []).map(y => ({
        pts: [
          [zr + 0.1, y],
          [zf - 0.2, y],
        ],
        at: [-0.035, -0.01, 0.01, 0.035],
      })),
      paint = { mat: 'paint', lines: crease, back: true },
      dlo = rnd(s.dlo, 0.03), // all side glass together: from the foot of the front pillar round the top to the lower rear corner
      dTop = s.dlo; // same points, unrounded
    // --- front wing
    const armF = circ(FZ, 180 - aSill, s.bumpF ?? 38, AR, 16),
      tipF = P3(nose, [LFt[LFt.length - 1]], 1)[0],
      tipB = P3(nose, [LFb[0]], 1)[0],
      lampSide = to(over, P3(nose, [LFt[LFt.length - 1], ...LFb.slice(0, lampF.wing ?? 1)], 0.05)),
      door0 = s.doors[0];
    void tipB;
    M.panel(S, over, [...door0.front.slice().reverse(), ...armF, ...lampSide.slice().reverse(), ...eLine(tipF[2], zc, 12), ...(s.foot || [])], paint);
    // painted metal under the corner where wing, bonnet and lamp meet, so that it is no black hole
    {
      const rim = P3(nose, LFt.slice(-2), 0.015).filter(p => p[2] < tipF[2] + 0.09),
        low = to(over, rim),
        [a, b] = [tipF[2] - 0.012, rim[0][2]];
      M.panel(S, over, [...low, [a, low[low.length - 1][1]], ...eLine(a, b, 4).map(p => [p[0], p[1] + 0.012])], {
        mat: 'paint',
        off: -0.005,
        gap: 0,
        bev: 0.001,
        thick: 0.003,
        cell: 0.05,
      });
    }
    // --- doors
    s.doors.forEach((d, i) => {
      const next = s.doors[i + 1],
        out = [...d.front, ...(d.top || []), ...d.rear.slice().reverse()];
      M.panel(S, over, out, paint);
      void next;
      if (d.handle) {
        const [z, y] = d.handle,
          x = hw(y, z);
        M.fine(() =>
          M.panel(
            S,
            sideP,
            rnd(
              [
                [z - 0.075, y - 0.028],
                [z + 0.06, y - 0.028],
                [z + 0.06, y + 0.022],
                [z - 0.075, y + 0.022],
              ],
              0.022,
            ),
            { mat: 'dark', flat: true, off: 0.0012, cell: 0.05 },
          ),
        );
        M.loft(
          [
            [[x - 0.004, y - 0.002, z + 0.1], 0.012, 0.012, 2.6],
            [[x + 0.012, y, z + 0.082], 0.014, 0.017, 2.8],
            [[x + 0.024, y, z + 0.03], 0.01, 0.018, 3],
            [[x + 0.024, y, z - 0.05], 0.01, 0.018, 3],
            [[x + 0.013, y, z - 0.095], 0.014, 0.017, 2.8],
            [[x - 0.004, y - 0.002, z - 0.112], 0.012, 0.012, 2.6],
          ],
          { mat: s.handles ?? 'paint', axis: 'z', n: 10 },
        );
      }
    });
    // --- one piece from the front pillar over the doors to the tail
    const last = s.doors[s.doors.length - 1],
      armR = circ(RZ, 180 - (s.bumpR ?? 38), aSill, AR, 16),
      lampBack = bed ? [] : to(over, P3(tail, [...LRt, ...LRb.slice(0, s.lampR.side ?? LRb.length)], 0.05)),
      topEdge = dTop;
    M.panel(
      S,
      over,
      [
        ...(s.footTop || [[zc - 0.02, belt(zc)]]),
        E(zc - 0.03),
        ...eLine(zc - 0.03, zR, 26).slice(1),
        ...(bed
          ? Array.from({ length: 9 }, (_, i) => (y => [rear(y) + 0.068, y])(lerp(yc(zR) + 0.02, y0, i / 8)))
          : [...to(over, HL), ...lampBack.slice(1), ...armR]),
        [last.rear[0][0] - 0.0, y0],
        ...last.rear.slice(1),
        ...topEdge
          .slice()
          .reverse()
          .filter(p => p[1] > belt(p[0]) + 0.03 || p === dTop[0] || p === dTop[dTop.length - 1]),
      ],
      paint,
    );
    // --- side glass: black frames behind, panes nearly flush in front
    M.panel(S, sideP, dlo, { mat: 'black', holes: s.panes.map(p => rnd(shrink(p.at, 0.012), p.r ?? 0.03)), gap: 0.001, bev: 0.002, thick: 0.02, off: -0.005 });
    s.panes.forEach((p, i) =>
      M.as(PART.pane + i, () =>
        M.panel(S, sideP, rnd(p.at, p.r ?? 0.03), { mat: p.mat ?? 'window', off: -0.004, gap: 0.002, thick: 0.004, bev: 0.0015, cell: 0.24 }),
      ),
    );
    M.strip(
      S,
      sideP,
      [
        [dTop[0][0], belt(dTop[0][0]) + 0.004],
        ...Array.from({ length: 8 }, (_, i) => (z => [z, belt(z) + 0.004])(lerp(dTop[0][0], dTop[dTop.length - 1][0], (i + 1) / 8))),
      ],
      { w: 0.018, h: 0.005, mat: s.beltMat ?? 'black' },
    );
    // --- sills, cladding
    M.panel(
      S,
      sideP,
      [
        [FZ - AR * Math.cos(aSill / deg) - 0.004, y0 - 0.004],
        ...(bed
          ? [
              [bed.cab + 0.012, y0 - 0.004],
              [bed.cab + 0.03, s.low],
            ]
          : [
              [RZ + AR * Math.cos(aSill / deg) + 0.004, y0 - 0.004],
              [RZ + AR + 0.03, s.low],
            ]),
        [FZ - AR - 0.03, s.low],
      ],
      { mat: s.clad ? 'black' : 'paint', back: true },
    );
    if (s.clad) {
      for (const [cz, a, b] of [
        [FZ, 180 - ang(s.low + 0.03), s.cladF ?? ang(s.low + 0.05)],
        [RZ, 180 - (s.cladR ?? ang(s.low + 0.05)), ang(s.low + 0.03)],
      ])
        M.panel(S, sideP, [...circ(cz, a, b, AR + 0.001, 18), ...circ(cz, b, a, AR + s.clad, 18)], {
          mat: 'black',
          off: s.cladOff ?? 0.008,
          thick: s.cladOff ? s.cladOff + 0.02 : 0.03,
          bev: 0.006,
          gap: 0,
          cell: 0.08,
        });
      M.panel(
        S,
        sideP,
        [
          [FZ - AR - 0.02, s.low + 0.0],
          [RZ + AR + 0.02, s.low],
          [RZ + AR + 0.075, s.low + 0.1],
          [FZ - AR - 0.075, s.low + 0.1],
        ],
        { mat: 'black', off: 0.01, thick: 0.02, bev: 0.006, gap: 0 },
      );
    }
    house(M, 0.42, W - 0.06, WR, FZ, AR - 0.003);
    house(M, 0.42, W - 0.06, WR, RZ, AR - 0.003);
    s.rearEnd?.(M, o);
    if (s.filler)
      M.fine(() =>
        M.strip(
          S,
          sideP,
          rnd(
            [
              [s.filler[0] - 0.08, s.filler[1] - 0.08],
              [s.filler[0] + 0.08, s.filler[1] - 0.08],
              [s.filler[0] + 0.08, s.filler[1] + 0.08],
              [s.filler[0] - 0.08, s.filler[1] + 0.08],
            ],
            0.03,
          ),
          { w: 0.005, h: 0.0006, mat: 'dark', closed: true, step: 0.04 },
        ),
      );

    // --- headlamp
    const outF = [...LFt, ...LFb];
    lampBox(
      M,
      S,
      nose,
      rnd(outF, lampF.r ?? 0.018),
      { lens: lampF.lens ?? 'clear', glow: lampF.glow, part: PART.lens, depth: 0.075, back: lampF.back ?? 'black', wall: lampF.wall ?? 'dark', bulge: 0.001 },
      () => {
        const at = (u, y, w = -0.05) => {
          const p = S.hit(nose.ray(u, y));
          return mad(p, S.N(p), w);
        };
        for (const [u, y, r, kind] of lampF.eyes) {
          const c = at(u, y, -0.035),
            d = [0.12, 0, 1];
          M.lathe(
            [
              [r * 1.12, -0.02],
              [r * 1.12, 0.004],
              [r * 1.02, 0.01],
              [r, 0.0],
              [r, -0.02],
            ],
            c,
            { axis: d, mat: 'chrome', n: 24 },
          );
          M.lit(kind === 'turn' ? LAMP.left : LAMP.low, () =>
            M.lathe(
              kind === 'eye'
                ? [
                    [r, -0.004],
                    [r * 0.7, 0.012],
                    [r * 0.35, 0.02],
                    [0.0001, 0.022],
                  ]
                : [
                    [r, -0.004],
                    [r * 0.8, -0.022],
                    [r * 0.4, -0.036],
                    [0.0001, -0.04],
                  ],
              c,
              { axis: d, mat: kind === 'eye' ? 'lens' : kind === 'turn' ? 'amber' : 'bowl', n: 22 },
            ),
          );
        }
        if (lampF.strip)
          M.lit(LAMP.low, () =>
            M.strip(
              S,
              nose,
              lampF.strip.map(p => [na(p), p[1]]),
              { w: 0.014, h: 0.006, off: -0.03, mat: 'white' },
            ),
          );
        if (lampF.turn)
          M.lit(LAMP.left, () =>
            M.strip(
              S,
              nose,
              lampF.turn.map(p => [na(p), p[1]]),
              { w: 0.03, h: 0.006, off: -0.04, mat: 'amber' },
            ),
          );
      },
    );
    // --- tail lamp: red glass over two chambers, a clear band for reversing, amber for turning
    const outR = [...LRt, ...LRb];
    if (!bed)
      lampBox(
        M,
        S,
        tail,
        rnd(outR, s.lampR.r ?? 0.018),
        { lens: 'redglass', part: PART.lens + 2, depth: 0.05, back: 'bowl', wall: 'dark', bulge: 0.003 },
        () => {
          const [u0, u1, v0, v1] = [
            Math.min(...outR.map(p => p[0])),
            Math.max(...outR.map(p => p[0])),
            Math.min(...outR.map(p => p[1])),
            Math.max(...outR.map(p => p[1])),
          ];
          for (const [k, lamp, mat] of s.lampR.rows ?? [
            [0.8, LAMP.tail, 'red'],
            [0.5, LAMP.brake, 'red'],
            [0.2, LAMP.left, 'amber'],
          ])
            M.lit(lamp, () => {
              const y = lerp(v0, v1, k),
                row = Array.from({ length: 7 }, (_, i) => [lerp(u0, u1, 0.12 + (0.76 * i) / 6), y]).filter(p => within(outR, p[0], p[1], 0.012));
              if (row.length > 1) M.strip(S, tail, row, { w: ((v1 - v0) / 3) * 0.55, h: 0.012, off: -0.035, mat });
            });
        },
      );
    M.whole(() => {
      // --- front end: one moulding from arch to arch, with its mouths
      const bumpLine = to(nose, P3(over, [lampSide[lampSide.length - 1], armF[armF.length - 1]], 0.06)),
        archF = to(nose, P3(sideP, circ(FZ, s.bumpF ?? 38, ang(s.chin ?? y0), AR, 8), 0.2)),
        lead = s.lead.map(p => [p[0], p[1]]), // front edge of the bonnet from the middle outwards, up to the lamp
        half = [
          [0, s.chin ?? y0],
          ...archF
            .slice()
            .reverse()
            .map((p, i) => (i ? p : [p[0], s.chin ?? y0])),
          ...bumpLine.slice().reverse().slice(1),
          ...LFb.slice(lampF.wing ?? 1),
          ...[LFt[0]],
          ...lead.slice().reverse(),
        ];
      M.panel(S, nose, sym(half), {
        mat: 'paint',
        back: false,
        thick: 0.05,
        holes: (s.mouths || []).flatMap(m =>
          m.pair
            ? [
                rnd(m.at, m.r ?? 0.02),
                rnd(
                  m.at.map(p => [-p[0], p[1]]),
                  m.r ?? 0.02,
                ),
              ]
            : [rnd(sym(m.at), m.r ?? 0.03)],
        ),
      });
      for (const m of s.mouths || [])
        for (const sg of m.pair ? [1, -1] : [1]) {
          const O = rnd(m.pair ? m.at.map(p => [sg * p[0], p[1]]) : sym(m.at), m.r ?? 0.03);
          M.panel(S, nose, shrink(O, -0.004), { mat: m.back ?? 'dark', flat: true, off: -(m.deep ?? 0.045), cell: 0.14 });
          if (m.rim) M.strip(S, nose, O, { w: m.rim, h: 0.008, mat: m.rimMat ?? 'chrome', closed: true });
          m.bars?.(M, S, nose, sg);
        }
      if (s.lip)
        M.panel(
          S,
          nose,
          sym([
            [0, s.chin],
            [s.lip[0], s.chin],
            [s.lip[0], s.lip[1]],
            [0, s.lip[1]],
          ]),
          { mat: 'black', off: 0.006, thick: 0.03, bev: 0.006, gap: 0 },
        );
      // --- bonnet
      const edgeTop = to(topP, P3(over, eLine(tipF[2], zc, 12), 0.2)),
        lampTop = to(topP, P3(nose, [...lead.slice(0, 1), ...lead.slice(1), ...LFt], 0.05)),
        cow = s.cowlBow ?? 0.05,
        rearEdge = Array.from({ length: 6 }, (_, i) =>
          (x => [x, zc + 0.004 + cow * (1 - (x / edgeTop[edgeTop.length - 1][0]) ** 2)])((edgeTop[edgeTop.length - 1][0] * i) / 6),
        );
      M.panel(S, topP, sym([...rearEdge, ...edgeTop.slice().reverse(), ...lampTop.slice().reverse().slice(1)]), {
        mat: 'paint',
        back: true,
        lines: (s.ribs || []).flatMap(x =>
          [1, -1].map(q => ({
            pts: [
              [q * x[0], zc + 0.1],
              [q * x[1], zf - 0.35],
            ],
            du: 1,
            dv: 0,
          })),
        ),
      });
      // --- front screen: black border with the glass in it
      const eS = to(topP, P3(over, eLine(zc - 0.03, zt, 10), 0.2)),
        bowT = s.screenBow ?? 0.05,
        x1 = eS[eS.length - 1][0],
        x0 = eS[0][0],
        low = Array.from({ length: 6 }, (_, i) => (x => [x, zc - 0.03 + cow * (1 - (x / x0) ** 2)])((x0 * i) / 6)),
        high = Array.from({ length: 6 }, (_, i) => (x => [x, zt + bowT * (1 - (x / x1) ** 2)])((x1 * i) / 6)),
        ring = sym([...low, ...eS, ...high.slice().reverse()]),
        hole = rnd(shrink(thinner(ring), 0.05), 0.05);
      M.panel(S, topP, ring, { mat: 'black', holes: [hole], off: -0.002, thick: 0.02, bev: 0.0015 });
      M.as(PART.pane + 6, () => M.panel(S, topP, shrink(hole, -0.006), { mat: 'window', off: -0.0035, gap: 0, bev: 0.001, thick: 0.004, cell: 0.15 }));
      for (const w of s.wipers ?? [
        [0.6, -0.02],
        [-0.02, -0.62],
      ])
        wiper(M, S, topP, [w[0], zc - 0.075 + cow * (1 - (w[0] / x0) ** 2)], [w[1], zc - 0.09 + cow * (1 - (w[1] / x0) ** 2)], {
          root: [w[0] - 0.02, zc - 0.035 + cow * (1 - (w[0] / x0) ** 2)],
        });
      // --- roof, with a dark strip in the seam at each side
      const eR = to(topP, P3(over, eLine(zt, zR, 20), 0.2)),
        rearTop = bed
          ? Array.from({ length: 6 }, (_, i) => [(eR[eR.length - 1][0] * i) / 6, zR])
          : to(
              topP,
              P3(
                back,
                Array.from({ length: 6 }, (_, i) => [(xh(ht) * i) / 6, ht]),
                1,
              ),
            );
      M.panel(S, topP, sym([...high, ...eR, ...rearTop.slice().reverse()]), {
        mat: s.roofMat ?? 'paint',
        back: true,
        cell: 0.16,
        lines: (s.roofLines || []).map(x => ({
          pts: [
            [x, zt - 0.2],
            [x, zR + 0.15],
          ],
          du: 1,
          dv: 0,
        })),
      });
      for (const q of [1, -1])
        M.strip(
          S,
          topP,
          eR.map(p => [q * p[0], p[1]]),
          { w: 0.013, h: 0.001, mat: 'black' },
        );
      if (bed) return finish();
      // --- tail door
      const door = sym([[0, hb], ...hatchLine(hb, ht, 16), [0, ht]]),
        win = rnd(sym(s.rearWin), 0.06, 5);
      M.panel(S, back, door, { mat: 'paint', back: true, holes: [win], cell: 0.14 });
      M.panel(S, back, win, { mat: 'black', holes: [rnd(shrink(win, 0.035), 0.0)], off: -0.004, gap: 0.001, bev: 0.0015, thick: 0.012 });
      M.as(PART.pane + 7, () =>
        M.panel(S, back, shrink(win, 0.03), { mat: s.rearMat ?? 'privacy', off: -0.006, gap: 0, bev: 0.001, thick: 0.004, cell: 0.25 }),
      );
      if (s.rearWiper) wiper(M, S, back, [0, s.rearWiper], [0.42, s.rearWiper + 0.07], { root: [0, s.rearWiper - 0.04] });
      if (s.spoiler)
        M.panel(
          S,
          back,
          sym([
            [0, ht - 0.075],
            [xh(ht) - 0.02, ht - 0.075],
            [xh(ht) - 0.01, ht - 0.01],
            [0, ht - 0.01],
          ]),
          { mat: 'paint', off: 0.035, thick: 0.05, bev: 0.008, gap: 0 },
        );
      M.lit(LAMP.brake, () =>
        M.box([0, ht - 0.05, S.hit(back.ray(0, ht - 0.05))[2] - (s.spoiler ? 0.036 : -0.002)], [0.3, 0.018, 0.01], 0.003, { mat: 'red' }),
      );
      s.tailMore?.(M, S, back);
      // --- rear bumper
      const lampLow = to(tail, P3(tail, LRb, 0.05)),
        archR = to(tail, P3(sideP, circ(RZ, 180 - (s.bumpR ?? 38), 180 - ang(s.heel ?? y0), AR, 8), 0.2)),
        doorLow = to(
          tail,
          P3(
            back,
            [
              [xh(hb), hb],
              [0, hb],
            ],
            0.12,
          ),
        ),
        up = to(tail, P3(back, hatchLine(LRb[LRb.length - 1][1], hb, 5), 0.1)),
        halfR = [
          [0, s.heel ?? y0],
          ...archR
            .slice()
            .reverse()
            .map((p, i) => (i ? p : [p[0], s.heel ?? y0])),
          ...lampLow,
          ...up.slice(1),
          ...doorLow.slice(1, -1),
          [0, hb],
        ];
      M.panel(S, tail, sym(halfR), {
        mat: 'paint',
        back: true,
        thick: 0.03,
        holes: (s.pockets || []).flatMap(m =>
          m.pair
            ? [
                rnd(m.at, 0.012),
                rnd(
                  m.at.map(p => [-p[0], p[1]]),
                  0.012,
                ),
              ]
            : [rnd(sym(m.at), 0.02)],
        ),
      });
      for (const m of s.pockets || [])
        for (const q of m.pair ? [1, -1] : [1]) {
          const O = rnd(m.pair ? m.at.map(p => [q * p[0], p[1]]) : sym(m.at), 0.014);
          M.lit(m.lamp ?? 0, () => M.panel(S, tail, shrink(O, -0.003), { mat: m.mat ?? 'dark', flat: true, off: -(m.deep ?? 0.02), cell: 0.14 }));
        }
      if (s.heelMat)
        M.panel(
          S,
          tail,
          sym([
            [0, s.heel],
            [tail.at(RZ - AR - 0.05), s.heel],
            [tail.at(RZ - AR - 0.05), s.heelTop],
            [0, s.heelTop],
          ]),
          { mat: s.heelMat, off: 0.006, thick: 0.03, bev: 0.006, gap: 0 },
        );
      finish();
      function finish() {
        // plates stand on their own brackets
        if (s.plateF) plate(M, [0, s.plateF, S.hit(nose.ray(0, s.plateF))[2] + 0.012], [0, 0, 0], s.plateSize ?? [0.42, 0.105]);
        if (s.plateR) {
          const p = S.hit(back.ray(0, s.plateR)),
            n = S.N(p);
          plate(M, [0, s.plateR, p[2] - 0.008], [Math.atan2(n[1], -n[2]), 0, 0], s.plateSize ?? [0.42, 0.105]);
        }
        // --- underneath, and the dark behind the grille
        const wI = W * 0.62;
        M.box([0, y0 + 0.02, (FZ + RZ) / 2], [W * 1.7, 0.1, FZ - RZ - 2 * AR - 0.02], 0.03, { mat: 'dark' });
        M.box([0, y0 + 0.06, (zf + zr) / 2], [wI * 1.35, 0.14, zf - zr - 0.5], 0.04, { mat: 'dark' });
        M.box([0, s.engine ?? 0.6, FZ + 0.05], [wI * 1.35, 0.42, 0.95], 0.05, { mat: 'dark' });
        M.tube(
          [
            [-0.4, WR, RZ],
            [0.4, WR, RZ],
          ],
          0.04,
          { mat: 'dark' },
        );
        M.tube(
          [
            [-0.4, WR, FZ],
            [0.4, WR, FZ],
          ],
          0.04,
          { mat: 'dark' },
        );
        if (s.pipe)
          M.tube(
            [
              [s.pipe[0], s.pipe[1], zr + 0.5],
              [s.pipe[0], s.pipe[1], zr + 0.06],
            ],
            0.03,
            { mat: 'steel', n: 12, flat: 0.8 },
          );
        // --- inside
        inside(M, s, belt);
        s.more?.(M, o);
      }
    });
    const [mx, my, mz] = s.mirror;
    mirror(M, [mx, my, mz], s.mirrorSize ?? [0.22, 0.14, 0.13], [hw(my - 0.09, mz + 0.0) - 0.01, my - 0.08, mz], { mat: s.mirrorMat ?? 'paint', arm: 0.024 });
    s.sides?.(M, o);
    void lod;
  };
  return o;
}
const thinner = P => P.filter((p, i) => Math.hypot(p[0] - P[(i + P.length - 1) % P.length][0], p[1] - P[(i + P.length - 1) % P.length][1]) > 0.004);
const within = (P, u, v, d) => {
  let c = false,
    m = 9;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [a, b] = P[i],
      [p, q] = P[j];
    if (b > v !== q > v && u < ((p - a) * (v - b)) / (q - b) + a) c = !c;
    const x = a - p,
      y = b - q,
      t = clamp(((u - p) * x + (v - q) * y) / (x * x + y * y || 1e-9), 0, 1);
    m = Math.min(m, Math.hypot(u - p - x * t, v - q - y * t));
  }
  return c && m > d;
};
function inside(M, s, belt) {
  const { rows, floor = 0.34, W } = s,
    [zc, yc] = s.cowl,
    y = s.seatY ?? 0.52,
    wide = W - 0.17;
  M.box([0, floor, (zc + rows[rows.length - 1]) / 2 - 0.3], [wide * 2, 0.05, zc - rows[rows.length - 1] + 0.9], 0.01, { mat: 'dark' });
  // door linings up to the windows, so nobody looks through to the ground
  for (const q of [1, -1])
    M.box([q * (wide + 0.01), (floor + belt(0)) / 2, (zc + s.zr) / 2 + 0.05], [0.03, belt(0) - floor - 0.02, zc - s.zr - 0.55], 0.012, { mat: 'dark' });
  const zd = s.dash ?? zc - 0.28;
  M.loft(
    [
      [[-wide + 0.02, yc - 0.12, zd], 0.16, 0.1, 4],
      [[-wide + 0.1, yc - 0.07, zd - 0.02], 0.2, 0.14, 3.6],
      [[0, yc - 0.06, zd - 0.02], 0.2, 0.15, 3.6],
      [[wide - 0.1, yc - 0.07, zd - 0.02], 0.2, 0.14, 3.6],
      [[wide - 0.02, yc - 0.12, zd], 0.16, 0.1, 4],
    ],
    { mat: 'black', axis: 'x', n: 14 },
  );
  rows.forEach((z, i) => {
    if (i === 0) for (const x of [s.seatX ?? 0.37, -(s.seatX ?? 0.37)]) seat(M, x, y, z);
    else {
      for (const x of [0.33, -0.33]) seat(M, x, y + 0.02, z, { w: 0.33, back: 0.52 });
    }
  });
  const X = s.seatX ?? 0.37,
    z = rows[0],
    hy = y + 0.13;
  steering(M, X, s.wheelY ?? y + 0.38, z + 0.5, 0.18, s.wheelTilt ?? 0.4);
  if (s.people !== false) {
    person(M, X, hy, z - 0.06, { hands: [0.13, (s.wheelY ?? y + 0.38) + 0.05, z + 0.46], lean: 0.24, hat: s.people?.[0] ?? 0, k: s.tall ?? 0.94 });
    person(M, -X, hy, z - 0.06, { lean: 0.3, hat: s.people?.[1] ?? 2, shirt: 'coat', partBody: PART.passenger, partHead: PART.head2, k: s.tall ?? 0.94 });
  }
  M.box([0, s.top.find(p => p[0] >= s.screenTop - 0.05)[1] - 0.13, s.screenTop - 0.02], [0.2, 0.05, 0.02], 0.01, { mat: 'black' });
}
export { rnd, sym, lerp, ss, prof, frontP };
