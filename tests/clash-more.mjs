// More scenes for clash.mjs, for blows and hops that only this fighting code knows.
  // scenes: gore barge kick strike hopside hopback parry fallen sizewalk sizerun
const PI = Math.PI;
export function scenes({ arena, hit, park, wild, still }) {
  const once = (G, t, at, f) => t > at && !G.did && (G.did = true) && f();
  // a cow struck back at the player, who only stands there
  const cow = (kind, yaw, d) => (s, g) => {
    const G = arena({ ground: g, me: { yaw: 0 }, cows: [{ x: 0.05, z: d, yaw, scale: Math.min(s, 0.91) }] });
    park(G);
    return [G, 1.8, t => once(G, t, 0.2, () => G.cows[0].e.rig.attack({ kind }))];
  };
  // hops towards somebody who stands in the way
  const hop = (o, x, z, yaw) => (s, g) => {
    const G = arena({ ground: g, me: { yaw: 0 }, bulls: [{ x, z, yaw, scale: s }] });
    park(G);
    return [G, 1.6, t => once(G, t, 0.2, () => G.me.rig.dodge(o))];
  };
  // through animals of quite other sizes, from a fawn to a bison
  const sizes = (v, T) => (s, g) => {
    const G = arena({
      ground: g,
      me: { yaw: 0, z: v > 5 ? -8 : -1 },
      bulls: [{ x: -0.5, z: 8.5, yaw: 2.4, scale: 1.35 }],
      cows: [
        [0.25, 2.8, 1.5, 0.45],
        [-0.5, 4.2, 0.4, 0.6],
        [0.6, 5.6, 2.7, 1.3],
      ].map(([x, z, yaw, scale]) => ({ x, z, yaw, scale })),
    });
    park(G);
    return [G, T, () => (G.go = { dir: 0, speed: v, hold: false, face: null }), 2];
  };
  return {
    sizewalk: sizes(1.75, 5.5),
    sizerun: sizes(10.8, 3),
    gore: hit(PI / 2, 2.5, 'gore'),
    barge(s, g) {
      const G = arena({ ground: g, me: { yaw: 0 }, bulls: [{ x: 1.3, z: 0.3, yaw: 0.1, scale: s }] });
      park(G);
      return [G, 1.8, t => once(G, t, 0.2, () => G.rival.player('left', { side: 1 }))];
    },
    kick: cow('kick', 0, 2.5),
    strike: cow('strike', PI, 2.7),
    hopside: hop({ side: 1 }, 1.7, 0.2, 0.3),
    hopback: hop({ back: true }, 0.1, -3.4, 1.2),
    // both charge, the player meets him in the right moment
    parry(s, g) {
      const G = arena({ ground: g, bulls: [{ x: 0.1, z: 8, yaw: PI, scale: s }] }),
        b = G.bulls[0];
      wild(G);
      return [
        G,
        3.4,
        t => {
          if (t > 0.1 && !G.did) {
            G.did = true;
            b.e.rig.attack({ kind: 'charge' });
            b.e.rig.charge = b.e.rig.aim = true;
          }
          const T = G.rival.tell(b);
          if (!G.met && T && T.kind === 'charge' && b.e.rig.charge && T.eta < 0.1) (G.met = true), G.rival.player('attack');
        },
      ];
    },
    // his heart gives out while the antlers are still in each other
    fallen(s, g) {
      const G = arena({ ground: g, bulls: [{ x: 0, z: 5, yaw: PI, scale: s }] }),
        b = G.bulls[0];
      wild(G);
      let at = 1e9;
      return [
        G,
        5.5,
        t => {
          G.pl.hp = 100;
          if (!G.did) {
            G.did = true;
            G.rival.player();
            b.e.rig.attack();
            b.e.rig.charge = b.e.rig.aim = true;
          }
          if (G.rival.lock && at > 1e8) at = t + 0.9;
          if (t > at && !b.dead) G.rival.harm(b, 500, { x: 0.2, y: 0, z: 1 }, 0.8, true, G.pl, { region: 'neck', kind: 'lock' });
          G.go = still();
        },
        2,
      ];
    },
  };
}
