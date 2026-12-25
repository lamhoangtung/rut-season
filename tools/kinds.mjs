// Bull, cow and calf from one sculpt. A cow is not a bull without antlers and a calf is not a small cow: every joint gets its own
// size, the bones move with it, and the skin follows both. So the joints always fit the shape the legs are solved for.
// Hooves stand on the ground and lower legs keep their length, so an animal is made smaller with its scale.
// This is slow, so it runs once, in bake_kinds.mjs; the game only reads the result (js/elk-kinds.js).
//   makeKinds(META).calf = { meta: { joints, probes, keel }, warp(name, { P, NR, I, W, L, index }) -> { p, n } }
import { fuller, SHAPE } from './hindquarter.mjs';
export function makeKinds(META) {
  const J = META.joints,
    at = Object.fromEntries(J.map((j, i) => [j[0], i])),
    place = n => J[at[n]].slice(2);
  const lin = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a))),
    ss = (a, b, x) => {
      const t = lin(a, b, x);
      return t * t * (3 - 2 * t);
    },
    tab = (xs, ys, x) => {
      let i = 1;
      while (i < xs.length - 1 && x > xs[i]) i++;
      return ys[i - 1] + (ys[i] - ys[i - 1]) * lin(xs[i - 1], xs[i], x);
    };
  // 3 x 3 matrices, row by row
  const mul = (a, b) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c])),
    put = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
  // sizes [across, up, along] in a frame whose long axis is tipped up by `tip` degrees from straight ahead
  function size([x, y, z], tip = 0) {
    const a = (tip * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return [x, 0, 0, 0, y * c * c + z * s * s, (z - y) * c * s, 0, (z - y) * c * s, y * s * s + z * c * c];
  }

  // the head as it was sculpted: u runs down the face from the poll, v out of the forehead
  const PITCH = (-32 * Math.PI) / 180,
    CP = Math.cos(PITCH),
    SP = Math.sin(PITCH),
    HEAD = place('head'),
    POLL = [HEAD[1] + 0.01, HEAD[2] + 0.015],
    HINGE = place('jaw'),
    LID = place('lidL'),
    THROAT = place('throat'),
    faceU = (y, z) => (z - POLL[1]) * CP + (y - POLL[0]) * SP,
    faceV = (y, z) => (y - POLL[0]) * CP - (z - POLL[1]) * SP;

  // ---- what a cow and a calf look like next to the bull. Numbers: [across, up, along] and the tip of the frame
  const PLAN = {
    cow: {
      rear: SHAPE.cow,
      trunk: { hips: [0.97, 0.96, 0.99], spine1: [0.95, 0.97, 0.98], spine2: [0.93, 0.96, 0.97], chest: [0.86, 0.9, 0.97], belly: [0.95, 0.99, 0.98] },
      neck: [
        [0.78, 0.8, 0.96],
        [0.72, 0.7, 0.98],
        [0.7, 0.68, 0.99],
      ],
      mane: [0.72, 0.68, 0.95],
      head: [0.88, 0.9, 0.95],
      fore: { scap: [0.86, 0.94, 0.9], hum: [0.86, 0.95, 0.88] },
      hind: { fem: [0.96, 0.97, 0.96] },
      limb: [0.88, 1, 0.88],
      hoof: [0.9, 1, 0.9],
      ear: [1.14, 1.14, 1.14],
      tail: 0.95,
      muzzle: [0.96, 0.9], // length and width of the front of the face
      eye: 1.04,
      dome: 0,
      shag: 0.044, // how much of the bull's mane goes
    },
    calf: {
      rear: SHAPE.calf,
      trunk: { hips: [0.66, 0.68, 0.72], spine1: [0.62, 0.66, 0.68], spine2: [0.6, 0.65, 0.68], chest: [0.58, 0.68, 0.7], belly: [0.6, 0.66, 0.7] },
      neck: [
        [0.52, 0.56, 0.72],
        [0.48, 0.5, 0.74],
        [0.5, 0.5, 0.76],
      ],
      mane: [0.5, 0.48, 0.7],
      head: [0.84, 0.86, 0.82],
      fore: { scap: [0.62, 0.72, 0.66], hum: [0.62, 0.78, 0.64] },
      hind: { fem: [0.64, 0.82, 0.66] },
      limb: [0.76, 1, 0.74],
      hoof: [0.8, 1, 0.78],
      ear: [1.36, 1.36, 1.36],
      tail: 0.7,
      muzzle: [0.74, 0.74],
      eye: 1.24,
      dome: 0.012,
      shag: 0.052,
    },
  };

  // ---- the head is reshaped before the bones are resized: no pedicles, shorter face, bigger eyes, rounder forehead
  const roof = (u, a) => {
      const top = tab([-0.1, -0.06, 0, 0.06, 0.125, 0.19, 0.255], [0.06, 0.07, 0.084, 0.1, 0.1, 0.091, 0.081], u),
        wide = tab([-0.1, -0.06, 0, 0.06, 0.125, 0.19, 0.255], [0.056, 0.062, 0.082, 0.093, 0.096, 0.082, 0.067], u);
      return top * Math.max(0, 1 - (a / (wide * 1.12)) ** 2.15) ** (1 / 2.15) + 0.004;
    },
    // how far a point of the bull's skin sticks out where his antlers grow
    stub = ([x, y, z]) => {
      const u = faceU(y, z),
        v = faceV(y, z);
      return u > -0.1 && u < 0.15 && v > 0.03 ? Math.max(0, v - roof(u, Math.abs(x))) : 0;
    };
  function face(p, k, headed) {
    let [x, y, z] = p;
    const u0 = faceU(y, z);
    if (headed <= 0 || u0 < -0.12) return p;
    let v = faceV(y, z),
      u = u0;
    const skull = roof(u, Math.abs(x)),
      over = v - skull;
    // antlers grew from here; on her the skull is smooth
    if (over > 0 && u < 0.15 && v > 0.03) v = skull + over * (1 - 0.92 * headed * ss(0.15, 0.1, u) * ss(0.03, 0.05, v));
    v += k.dome * Math.exp(-(((u - 0.075) / 0.07) ** 2)) * ss(0.02, 0.09, v) * headed;
    y = POLL[0] + u * SP + v * CP;
    z = POLL[1] + u * CP - v * SP;
    // eyes: everything around them grows away from their middle
    const s = Math.sign(x) || 1,
      ex = x - s * LID[0],
      ey = y - LID[1],
      ez = z - LID[2],
      g = (k.eye - 1) * Math.exp(-(((ex * ex + ey * ey + ez * ez) / 0.046 ** 2) ** 1.5)) * headed;
    x += ex * g * 0.6;
    y += ey * g;
    z += ez * g;
    // the jaws shrink towards their hinge, so that they still close on each other
    const dy = y - HINGE[1],
      dz = z - HINGE[2],
      r = Math.hypot(dy, dz),
      R = r <= 0.16 ? r : 0.16 + ((r - 0.16) * (k.muzzle[0] + (1 - k.muzzle[0]) * ss(0.24, 0.16, r)) || 0),
      f = r > 1e-6 ? 1 + (R / r - 1) * headed : 1,
      w = 1 + (k.muzzle[1] - 1) * ss(0.14, 0.3, r) * headed;
    return [x * w, HINGE[1] + dy * f, HINGE[2] + dz * f];
  }

  // Neck and skull shrink by different amounts, right behind the jaw one follows the other within a finger's breadth, and a beard that is
  // taken away along its own normals folds in on itself. So there every point shares with its neighbours what happens to it: the change
  // of size (3 x 3 matrix, shift) and the way the mane goes. Both then change gently and the skin stays smooth.
  const N = 15;
  function soften(P, A, index) {
    const n = P.length / 3,
      id = new Int32Array(n).fill(-1),
      seen = new Map(),
      first = [],
      share = [];
    for (let i = 0; i < n; i++) {
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2],
        jaw = Math.hypot(y - THROAT[1] - 0.03, z - THROAT[2] + 0.02);
      if (jaw > 0.32) continue;
      const key = Math.round(x * 2e4) + 4e4 * (Math.round(y * 2e4) + 8e4 * Math.round(z * 2e4));
      if (!seen.has(key)) {
        seen.set(key, first.length);
        first.push(i);
        share.push(0.8 * ss(0.26, 0.12, jaw));
      }
      id[i] = seen.get(key);
    }
    const m = first.length,
      B = new Float32Array(m * N),
      S = new Float32Array(m * N),
      c = new Float32Array(m),
      tri = [];
    first.forEach((i, g) => B.set(A.subarray(i * N, i * N + N), g * N));
    for (let t = 0; t < index.length; t += 3) {
      const v = [id[index[t]], id[index[t + 1]], id[index[t + 2]]];
      if (Math.min(...v) < 0 || share[v[0]] + share[v[1]] + share[v[2]] === 0) continue;
      tri.push(...v);
      for (const g of v) c[g] += 2;
    }
    for (let it = 0; it < 40; it++) {
      S.fill(0);
      for (let t = 0; t < tri.length; t += 3) {
        const [a, b, d] = [tri[t] * N, tri[t + 1] * N, tri[t + 2] * N];
        for (let e = 0; e < N; e++) {
          const sum = B[a + e] + B[b + e] + B[d + e];
          S[a + e] += sum - B[a + e];
          S[b + e] += sum - B[b + e];
          S[d + e] += sum - B[d + e];
        }
      }
      for (let g = 0; g < m; g++) if (c[g]) for (let e = 0; e < N; e++) B[g * N + e] += share[g] * (S[g * N + e] / c[g] - B[g * N + e]);
    }
    for (let i = 0; i < n; i++) if (id[i] >= 0) A.set(B.subarray(id[i] * N, id[i] * N + N), i * N);
  }

  // The stubs of the antlers are wider at the top than at the foot, so pressed flat their skin lies in folds. There it is drawn smooth,
  // like a drumhead over what surrounds it.
  function drum(P, p1, n1, index, share) {
    const n = P.length / 3,
      id = new Int32Array(n).fill(-1),
      seen = new Map(),
      near = [];
    for (let i = 0; i < n; i++) {
      const key = [0, 1, 2].map(c => Math.round(P[i * 3 + c] * 2e4)).join();
      if (!seen.has(key)) seen.set(key, i);
      id[i] = seen.get(key);
    }
    const at = new Float32Array(n);
    for (let i = 0; i < n; i++) at[id[i]] = Math.max(at[id[i]], share[i]);
    for (let t = 0; t < index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const [a, b] = [id[index[t + e]], id[index[t + ((e + 1) % 3)]]];
        if (at[a]) (near[a] ||= new Set()).add(b);
        if (at[b]) (near[b] ||= new Set()).add(a);
      }
    const spots = Object.keys(near).map(Number);
    for (let it = 0; it < 150; it++)
      for (const a of spots)
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (const b of near[a]) sum += p1[b * 3 + c];
          p1[a * 3 + c] += at[a] * (sum / near[a].size - p1[a * 3 + c]);
        }
    const N1 = new Float32Array(n * 3);
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, d] = [0, 1, 2].map(e => id[index[t + e]]);
      if (!near[a] && !near[b] && !near[d]) continue;
      const u = [0, 1, 2].map(c => p1[b * 3 + c] - p1[a * 3 + c]),
        v = [0, 1, 2].map(c => p1[d * 3 + c] - p1[a * 3 + c]),
        f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const q of [a, b, d]) for (let c = 0; c < 3; c++) N1[q * 3 + c] += f[c];
    }
    for (let i = 0; i < n; i++) {
      const a = id[i];
      if (!near[a]) continue;
      const l = Math.hypot(N1[a * 3], N1[a * 3 + 1], N1[a * 3 + 2]) || 1,
        w = Math.min(1, at[a] * 1.5),
        q = [0, 1, 2].map(c => n1[i * 3 + c] * (1 - w) + (N1[a * 3 + c] / l) * w),
        m = Math.hypot(...q) || 1;
      for (let c = 0; c < 3; c++) {
        p1[i * 3 + c] = p1[a * 3 + c];
        n1[i * 3 + c] = q[c] / m;
      }
    }
  }

  function build(k) {
    const M = [],
      of = n => M[at[n]],
      set = (n, m) => (M[at[n]] = m),
      one = size([1, 1, 1]);
    set('root', one);
    for (const n in k.trunk) set(n, size(k.trunk[n]));
    k.neck.forEach((n, i) => set('neck' + (i + 1), size(n, 40)));
    set('mane', size(k.mane, 40));
    set('throat', of('neck2'));
    for (const n of ['head', 'jaw', 'tongue1', 'tongue2', 'tongue3', 'lipUL', 'lipUR', 'lipD', 'nosL', 'nosR', 'lidL', 'lidR', 'eyeL', 'eyeR'])
      set(n, size(k.head, -32));
    for (const n of ['tail1', 'tail2']) set(n, size([k.tail, k.tail, k.tail]));
    for (const S of ['L', 'R']) {
      set('ear' + S, size(k.head.map((h, i) => h * k.ear[i])));
      for (const n in k.fore) set(n + S, size(k.fore[n]));
      set('fem' + S, size(k.hind.fem));
      for (const n of ['rad', 'mcar', 'fpas', 'mtar', 'hpas']) set(n + S, size(k.limb));
      set('tib' + S, size([k.limb[0], k.limb[2], 1], 53)); // the shin leans: its long axis runs up and forwards
      for (const n of ['fhoof', 'hhoof']) set(n + S, size(k.hoof));
      set('tri' + S, of('hum' + S));
      set('glu' + S, of('hips'));
    }
    // helper joints share the size of the two bones they sit between
    for (const [i, j] of META.half || []) M[i] = M[J[i][1]].map((a, q) => (a + M[j][q]) / 2);

    const src = J.map((j, i) => face(j.slice(2), k, /^(head|jaw|tongue|lip|nos|lid|eye)/.test(j[0]) && i ? 1 : 0)),
      to = [];
    let lift = 0;
    const settle = () =>
      J.forEach((j, i) => {
        if (j[1] < 0) return (to[i] = src[i].slice());
        const o = src[i],
          q = src[j[1]],
          d = put(M[j[1]], o[0] - q[0], o[1] - q[1], o[2] - q[2]);
        to[i] = d.map((a, c) => to[j[1]][c] + a + (c === 1 && i === at.hips ? lift : 0));
      });
    // hind hooves on the ground: the hips go up or down. Fore hooves: shoulder blade and upper arm give the rest
    settle();
    lift = J[at.hhoofL][3] - to[at.hhoofL][1];
    settle();
    const need = J[at.fhoofL][3] - to[at.fhoofL][1],
      arm = to[at.radL][1] - to[at.scapL][1],
      give = 1 + need / arm;
    for (const S of ['L', 'R']) for (const n of ['scap', 'hum', 'tri']) M[at[n + S]] = mul(M[at[n + S]], size([1, give, 1]));
    settle();

    const skin = (o, idx, w, n, out) => {
      // o: point, idx / w: four joints and their shares, n: matrix summed up on the way
      let x = 0,
        y = 0,
        z = 0,
        sum = 0;
      n?.fill(0);
      for (let a = 0; a < 4; a++) {
        if (!w[a]) continue;
        const m = M[idx[a]],
          s = src[idx[a]],
          t = to[idx[a]],
          d = put(m, o[0] - s[0], o[1] - s[1], o[2] - s[2]);
        sum += w[a];
        x += w[a] * (t[0] + d[0]);
        y += w[a] * (t[1] + d[1]);
        z += w[a] * (t[2] + d[2]);
        if (n) for (let q = 0; q < 9; q++) n[q] += w[a] * m[q];
      }
      out[0] = x / sum;
      out[1] = y / sum;
      out[2] = z / sum;
      return out;
    };
    const headJ = new Set(J.flatMap((j, i) => (/^(head|jaw|tongue|lip|nos|lid|eye)/.test(j[0]) ? [i] : [])));

    const meta = {
      ...META,
      joints: J.map((j, i) => [j[0], j[1], ...to[i]]),
      probes: META.probes
        .filter(q => !(q[0] === at.head && q[2] > HEAD[1] + 0.14)) // no antlers to touch things with
        .map(q => [q[0], ...skin(face(q.slice(1, 4), k, headJ.has(q[0]) ? 1 : 0), [q[0], 0, 0, 0], [1, 0, 0, 0], null, []), ...q.slice(4)]),
      keel: (META.keel || []).map(q => [q[0], ...skin(q.slice(1, 4), [q[0], 0, 0, 0], [1, 0, 0, 0], null, [])]), // what it lies on
    };

    // P, NR: points and normals, I, W: their joints and shares, L: length of the hair
    function warp(name, { P, NR, I, W, L: long, index }) {
      const n = P.length / 3,
        p1 = new Float32Array(n * 3),
        n1 = new Float32Array(n * 3),
        A = new Float32Array(n * N),
        m = new Float64Array(9),
        out = [0, 0, 0],
        flat = new Float32Array(n),
        e = 0.0015;
      for (let i = 0; i < n; i++) {
        const id = I.subarray(i * 4, i * 4 + 4),
          w = W.subarray(i * 4, i * 4 + 4);
        let p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
          nr = [NR[i * 3], NR[i * 3 + 1], NR[i * 3 + 2]],
          headed = 0;
        for (let a = 0; a < 4; a++) if (headJ.has(id[a])) headed += w[a];
        if (headed > 0.001) {
          flat[i] = ss(0.004, 0.016, stub(p)) * headed;
          // turn the normal with the local change of shape
          const b = face(p, k, headed),
            d = [0, 1, 2].map(c => {
              const q = p.slice();
              q[c] += e;
              const r = face(q, k, headed);
              return [(r[0] - b[0]) / e, (r[1] - b[1]) / e, (r[2] - b[2]) / e];
            }),
            cr = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]],
            c0 = cr(d[1], d[2]),
            c1 = cr(d[2], d[0]),
            c2 = cr(d[0], d[1]);
          nr = [0, 1, 2].map(c => c0[c] * nr[0] + c1[c] * nr[1] + c2[c] * nr[2]);
          p = b;
        }
        const L = long[i];
        // less mane, and none of that near the jaw: a sudden step would notch the throat
        let close = headed;
        for (let a = 0; a < 4; a++) if (id[a] === at.neck3 || id[a] === at.throat) close += 0.7 * w[a];
        if (name === 'body') {
          const s = k.shag * lin(0.026, 0.072, L) * (1 - Math.min(1, close));
          for (let c = 0; c < 3; c++) A[i * N + 12 + c] = NR[i * 3 + c] * s;
        }
        skin(p, id, w, m, out);
        const d = put(m, ...p);
        A.set(m, i * N);
        for (let c = 0; c < 3; c++) A[i * N + 9 + c] = out[c] - d[c];
        p1.set(p, i * 3);
        n1.set(nr, i * 3);
      }
      if (name === 'body') soften(P, A, index);
      for (let i = 0; i < n; i++) {
        const m = A.subarray(i * N, i * N + N),
          d = put(m, ...[0, 1, 2].map(c => p1[i * 3 + c] - m[12 + c]));
        for (let c = 0; c < 3; c++) p1[i * 3 + c] = d[c] + m[9 + c];
        // normals go with the cofactors
        const c = [
          m[4] * m[8] - m[5] * m[7],
          m[5] * m[6] - m[3] * m[8],
          m[3] * m[7] - m[4] * m[6],
          m[2] * m[7] - m[1] * m[8],
          m[0] * m[8] - m[2] * m[6],
          m[1] * m[6] - m[0] * m[7],
          m[1] * m[5] - m[2] * m[4],
          m[2] * m[3] - m[0] * m[5],
          m[0] * m[4] - m[1] * m[3],
        ];
        const q = put(c, n1[i * 3], n1[i * 3 + 1], n1[i * 3 + 2]),
          l = Math.hypot(...q) || 1;
        for (let a = 0; a < 3; a++) n1[i * 3 + a] = q[a] / l;
      }
      if (name !== 'body') return { p: p1, n: n1 };
      drum(P, p1, n1, index, flat);
      // Smaller bones have pushed the thighs together or apart. What has got over the middle, as far as the shin carries it, comes
      // back to its own side, then both get their own inner line
      for (let i = 0; i < n; i++) {
        const side = Math.sign(P[i * 3]),
          x = side * p1[i * 3];
        let shin = 0;
        for (let a = 0; a < 4; a++) if (/^(tib|sti|fem)/.test(J[I[i * 4 + a]][0])) shin += W[i * 4 + a];
        if (x < 0.025 && shin > 0) p1[i * 3] = side * (x + (0.003 + (x + 0.007) * 0.6875 - x) * ss(0, 0.3, shin));
      }
      return fuller(p1, n1, index, meta.joints, k.rear);
    }
    return { meta: { joints: meta.joints, probes: meta.probes, keel: meta.keel }, warp };
  }

  return { cow: build(PLAN.cow), calf: build(PLAN.calf) };
}
