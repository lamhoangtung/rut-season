// Pictures of the herd without a browser. film(s, file, { cols, w, h }) gives a sheet; shoot(h or [x, z], …) adds a picture of everybody near it.
import { Sheet, elk } from './draw.mjs';
import './own-skin.mjs'; // cows and calves in theirs
export const film = (s, file, { cols = 4, w = 460, h = 330 } = {}) => {
  const S = new Sheet(cols, w, h),
    { G } = s,
    X = h => h.e.rig.pos.x * h.s,
    Z = h => h.e.rig.pos.z * h.s;
  return {
    // yaw = where the camera stands, seen from the animal's nose (0 = in front of it), abs = in world terms
    shoot(of, { dist = 6, yaw = 1.57, abs = null, up = 0.4, y = 0.95, fov = 34, label = '', near = 9, fwd = 0 } = {}) {
      const c = of.e ? [X(of), Z(of)] : of,
        a = abs ?? (of.e ? of.e.rig.yaw + yaw : yaw),
        f = of.e ? of.e.rig.yaw : 0,
        at = [c[0] + Math.sin(f) * fwd, 0, c[1] + Math.cos(f) * fwd];
      at[1] = G.height(at[0], at[2]) + y;
      S.shot(
        G.every
          .filter(h => Math.hypot(X(h) - c[0], Z(h) - c[1]) < near)
          .map(h => elk(h.e.rig, { scale: h.s, antlers: h.bull, tint: h.bull ? [1, 1, 1] : [1.02, 0.96, 0.88] })),
        { at, dist, yaw: a, up, fov, label, ground: G.height },
      );
    },
    save: () => S.save(file),
  };
};
