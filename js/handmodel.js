// 一只由 21 个关节点组成的手。教学小动画用它画手，自动测试也用它模拟摄像头里的手。
// 画面坐标：x 向右，y 向下，z 越小离镜头越近（和 MediaPipe 一致，x 已经是镜像后的方向）。

const RAD = Math.PI / 180;
const MCP = [[.30, .95, 0], [.06, 1, 0], [-.17, .93, 0], [-.38, .80, 0]];
const BONE = [[.46, .29, .23], [.52, .33, .25], [.47, .31, .24], [.36, .22, .21]];
const SPLAY = [.17, .02, -.13, -.30];

// c：四根手指的弯曲程度（0 伸直，1 握紧）；s：张开幅度；th：拇指后三个关节
export const POSES = {
  open: { c: [.03, .02, .03, .05], s: 1, th: [[.50, .42, .10], [.75, .66, .12], [.93, .88, .12]] },
  fist: { c: [1, 1, 1, 1], s: 0, th: [[.42, .42, .28], [.42, .70, .52], [.12, .76, .62]] },
  point: { c: [.04, .95, 1, 1], s: .2, th: [[.42, .42, .28], [.42, .68, .50], [.10, .74, .60]] },
  pinch: { c: [.38, .64, .86, .92], s: .1, th: [[.44, .46, .30], [.36, .72, .60], [.10, .92, .82]] },
  snapped: { c: [.24, 1, .92, .96], s: .1, th: [[.46, .48, .22], [.44, .80, .36], [.36, 1.08, .40]] },
  claw: { c: [.40, .40, .42, .44], s: 1.3, th: [[.52, .42, .25], [.70, .70, .42], [.66, .96, .55]] },
  gather: { c: [.50, .50, .54, .60], s: -.2, th: [[.44, .46, .30], [.34, .78, .58], [.14, 1.08, .80]] },
};

// 两手比心时，画面左边那只手的形状（右边那只左右翻转）
const HEART = [
  [-1.25, .98, .1], [-.98, .66, 0], [-.70, .56, -.05], [-.38, .72, -.08], [-.05, .95, -.1],
  [-.95, .02, 0], [-.74, -.50, -.05], [-.38, -.62, -.08], [-.06, -.30, -.1],
  [-1.08, .00, .12], [-.88, -.62, .1], [-.48, -.78, .08], [-.12, -.50, .06],
  [-1.18, .08, .24], [-1.02, -.60, .24], [-.60, -.86, .22], [-.22, -.68, .2],
  [-1.24, .22, .36], [-1.14, -.40, .36], [-.80, -.74, .34], [-.44, -.76, .32],
];

const mix = (a, b, k) => a + (b - a) * k;
export function blend(a, b, k) {
  a = typeof a === 'string' ? POSES[a] : a;
  b = typeof b === 'string' ? POSES[b] : b;
  return {
    c: a.c.map((v, i) => mix(v, b.c[i], k)),
    s: mix(a.s, b.s, k),
    th: a.th.map((p, i) => p.map((v, j) => mix(v, b.th[i][j], k))),
  };
}

// side：拇指在画面哪一侧（1 右，-1 左）；roll 在画面内旋转；yaw 绕手的长轴旋转
export function makeHand({ pose = 'open', side = 1, x = 0, y = 0, size = 1, roll = 0, yaw = 0, pitch = 0 }) {
  const p = typeof pose === 'string' ? POSES[pose] : pose;
  const local = [[0, 0, 0], [.28, .18, .08], ...p.th];
  for (let f = 0; f < 4; f++) {
    let [px, py, pz] = MCP[f];
    local.push([px, py, pz]);
    let a = 0;
    const splay = SPLAY[f] * p.s;
    [85, 105, 60].forEach((max, k) => {
      a += max * p.c[f] * RAD;
      px += Math.sin(splay) * BONE[f][k] * Math.max(0, Math.cos(a));
      py += Math.cos(a) * BONE[f][k];
      pz += Math.sin(a) * BONE[f][k];
      local.push([px, py, pz]);
    });
  }
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  return local.map(([lx, ly, lz]) => {
    let X = lx * side, Y = -ly, Z = -lz;
    [X, Z] = [X * cy - Z * sy, X * sy + Z * cy];
    [Y, Z] = [Y * cp - Z * sp, Y * sp + Z * cp];
    [X, Y] = [X * cr - Y * sr, X * sr + Y * cr];
    return { x: x + X * size, y: y + Y * size, z: Z * size };
  });
}

export function heartHands({ x = 0, y = 0, size = 1, gap = 0 }) {
  return [1, -1].map(d => HEART.map(([hx, hy, hz]) => ({
    x: x + (hx - gap) * d * size, y: y + hy * size, z: hz * size,
  })));
}

const ease = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
const seg = (t, a, b) => ease((t - a) / (b - a));

// 八个手势的示范动作。t 从 0 到 1 循环；坐标以画面中心为原点，一只手约 1 个单位高
export const DEMOS = {
  trunk: {
    ms: 2600, at(t) {
      const k = seg(t, .08, .2) - seg(t, .52, .62);
      return { hands: [makeHand({ pose: blend('open', 'fist', k), side: -1, y: .75 })], charge: t < .56 ? seg(t, .2, .5) : 0, pop: t > .56 ? (t - .56) / .44 : 0 };
    },
  },
  grow: {
    ms: 2600, at(t) {
      const a = t * Math.PI * 2 - Math.PI / 2, r = .34;
      return {
        hands: [makeHand({ pose: 'open', side: 1, x: -1.05, y: .85, size: .86 }),
          makeHand({ pose: 'point', side: -1, x: .95 + Math.cos(a) * r, y: 1.0 + Math.sin(a) * r, size: .86 })],
        trail: { t, r },
      };
    },
  },
  star: {
    ms: 2200, at(t) {
      const k = seg(t, .46, .50) - seg(t, .88, 1);
      return { hands: [makeHand({ pose: blend('pinch', 'snapped', k), side: -1, y: .75, roll: .12 })], snap: t > .47 && t < .85 ? (t - .47) / .38 : 0 };
    },
  },
  lights: {
    ms: 2300, at(t) {
      const a = t * Math.PI * 2 - Math.PI / 2, r = .42;
      return { hands: [makeHand({ pose: 'point', side: -1, x: Math.cos(a) * r, y: .95 + Math.sin(a) * r })], trail: { t, r } };
    },
  },
  gifts: {
    ms: 2600, at(t) {
      const k = 1 - seg(t, .36, .48) + seg(t, .92, 1);
      const spread = .95 + seg(t, .36, .5) * .12 - seg(t, .92, 1) * .12;
      return {
        hands: [makeHand({ pose: blend('open', 'fist', k), side: 1, x: -spread, y: .8, size: .86 }),
          makeHand({ pose: blend('open', 'fist', k), side: -1, x: spread, y: .8, size: .86 })],
        pop: t > .42 && t < .92 ? (t - .42) / .5 : 0,
      };
    },
  },
  deer: {
    ms: 2800, at(t) {
      const gap = .75 * (1 - seg(t, .05, .36) + seg(t, .9, 1));
      return { hands: heartHands({ size: .95, gap }), heart: t > .36 && t < .9 ? (t - .36) / .54 : 0 };
    },
  },
  snow: {
    ms: 2400, at(t) {
      const rub = Math.sin(t * Math.PI * 2 * 5), down = seg(t, 0, .14);
      const p = blend('gather', 'gather', 0);
      p.th = p.th.map((q, i) => [q[0] + rub * .05 * i, q[1] + rub * .035 * i, q[2]]);
      p.c = p.c.map((v, i) => v - rub * .035 * (i < 2 ? 1 : .5));
      return { hands: [makeHand({ pose: p, side: 1, y: -1.25 + down * .35, roll: Math.PI, pitch: -.15 })], flakes: t };
    },
  },
  spin: {
    ms: 2200, at(t) {
      const yaw = -.75 + 1.5 * seg(t, .1, .55) - 1.5 * seg(t, .66, 1);
      return { hands: [makeHand({ pose: 'claw', side: -1, y: .75, yaw })], turn: t > .1 && t < .6 ? (t - .1) / .5 : 0 };
    },
  },
};

// 转成 MediaPipe 的输出格式，给测试用
export function toFrame(hands, { t, aspect = 4 / 3, scale = .2, cx = .5, cy = .5, noise = 0, rnd = Math.random }) {
  const j = () => (rnd() + rnd() - 1) * noise;
  return {
    t, aspect,
    hands: hands.map(h => ({
      lm: h.map(p => ({ x: 1 - (cx * aspect + p.x * scale + j() * scale) / aspect, y: cy + p.y * scale + j() * scale, z: p.z * scale })),
      world: h.map(p => ({ x: -(p.x + j()) * .09, y: (p.y + j()) * .09, z: (p.z + j() * 1.6) * .09 })),
    })),
  };
}
