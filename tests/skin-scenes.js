// What skin.mjs photographs. In a scene: go(seconds, each) runs the game, snap(point, distance, yaw from the animal, up, fov, {t, grass, of})
// takes a picture, SUN side = the animal's left side is lit when it stands at yaw LIT.
(() => {
  const G = __game,
    me = G.me.rig,
    pl = G.pl,
    W = G.wounds,
    V = (x, y, z) => G.me.group.position.clone().set(x, y, z),
    LIT = 2.4 + Math.PI,
    tiles = [];
  const go = (t, f) => {
    for (let i = 0; i < Math.round(t * 60); i++) {
      f?.(i / 60);
      G.tick(1 / 60);
    }
  };
  const snap = async (look, dist, yawOff, up = 0, fov = 30, o = {}) => {
    const e = o.of || me,
      a = o.world ? yawOff : e.yaw + yawOff,
      c = G.cam;
    c.position.set(look.x + Math.sin(a) * dist, look.y + up, look.z + Math.cos(a) * dist);
    c.lookAt(look.x, look.y, look.z);
    c.fov = fov;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // hair, eyes and dust need the sun as this camera sees it, and whoever fills the picture gets finer within a few frames.
    // the game hides who its own camera does not see
    const h = o.of && G.all.find(h => h.e.rig === o.of),
      l = o.level ?? (c.position.distanceTo(G.me.bonePos('chest')) < 3.4 ? 0 : 1);
    for (let i = 0; i < 12; i++) {
      MOD.setSun(LIGHT.SUN.clone().transformDirection(c.matrixWorldInverse), c);
      G.me.setDetail(l, l > 1 ? 0 : G.Q.layers, l);
      if (!h) continue;
      h.e.group.visible = true;
      h.e.setDetail(dist < 13 ? 1 : 2, G.Q.cow, dist < 8 ? 0 : 1);
    }
    if (o.grass) G.world.cull(c);
    const hid = [];
    if (!o.grass)
      G.scene.children.forEach(m => {
        if (((m.renderOrder >= 1 && m.renderOrder < 4) || (m.name === 'spots' && !o.spots)) && m.visible) {
          hid.push(m);
          m.visible = false;
        }
      });
    G.render();
    hid.forEach(m => (m.visible = true));
    tiles.push([await createImageBitmap(document.querySelector('#view canvas')), o.t || '']);
  };
  const body = (dy = 0) => V(me.pos.x, me.pos.y + 1.15 + dy, me.pos.z),
    joint = (n, dy = 0, r = me, s = 1) => {
      const p = r.P[r.ix[n]];
      return V(p.x * s, p.y * s + dy, p.z * s);
    },
    wound = (i, dy = 0, h = pl) => {
      const w = h.wounds[i];
      return h.e.hide.world(w.id, w.a, h.e.rig, h.s, V(0, 0, 0)).add(V(0, dy, 0));
    },
    fresh = (yaw = LIT, x = 0, z = 0) => {
      W.clear(pl);
      pl.hp = 100;
      Object.assign(G.me.coat, { line: 0, wet: 0, rain: 0, all: 0, mud: 0, sweat: 0, dust: 0, snow: 0, snowTo: 0, melt: 0, drip: 0 });
      me.stopAct?.();
      if (me.acts) me.acts.ga = 0;
      me.place(x, z, yaw);
      go(0.4);
      me.s.look = 0;
    },
    // the best of several frames without these things and with them. Reading the picture back waits until it is drawn
    price = (list, n = 3) => {
      const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }),
        best = [1e9, 1e9];
      for (let i = 0; i < n * 2; i++) {
        list.forEach(o => (o.visible = !!(i & 1)));
        const t = performance.now();
        G.render();
        x.drawImage(document.querySelector('#view canvas'), 0, 0, 1, 1);
        x.getImageData(0, 0, 1, 1);
        best[i & 1] = Math.min(best[i & 1], performance.now() - t);
      }
      return best.map(v => v.toFixed(0));
    },
    hurtAll = k => {
      const D = { shoulder: V(-1, 0, -0.1), rump: V(0, -1, -0.4) };
      for (const [n, q] of [['flank', 1], ['shoulder', 0.6], ['neck', 1], ['rump', 1.1], ['lf', 0.8], ['head', 0.75], ['lh', 0.9]]) W.at(pl, n, k * q, D[n]); // prettier-ignore
    };
  const S = {
    async plain() {
      fresh();
      me.graze = 0;
      await snap(body(), 5.5, 1.57, 0.2, 32, { t: 'lit side' });
      await snap(body(), 2.4, 1.3, 0.2, 40, { t: 'flank' });
      await snap(joint('head', -0.05), 1.5, 1.1, 0.05, 30, { t: 'head' });
      await snap(body(-0.25), 2.6, 1.9, -0.25, 34, { t: 'belly line' });
      await snap(joint('neck1'), 1.8, 0.5, 0.2, 36, { t: 'mane' });
      await snap(body(), 5.5, -1.57, 0.2, 32, { t: 'against the sun', grass: 1 });
    },
    async wounds() {
      fresh();
      hurtAll(0.8);
      go(4);
      await snap(wound(0, -0.08), 1.1, 1.57, 0.1, 30, { t: 'flank 1.1 m, 4 s' });
      await snap(wound(1, -0.08), 1.1, 1.4, 0.1, 30, { t: 'shoulder, puncture' });
      await snap(wound(2, -0.08), 1.1, 1.3, 0.1, 30, { t: 'neck' });
      await snap(body(), 6, 1.57, 0.3, 28, { t: '6 m, 4 s' });
      go(22);
      await snap(body(), 6, 1.57, 0.3, 28, { t: '6 m, 26 s' });
      await snap(body(), 2.2, 1.57, 0.1, 42, { t: '26 s' });
    },
    // every region from close and from further off: fresh, after half a minute, dried, healed
    async regions(k = 0.85) {
      const spots = [
        ['flank', 1.57],
        ['shoulder', 1.4],
        ['neck', 1.25],
        ['rump', 1.9],
        ['lf', 1.3],
        ['lh', 1.8],
        ['head', 1.15],
      ];
      for (const [t, name] of [
        [2.5, 'fresh'],
        [28, '30 s'],
        [230, 'dried'],
      ]) {
        // prettier-ignore
        for (const [n, yaw] of spots.slice(0, t > 100 ? 7 : 7)) {
          fresh();
          W.at(pl, n, k, n === 'shoulder' ? V(-1, 0, -0.1) : n === 'rump' ? V(0, -1, -0.5) : null);
          for (let i = 0; i < t * 20; i++) {
            W.update(0.05);
            G.me.finish(0.05, null);
          }
          go(0.05);
          await snap(wound(0, -0.12), 2, yaw, 0.12, 24, { t: n + ' 2 m, ' + name });
        }
        fresh();
        hurtAll(k);
        for (let i = 0; i < t * 20; i++) W.update(0.05);
        go(0.05);
        await snap(body(), 6, 1.57, 0.3, 28, { t: 'all, 6 m, ' + name });
      }
    },
    async healing() {
      for (const h of [0, 0.3, 0.55, 1]) {
        fresh();
        W.at(pl, 'flank', 0.9);
        for (let i = 0; i < 3000; i++) W.update(0.05);
        W.heal(pl, h);
        go(0.05);
        await snap(wound(0, -0.02), 0.9, 1.57, 0.05, 24, { t: 'healed ' + h });
      }
      const b = G.bulls[0];
      b.e.rig.place(0, 6, LIT);
      go(0.1);
      await snap(wound(0, 0, b), 1.6, 1.4, 0.05, 28, { of: b.e.rig, t: 'old scar, rival' });
    },
    // head down and head up: the mane has to hang, not cut through the shoulder
    async graze() {
      fresh();
      hurtAll(0.8);
      go(9);
      const down = () => (me.graze = 1);
      go(4, down);
      await snap(body(-0.1), 4.6, 1.45, 0.2, 34, { t: 'grazing' });
      await snap(joint('neck1', -0.1), 2.2, 1.1, 0.1, 36, { t: 'grazing, neck and shoulder' });
      await snap(joint('neck1', -0.1), 2.4, 0.4, 0, 36, { t: 'grazing, from the front' });
      const c = G.cows[0];
      c.e.rig.place(5 / c.s, 5 / c.s, LIT);
      go(0.1);
      await snap(joint('spine2', -0.1, c.e.rig, c.s), 4, 1.4, 0.3, 32, { of: c.e.rig, t: 'cow' });
    },
    // the first moments: it must open, not pop
    async opening() {
      fresh();
      const p = G.me.hide.world(0, V(0, 0, 0), me, 1, V(0, 0, 0));
      W.at(pl, 'flank', 0.9);
      p.copy(wound(0));
      W.clear(pl);
      const dir = V(-Math.cos(me.yaw) * 0.5, -0.25, Math.sin(me.yaw) * 0.5 - Math.cos(me.yaw) * 0.8).normalize();
      let first = true;
      for (const t of [0.0167, 0.0333, 0.0667, 0.12, 0.25, 0.45]) {
        if (first) {
          W.add(pl, p, dir, 0.9);
          G.fx.blood(p, dir.clone().negate(), 0.9);
          first = false;
        }
        const n = Math.round((t - (S.last || 0)) * 60);
        S.last = t;
        for (let i = 0; i < n; i++) G.tick(1 / 60);
        await snap(p, 1.6, 1.3, 0.1, 30, { t: t.toFixed(3) + ' s' });
      }
    },
    async lod() {
      fresh();
      hurtAll(0.85);
      go(14);
      for (const [l, d] of [[0, 3.2], [1, 6], [2, 12]]) await snap(body(), d, 1.57, 0.3, d > 10 ? 14 : d > 4 ? 28 : 46, { level: l, t: `level ${l}, ${d} m` }); // prettier-ignore
      const c = G.cows[0];
      c.e.rig.place(5 / c.s, 5 / c.s, LIT);
      W.everywhere(c, 0.8);
      go(8);
      const p = joint('spine2', -0.1, c.e.rig, c.s);
      await snap(p, 5, 1.57, 0.3, 28, { of: c.e.rig, t: 'cow, 8 s' });
      await snap(p, 14, 1.57, 0.6, 12, { of: c.e.rig, t: 'cow at 14 m' });
    },
    async coats() {
      const P = async t => {
        go(0.05);
        await snap(body(), 5.2, 1.45, 0.25, 32, { t });
        await snap(body(-0.1), 2.3, 1.2, 0.1, 40, { t: t + ', close' });
      };
      for (const [t, o] of [
        ['waded 0.9 m', { wet: [0.9, 1] }],
        ['rain', { rain: 1 }],
        ['wallowed', { mud: 1 }],
        ['mud dried', { mud: 1 }],
        ['sweat', { sweat: 1 }],
        ['dust', { dust: 1 }],
        ['snow', { snow: 1 }],
      ]) {
        fresh();
        G.me.setCoat(o);
        const c = G.me.coat;
        if (o.rain) c.all = 1;
        if (o.snow) c.snow = 1;
        if (t === 'mud dried') c.muddry = 1;
        await P(t);
        if (o.rain) G.me.setCoat({ rain: 0 });
      }
      fresh();
    },
    async ground() {
      fresh(LIT, 3, -3);
      const f = V(0, 0, 0);
      for (let i = 0; i < 26; i++) G.fx.drip(f.set(me.pos.x + 0.35 + Math.random() * 1.1, me.pos.y + 0.7, me.pos.z + 0.9 + Math.random() * 0.8), null, 'blood');
      for (let i = 0; i < 40; i++) G.fx.drip(f.set(me.pos.x + 0.9, me.pos.y + 0.7, me.pos.z + 1.2), null, 'blood');
      go(1);
      const c = V(me.pos.x + 0.9, G.height(me.pos.x + 0.9, me.pos.z + 1.2) + 0.05, me.pos.z + 1.2);
      await snap(c, 1.7, 0.6, 1.1, 34, { t: 'spots, no grass', world: 1, spots: 1 });
      await snap(c, 1.7, 0.6, 1.1, 34, { t: 'spots in grass', world: 1, grass: 1 });
      await snap(c, 4.5, 0.6, 2.2, 34, { t: 'in grass, 5 m', world: 1, grass: 1 });
      W.at(pl, 'flank', 1);
      W.at(pl, 'lf', 1);
      go(8);
      go(9, () => (G.auto = { dir: LIT, speed: 1.5 }));
      G.auto = null;
      await snap(V(me.pos.x - Math.sin(LIT) * 2, me.pos.y, me.pos.z - Math.cos(LIT) * 2), 5.5, 2.4, 2.2, 38, { t: 'trail', grass: 1 });
      const x = G.roadX(-20) - 0.9;
      me.place(x, -24, 0);
      go(5, () => (G.auto = { dir: Math.atan2(G.roadX(me.pos.z + 2) - 0.9 - me.pos.x, 2), speed: 1.6 }));
      G.auto = null;
      const q = V(me.pos.x, me.pos.y, me.pos.z - 1.6);
      await snap(q, 2.4, 0.6, 1.5, 38, { t: 'track in the dust', world: 1, grass: 1 });
      G.fx.drops(V(me.pos.x + 0.5, me.pos.y + 0.9, me.pos.z - 0.6), 34);
      go(2);
      await snap(V(me.pos.x + 0.5, me.pos.y, me.pos.z - 0.6), 0.9, 0.6, 0.6, 34, { t: 'droppings', world: 1, grass: 1 });
    },
    async drip() {
      fresh();
      W.at(pl, 'flank', 1);
      W.at(pl, 'neck', 0.8);
      let t = 0;
      for (const T of [0.5, 3, 6, 10, 16, 24, 40, 80]) {
        go(T - t);
        t = T;
        await snap(body(-0.15), 2.9, 1.5, 0.1, 36, { t: T + ' s' });
      }
    },
    async air() {
      fresh();
      const p = joint('spine2', -0.05).add(V(Math.cos(me.yaw) * 0.32, 0, -Math.sin(me.yaw) * 0.32)),
        d = V(Math.cos(me.yaw), 0.2, -Math.sin(me.yaw));
      G.fx.blood(p, d, 0.9);
      G.fx.hair(p, d.clone().negate(), 14);
      for (const t of [0.05, 0.1, 0.2]) {
        go(t);
        await snap(p, 2.2, 0.7, 0.1, 36, { t: 'blow' });
      }
      const sun = Math.atan2(LIGHT.SUN.x, LIGHT.SUN.z);
      G.fx.dust(V(me.pos.x + 1, me.pos.y, me.pos.z), 12);
      go(0.5);
      await snap(body(), 5, sun + Math.PI, 0.2, 40, { world: 1, grass: 1, t: 'dust against the sun' });
    },
    // rain and snow come from the world itself, nobody sets the coat by hand
    async weather() {
      if (!G.world.set || !G.world.now) return snap(body(), 6, 1.57, 0.3, 30, { t: 'this world has no weather' });
      fresh();
      for (const [t, o] of [
        ['rain', { rain: 1, cloud: 1, snow: 0 }],
        ['snow', { rain: 0, cloud: 1, snow: 1 }],
      ]) {
        G.world.set(o, 1);
        go(30);
        const c = G.me.coat;
        console.log(t, 'world', JSON.stringify([G.world.now.rain, G.world.now.snow, G.world.now.flakes].map(v => +v.toFixed(2))), 'coat all', c.all.toFixed(2), 'snow', c.snow.toFixed(2), 'drip', c.drip.toFixed(2)); // prettier-ignore
        await snap(body(), 5.2, 1.45, 0.25, 32, { grass: 1, t });
        await snap(body(0.1), 2.3, 1.2, 0.3, 40, { t: t + ', close' });
      }
    },
    // in the creek: the crown of drops and its rings, a trot through it, and the prints on the bank
    async creek() {
      const D = (x, z) => G.world.water.depth(x, z),
        w = V(-34, 0, 6);
      for (let x = -60; x < -10; x += 0.25) if (D(x, 6) > D(w.x, 6)) w.x = x;
      w.y = G.world.water.level(w.x, 6);
      console.log('water at', w.x, 'depth', D(w.x, 6).toFixed(2), 'level', w.y.toFixed(2), 'bed', G.height(w.x, 6).toFixed(2));
      fresh(LIT, w.x + 9, 6);
      for (const t of [0.05, 0.12, 0.25]) {
        if (t < 0.06) G.fx.splash(w, 0.9, V(1, 0, 0));
        go(t);
        await snap(w, 3, 0.9, 0.8, 36, { world: 1, grass: 1, t: 'splash' });
      }
      let bank = w.x;
      while (D(bank, 6) > 0) bank += 0.1;
      me.place(bank + 4, 6, -Math.PI / 2);
      go(1.55, () => (G.auto = { dir: -Math.PI / 2, speed: 3.4 }));
      await snap(body(-0.4), 4.5, -0.9, 0.5, 36, { grass: 1, t: 'trot into the creek' });
      G.auto = null;
      await snap(V(bank + 0.7, G.height(bank + 0.7, 6), 6), 2, 0.9, 1.2, 36, { world: 1, grass: 1, t: 'bank' });
      await snap(V(bank + 0.7, G.height(bank + 0.7, 6), 6), 2, 0.9, 1.2, 36, { world: 1, t: 'bank without grass' });
    },
    async eyes() {
      fresh();
      const E = s => G.me.headPoint(s * 0.08, 0.13, 0.06, V(0, 0, 0));
      await snap(E(1), 0.6, 1.2, 0.02, 22, { t: 'eye' });
      await snap(E(-1), 0.6, -1.2, 0.02, 22, { t: 'eye, shade side' });
      const n = G.me.headPoint(0, 0.47, 0, V(0, 0, 0));
      await snap(n, 0.8, 0.7, 0.02, 24, { t: 'nose' });
      await snap(n, 0.8, 0.0, 0.05, 24, { t: 'nose, front' });
      await snap(G.me.headPoint(0, 0.25, 0, V(0, 0, 0)), 1.7, 0.9, 0.05, 26, { t: 'face' });
      await snap(G.me.headPoint(0, 0.25, 0, V(0, 0, 0)), 1.7, -1.3, 0.05, 26, { t: 'face, shade' });
    },
    // the courtship as its own camera shows it, and both heads from arm's length, in evening light. Needs the live herd and world
    async court() {
      const h = G.cows[1],
        X = o => o.e.rig.pos.x * o.s,
        Z = o => o.e.rig.pos.z * o.s;
      G.world.set?.({ hour: S.hour ?? 18.6 }, 0);
      go(0.3);
      for (const c of G.cows) if (c !== h) c.e.rig.place((-14 - 5 * G.cows.indexOf(c)) / c.s, 22 / c.s, 0);
      h.e.rig.place(12 / h.s, 4 / h.s, 0.6);
      me.place(11, -1.5, 0.7);
      G.court.begin(h);
      h.trust = 1;
      G.auto = { dir: null, speed: 0 };
      // straight to the end of the wooing, where she stands for him
      Object.assign(G.court.suit, { touches: 3, did: [1, 2], step: 'stand' });
      const ask = () => [G.offers()].flat()[0]?.run?.();
      go(0.4);
      ask();
      if (!G.court.scene) {
        me.place(X(h) / G.pl.s - 2.2, Z(h) / G.pl.s, h.e.rig.yaw);
        go(0.2);
        ask();
      }
      const head = (o, f = 0.15) => o.e.headPoint(0, f, 0, V(0, 0, 0)),
        own = async t => {
          G.render();
          tiles.push([await createImageBitmap(document.querySelector('#view canvas')), t]);
        },
        side = q => q.side ?? q.P?.side ?? 1,
        near = async t => {
          const q = G.court.scene,
            d = { of: h.e.rig, grass: 1 };
          await snap(head(h), 1.7, -side(q) * 0.9, 0.1, 40, { ...d, t: t + ', her head 1.7 m' });
          await snap(head(h, -0.35), 2.2, -side(q) * 1.3, 0.1, 40, { ...d, t: t + ', her neck 2.2 m' });
          await snap(head(G.pl), 2, -side(q) * 0.5, 0, 40, { ...d, t: t + ', his head 2 m' });
        };
      // the first two quiet moments of the scene, whichever they are this time
      const seen = [];
      for (let k = 0; G.court.scene && seen.length < 2 && k < 3600; k++) {
        go(1 / 60);
        const q = G.court.scene;
        if (!q || !/neck|nose|over|lick|rest/.test(q.step) || q.t < 3 || seen.includes(q.step)) continue;
        seen.push(q.step);
        await own(q.step + ', as the game shows it');
        if (seen.length === 1)
          console.log(
            'this picture without the two and with them, ms in software:',
            price([h.e.group, G.me.group]).join(' '),
            'calls',
            G.renderer.info.render.calls,
          );
        await near(q.step);
      }
      console.log('moments seen:', seen.join() || 'none', 'suit', G.court.suit?.step);
    },
    // a calf next to a cow, whole and hurt
    async calf() {
      fresh(LIT, 0, -9);
      const sh = await MOD.loadShared('assets/', () => {}),
        e = new MOD.Elk(sh, { kind: 'calf', layers: G.Q.cow, ground: G.height, x: 0, z: 0, yaw: LIT }),
        B = { e, s: 1, hp: 100, max: 100 },
        c = G.cows[0];
      G.scene.add(e.group);
      c.e.rig.place((-1.7 * Math.sin(LIT + 1.57)) / c.s, (-1.7 * Math.cos(LIT + 1.57)) / c.s, LIT);
      // only the wounds know this calf, the herd does not
      const live = t =>
        go(t, () => {
          e.update(1 / 60, { dir: null, speed: 0 });
          const every = G.every;
          G.every = [B];
          W.update(1 / 60);
          G.every = every;
        });
      live(1);
      c.e.group.visible = true;
      e.setDetail(1, G.Q.cow, 1);
      const at = y => V(e.rig.pos.x, e.rig.pos.y + y, e.rig.pos.z);
      await snap(at(0.8), 5.5, 1.4, 0.3, 34, { of: e.rig, t: 'calf and cow' });
      await snap(at(0.7), 2.6, 1.2, 0.2, 36, { of: e.rig, t: 'calf' });
      W.everywhere(B, 0.6);
      live(8);
      await snap(at(0.7), 2.6, 1.2, 0.2, 36, { of: e.rig, t: 'calf, hurt, 8 s' });
      G.scene.remove(e.group);
    },
    async herd() {
      const L = [...G.cows.slice(0, 4), ...G.bulls];
      fresh(LIT, 0, 0);
      L.forEach((h, i) =>
        h.e.rig.place((Math.cos(LIT) * (2.4 * (i - 2.5)) + 6 * Math.sin(LIT)) / h.s, (-Math.sin(LIT) * (2.4 * (i - 2.5)) + 6 * Math.cos(LIT)) / h.s, LIT + 1.1),
      );
      go(0.2);
      const c = V(6 * Math.sin(LIT), 1.2, 6 * Math.cos(LIT));
      await snap(c, 13, LIT + 0.35 + 1.1, 0.8, 34, { world: 1, grass: 1, t: 'herd' });
      await snap(c, 9, LIT + 1.6 + 1.1, 0.6, 40, { world: 1, grass: 1, t: 'herd' });
    },
  };
  let MOD, LIGHT;
  window.runScene = async n => {
    MOD ??= await import('/game/js/elk-model.js');
    LIGHT ??= await import('/game/js/light.js');
    tiles.length = 0;
    G.play();
    await S[n]();
    const w = tiles[0][0].width,
      h = tiles[0][0].height,
      cols = Math.min(tiles.length, w > h ? 3 : 6),
      c = document.createElement('canvas'),
      x = c.getContext('2d');
    c.width = w * cols;
    c.height = h * Math.ceil(tiles.length / cols);
    x.font = '16px sans-serif';
    x.fillStyle = '#fff';
    tiles.forEach(([b, t], i) => {
      const X = w * (i % cols),
        Y = h * ((i / cols) | 0);
      x.drawImage(b, X, Y);
      x.strokeText(t, X + 8, Y + 20);
      x.fillText(t, X + 8, Y + 20);
    });
    return c.toDataURL('image/jpeg', 0.92);
  };
})();
