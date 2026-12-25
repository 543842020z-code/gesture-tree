// 把每一帧的手部关节点变成手势事件。这里只有纯计算，不碰页面和摄像头，所以可以单独测试。
//
// 事件：
//   fistOpen            握拳后张开
//   circle {turns}      食指画圈，turns 是这一帧新增的圈数；helped 表示另一只手张开着
//   snap                打响指
//   bothOpen            两只手一起张开
//   heart               比心
//   sprinkle {power}    手从上面伸进来搓手指，power 0~1
//   twist {delta}       拧灯泡，delta 是转过的弧度（正数：靠近镜头的一侧往右转）

const FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1e-6; return [a[0] / l, a[1] / l, a[2] / l]; };
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

export function features(hand, aspect) {
  const p = hand.lm.map(q => ({ x: (1 - q.x) * aspect, y: q.y }));
  const src = hand.world && hand.world.length === 21 ? hand.world : hand.lm.map(q => ({ x: q.x * aspect, y: q.y, z: q.z * aspect }));
  const w = src.map(q => [-q.x, q.y, q.z]);
  const palm = len(sub(w[9], w[0])) || 1e-6;
  const size = Math.max(d2(p[0], p[9]), d2(p[0], p[5]), d2(p[0], p[17]), d2(p[5], p[17]) * 1.25, 1e-4);
  const straight = [], reach = [];
  for (const [a, b, c, d] of FINGERS) {
    const bones = len(sub(w[b], w[a])) + len(sub(w[c], w[b])) + len(sub(w[d], w[c]));
    straight.push(len(sub(w[d], w[a])) / (bones || 1e-6));
    reach.push(len(sub(w[d], w[0])) / (len(sub(w[a], w[0])) || 1e-6));
  }
  const along = unit(sub(w[9], w[0]));
  const lateral = sub(w[5], w[17]);
  const n3 = (i, j) => len(sub(w[i], w[j])) / palm;
  const others = Math.max(reach[1], reach[2], reach[3]);
  return {
    p, w, size, straight, reach, along, lateral,
    center: { x: (p[0].x + p[5].x + p[17].x) / 3, y: (p[0].y + p[5].y + p[17].y) / 3 },
    open: straight.filter((v, i) => v > .8 && reach[i] > 1.42).length === 4,
    fist: mean(straight) < .68 && mean(reach) < 1.24 && Math.max(...reach) < 1.4,
    point: straight[0] > .78 && reach[0] > 1.4 && reach[0] - others > .26,
    down: along[1] > .35 && mean([8, 12, 16].map(i => p[i].y)) > p[0].y + size * .35,
    thumbMiddle: n3(4, 12), thumbIndex: n3(4, 8), middleReach: n3(12, 0),
    rubVec: sub(w[4], [0, 1, 2].map(k => (w[8][k] + w[12][k]) / 2)).map(v => v / palm),
  };
}

let nextId = 1;

export class GestureEngine {
  constructor() { this.tracks = []; this.setStage('idle', 0); }

  setStage(stage, t) {
    this.stage = stage;
    this.stageAt = t;
    this.quietUntil = t + 700;      // 刚完成一步，先停一下，避免上一个动作连带触发下一步
    this.heartSince = 0;
    this.heartNear = 0;
    this.bothSince = 0;
    this.soloSince = 0;
    for (const k of this.tracks) this.clear(k, t);
  }

  clear(k, t) {
    k.fistSince = 0; k.fistAt = -1e9; k.armedAt = -1e9; k.armedSince = 0;
    k.anchor = null; k.heading = null; k.run = 0; k.counting = false;
    k.notOpenAt = k.f && k.f.open ? -1e9 : t;
  }

  match(list, t) {
    const free = new Set(this.tracks), out = [];
    const pairs = [];
    list.forEach((f, i) => this.tracks.forEach(k => pairs.push([Math.hypot(f.center.x - k.f.center.x, f.center.y - k.f.center.y), i, k])));
    pairs.sort((a, b) => a[0] - b[0]);
    const used = new Set();
    for (const [d, i, k] of pairs) {
      if (d > .45 || used.has(i) || !free.has(k)) continue;
      used.add(i); free.delete(k);
      k.prev = k.f; k.f = list[i]; k.dt = t - k.seen; k.seen = t; out.push(k);
    }
    list.forEach((f, i) => {
      if (used.has(i)) return;
      const k = { id: nextId++, f, prev: null, born: t, seen: t, dt: 0, twist: [], twistOn: false, twistDir: 0, twistAt: -1e9, rub: 0, rubHist: [], downSince: 0, pointAt: -1e9 };
      this.clear(k, t); k.notOpenAt = f.open ? -1e9 : t;
      this.tracks.push(k); out.push(k);
    });
    this.tracks = this.tracks.filter(k => t - k.seen < 450);
    return out;
  }

  update(frame) {
    const { t } = frame, events = [], hint = { charge: 0, heart: 0, circling: null, sprinkle: 0 };
    const live = this.match(frame.hands.map(h => features(h, frame.aspect)), t);
    const ready = t > this.quietUntil, stage = this.stage, any = stage === 'done';
    const want = s => ready && (any || stage === s);
    // 几个线程轮流识别，偶尔有一帧会少看到一只手，所以刚刚还在的手也算在场
    const near = this.tracks.filter(k => t - k.seen < 240);
    if (near.length !== 1) this.soloSince = 0; else if (!this.soloSince) this.soloSince = t;
    const solo = this.soloSince ? t - this.soloSince : 0;
    const fire = (type, data) => {
      events.push({ type, ...data });
      if (any) this.quietUntil = t + 1300;
    };

    for (const k of live) {
      const f = k.f;
      if (!f.open) k.notOpenAt = t;

      // 握拳 → 张开
      if (f.fist) {
        if (!k.fistSince) k.fistSince = t;
        const held = t - k.fistSince;
        if (held >= 160) k.fistAt = t;
        if (want('trunk')) hint.charge = Math.max(hint.charge, clamp(held / 700));
      } else k.fistSince = 0;
      if (f.open && t - k.fistAt < 1200) {
        const single = stage === 'trunk' || (stage === 'gifts' && solo > 700);
        if (ready && single) fire('fistOpen');
        k.fistAt = -1e9;
      }

      this.circle(k, near, t, stage, ready, any, fire, hint);
      if (want('star') && !f.down) this.snap(k, t, fire);
      this.sprinkle(k, t, events, hint);
      this.twist(k, t, events);
    }

    if (want('gifts')) this.bothOpen(near, t, fire);
    if (want('deer')) this.heart(near, t, solo, fire, hint);
    return { events, hint, tracks: near };
  }

  circle(k, live, t, stage, ready, any, fire, hint) {
    const f = k.f;
    if (f.point) k.pointAt = t;
    const active = (stage === 'grow' || stage === 'lights' || any) && ready && t - k.pointAt < 350 && f.straight[0] > .7;
    if (!active) { k.anchor = null; k.heading = null; k.run = 0; k.counting = false; return; }
    const tip = f.p[8], step = f.size * .11;
    hint.circling = { x: tip.x, y: tip.y };
    if (!k.anchor) { k.anchor = { ...tip, t }; return; }
    const dx = tip.x - k.anchor.x, dy = tip.y - k.anchor.y;
    if (Math.hypot(dx, dy) < step) {
      if (t - k.anchor.t > 900) { k.anchor = { ...tip, t }; k.heading = null; k.run = 0; k.counting = false; }
      return;
    }
    const heading = Math.atan2(dy, dx);
    k.anchor = { ...tip, t };
    if (k.heading === null) { k.heading = heading; return; }
    let turn = heading - k.heading;
    turn -= Math.round(turn / TAU) * TAU;
    k.heading = heading;
    if (Math.abs(turn) > 1.9) { k.run *= .4; return; }              // 来回晃手，不算画圈
    if (k.run && Math.sign(turn) !== Math.sign(k.run)) k.run *= .7;
    k.run += turn;
    if (!k.counting && Math.abs(k.run) > 1.15) {                    // 转过约 65° 才认定是在画圈
      k.counting = true;
      turn = k.run;
    }
    if (!k.counting || Math.sign(turn) !== Math.sign(k.run)) return;
    const helped = live.some(o => o !== k && o.f.open);
    const turns = Math.abs(turn) / TAU;
    if (any) {
      k.free = (k.free || 0) + turns;
      if (k.free > .9) { k.free = 0; fire('circle', { turns: 1, helped, dir: Math.sign(turn) }); }
    } else fire('circle', { turns, helped, dir: Math.sign(turn) });
  }

  // 打响指：拇指捏住中指，然后中指很快滑到掌心
  snap(k, t, fire) {
    const f = k.f;
    if (f.thumbMiddle < .46 && f.middleReach > 1.08) {
      if (!k.armedSince) k.armedSince = t;
      if (t - k.armedSince >= 60) { k.armedAt = t; k.armedReach = f.middleReach; k.armedGap = f.thumbMiddle; }
      return;
    }
    const since = t - k.armedAt;
    if (since < 380) {
      const apart = f.thumbMiddle - k.armedGap, drop = k.armedReach - f.middleReach;
      const slid = apart > .2 && drop > .14;
      const flicked = apart > .32 && since < 170 && drop > -.12 && !f.open;
      if (slid || flicked) { k.armedAt = -1e9; k.armedSince = 0; fire('snap', { at: f.p[12] }); }
    } else k.armedSince = 0;
  }

  // 撒雪：手指朝下，指尖靠拢并互相搓
  sprinkle(k, t, events, hint) {
    const f = k.f;
    const pose = f.down && f.p[0].y < .62 && Math.min(f.thumbIndex, f.thumbMiddle) < .8;
    if (!pose) { k.downSince = 0; k.rubHist.length = 0; k.rub = 0; return; }
    if (!k.downSince) k.downSince = t;
    if (k.prev && k.dt < 320) {
      const v = len(sub(f.rubVec, k.prev.rubVec));
      k.rubHist.push([t, Math.max(0, Math.min(v, .3) - .016)]);
    }
    while (k.rubHist.length && t - k.rubHist[0][0] > 700) k.rubHist.shift();
    k.rub = k.rubHist.reduce((s, h) => s + h[1], 0);
    if (t - k.downSince < 260) return;
    const power = clamp(.3 + k.rub * 1.1);
    hint.sprinkle = Math.max(hint.sprinkle, power);
    events.push({ type: 'sprinkle', power, at: f.p[8] });
  }

  // 拧灯泡：手掌绕自己的长轴转
  twist(k, t, events) {
    const f = k.f, h = k.twist;
    if (!k.prev || k.dt > 320 || f.point || f.down || t - k.pointAt < 500) { h.length = 0; k.twistOn = false; return; }
    const flat = v => { const d = dot(v, f.along); return unit(v.map((c, i) => c - d * f.along[i])); };
    const a = flat(k.prev.lateral), b = flat(f.lateral);
    let phi = Math.atan2(dot(f.along, cross(a, b)), dot(a, b));
    if (f.along[1] > 0) phi = -phi;
    const pose = mean(f.straight);
    if (Math.abs(phi) > 1.1) { h.length = 0; return; }               // 左右手突然认反了，丢掉
    h.push([t, phi, pose]);
    while (h.length && t - h[0][0] > 600) h.shift();
    const sum = h.reduce((s, q) => s + q[1], 0);
    if (Math.abs(pose - h[0][2]) > .22) { h.length = 0; k.twistOn = false; return; }  // 手型在变，不是在拧
    const dir = Math.sign(sum);
    if (Math.abs(sum) < .62) { if (Math.abs(sum) < .25) k.twistOn = false; if (!k.twistOn) return; }
    if (k.twistDir && dir !== k.twistDir && t - k.twistAt < 1000) return;              // 手拧回来，不倒着转
    if (!k.twistOn) { k.twistOn = true; k.twistDir = dir; k.twistAt = t; events.push({ type: 'twist', delta: sum }); return; }
    if (Math.sign(phi) === k.twistDir) { k.twistAt = t; events.push({ type: 'twist', delta: phi }); }
  }

  bothOpen(live, t, fire) {
    if (live.length < 2 || !live.every(k => k.f.open)) { this.bothSince = 0; return; }
    if (!this.bothSince) this.bothSince = t;
    const held = t - this.bothSince;
    const justOpened = live.every(k => this.bothSince - k.notOpenAt < 700);
    if ((justOpened && held >= 100) || held >= 900) { this.bothSince = 0; fire('bothOpen'); }
  }

  heart(live, t, solo, fire, hint) {
    if (live.length >= 2) {
      const [a, b] = live.map(k => k.f), s = (a.size + b.size) / 2;
      const thumbs = d2(a.p[4], b.p[4]) / s, index = d2(a.p[8], b.p[8]) / s;
      const above = (a.p[4].y + b.p[4].y - a.p[8].y - b.p[8].y) / 2 > s * .12;
      const curved = !a.open || !b.open;
      hint.heart = above ? clamp(1.9 - Math.max(thumbs, index)) : 0;
      this.heartNear = above && thumbs < 1 && index < 1.05 ? t : this.heartNear;
      const at = { x: (a.p[4].x + b.p[4].x + a.p[8].x + b.p[8].x) / 4, y: (a.p[4].y + b.p[4].y + a.p[8].y + b.p[8].y) / 4 };
      this.heartPos = at;
      if (above && curved && thumbs < .62 && index < .68) {
        if (!this.heartSince) this.heartSince = t;
        if (t - this.heartSince >= 200) { this.heartSince = 0; fire('heart', { at }); }
      } else this.heartSince = 0;
      return;
    }
    this.heartSince = 0;
    if (live.length !== 1) { this.tinySince = 0; return; }
    // 两只手贴得太近，常常会丢掉一只：刚刚几乎碰到，现在只剩一只，也算比心
    if (this.heartNear && t - this.heartNear > 180 && t - this.heartNear < 700 && solo > 180) {
      this.heartNear = 0; fire('heart', { at: this.heartPos }); return;
    }
    // 单手比心（拇指和食指交叉），方便一只手拿着手机的人
    const f = live[0].f;
    const tiny = solo > 500 && f.thumbIndex < .42 && f.reach[0] > 1.08 && !f.down
      && mean(f.straight.slice(1)) < .72 && Math.max(...f.reach.slice(1)) < 1.3;
    if (!tiny) { this.tinySince = 0; return; }
    if (!this.tinySince) this.tinySince = t;
    hint.heart = clamp((t - this.tinySince) / 450);
    if (t - this.tinySince > 450) { this.tinySince = 0; fire('heart', { at: f.p[8] }); }
  }
}
