// 二维画面：教学小动画里的手套、摄像头小窗里的手部连线、跟着指尖走的金色光带
import { DEMOS } from './handmodel.js';

const TAU = Math.PI * 2, GOLD = '#ffc978', LINE = '#2c1846', CREAM = '#fff4e6', SHADE = '#e9d2d4', RED = '#d42a48';
const LINKS = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20], [0, 5, 9, 13, 17, 0]];
const PALM = [0, 1, 5, 9, 13, 17];

function glove(g, pts, u) {
  const P = pts.map(p => [p.x * u, p.y * u]), z = ids => ids.reduce((s, i) => s + pts[i].z, 0) / ids.length;
  const line = (ids, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); ids.forEach((i, k) => k ? g.lineTo(...P[i]) : g.moveTo(...P[i])); g.stroke(); };
  const palm = (grow, c) => { g.strokeStyle = g.fillStyle = c; g.lineWidth = u * .30 + grow; g.beginPath(); PALM.forEach((i, k) => k ? g.lineTo(...P[i]) : g.moveTo(...P[i])); g.closePath(); g.stroke(); g.fill(); };
  const edge = Math.max(3.2, u * .085), W = { 5: .235, 9: .245, 13: .235, 17: .205, 2: .25 };
  g.lineCap = g.lineJoin = 'round';
  // 袖口
  let dx = P[0][0] - P[9][0], dy = P[0][1] - P[9][1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const seg = (a, b, w, c, cap = 'butt') => { g.lineCap = cap; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(P[0][0] + dx * a * u, P[0][1] + dy * a * u); g.lineTo(P[0][0] + dx * b * u, P[0][1] + dy * b * u); g.stroke(); g.lineCap = 'round'; };
  seg(.2, 2.4, u * .66 + edge, LINE); seg(.2, 2.4, u * .66, RED);
  const fingers = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]].map(ids => ({ ids, w: (W[ids[0]] || W[2]) * u, z: z(ids.slice(1)) - z(PALM) }));
  const flat = fingers.filter(f => f.z > -.24), bent = fingers.filter(f => f.z <= -.24).sort((a, b) => b.z - a.z);
  palm(edge, LINE); flat.forEach(f => line(f.ids, f.w + edge, LINE));
  palm(0, CREAM); flat.forEach(f => line(f.ids, f.w, CREAM));
  for (const f of bent) { line(f.ids, f.w + edge, LINE); line(f.ids, f.w, CREAM); }
  seg(.10, .36, u * .84 + edge, LINE, 'round'); seg(.10, .36, u * .84, '#ffffff', 'round'); seg(.36, .40, u * .84, SHADE, 'round'); seg(.10, .32, u * .84, '#ffffff', 'round');
}

export function heartPath(g, x, y, s) {
  g.beginPath(); g.moveTo(x, y + s * .9);
  g.bezierCurveTo(x - s * 1.5, y - s * .1, x - s * .85, y - s * 1.15, x, y - s * .38);
  g.bezierCurveTo(x + s * .85, y - s * 1.15, x + s * 1.5, y - s * .1, x, y + s * .9);
  g.closePath();
}
const rays = (g, x, y, r0, r1, n, a, w) => { g.globalAlpha = a; g.lineWidth = w; for (let i = 0; i < n; i++) { const q = (i + .5) / n * TAU; g.beginPath(); g.moveTo(x + Math.cos(q) * r0, y + Math.sin(q) * r0); g.lineTo(x + Math.cos(q) * r1, y + Math.sin(q) * r1); g.stroke(); } g.globalAlpha = 1; };

export class Demo {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.id = null; this.t0 = 0; }
  show(id) { if (this.id !== id) { this.id = id; this.t0 = performance.now(); } }
  phase(now) { const d = DEMOS[this.id]; return d ? ((now - this.t0) % d.ms) / d.ms : 0; }
  draw(now, still) {
    const d = DEMOS[this.id], c = this.c, r = c.clientWidth, h = c.clientHeight;
    if (!d || !r || !h) return;
    const k = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(r * k) || c.height !== Math.round(h * k)) { c.width = Math.round(r * k); c.height = Math.round(h * k); }
    const g = this.g, t = still ? .6 : this.phase(now), f = d.at(t), u = Math.min(h / 2.75, r / 3.5);
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, r, h); g.translate(r / 2, h / 2 + u * .06);
    g.strokeStyle = GOLD; g.lineCap = 'round';
    if (f.charge) { const q = g.createRadialGradient(0, 0, 0, 0, 0, u * 1.25); q.addColorStop(0, `rgba(255,201,120,${f.charge * .65})`); q.addColorStop(1, 'rgba(255,201,120,0)'); g.fillStyle = q; g.fillRect(-u * 1.3, -u * 1.3, u * 2.6, u * 2.6); }
    if (f.pop) rays(g, 0, f.hands.length > 1 ? 0 : -u * .1, u * (1.05 + f.pop * .35), u * (1.22 + f.pop * .5), 12, 1 - f.pop, 3);
    if (f.trail) {                                           // 画圈的光带
      const n = 46, R = f.trail.r * u, tip = f.hands[f.hands.length - 1][8], a1 = f.trail.t * TAU - Math.PI / 2, cx = tip.x * u - Math.cos(a1) * R, cy = tip.y * u - Math.sin(a1) * R;
      for (let i = 0; i < n; i++) { const a = a1 - i / n * TAU * .92; g.globalAlpha = (1 - i / n) ** 1.4; g.lineWidth = 6 * (1 - i / n) + 1.5; g.beginPath(); g.arc(cx, cy, R, a - TAU / n * 1.1, a); g.stroke(); }
      g.globalAlpha = 1;
    }
    for (const h of f.hands) glove(g, h, u);
    g.strokeStyle = GOLD;
    if (f.trail) { const p = f.hands[f.hands.length - 1][8]; g.fillStyle = 'rgba(255,214,150,.95)'; g.beginPath(); g.arc(p.x * u, p.y * u, u * .11, 0, TAU); g.fill(); }
    if (f.snap) { const p = f.hands[0][12]; rays(g, p.x * u, (p.y - .35) * u, u * (.22 + f.snap * .3), u * (.42 + f.snap * .6), 9, 1 - f.snap, 3.5); }
    if (f.heart) { const s = u * (.30 + .06 * Math.sin(f.heart * TAU * 2)); g.globalAlpha = Math.min(1, f.heart * 5, (1 - f.heart) * 5); g.fillStyle = '#ff5a78'; heartPath(g, 0, u * .16, s); g.fill(); g.globalAlpha = 1; }
    if (f.flakes !== undefined) for (let i = 0; i < 9; i++) { const q = (f.flakes * 2 + i / 9) % 1, x = (Math.sin(i * 2.4) * .55 + .05 + Math.sin(q * 5 + i) * .08) * u; g.globalAlpha = Math.min(1, q * 6, (1 - q) * 3); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, u * (.30 + q * 1.1), 2 + (i % 3) * .8, 0, TAU); g.fill(); } g.globalAlpha = 1;
    if (f.turn) { g.globalAlpha = Math.min(1, f.turn * 4, (1 - f.turn) * 4 + .15); g.lineWidth = 4; const a = Math.PI * .92, b = a - f.turn * Math.PI * .84, R = u * 1.02; g.beginPath(); g.ellipse(0, -u * .28, R, R * .34, 0, a, b, true); g.stroke(); const x = Math.cos(b) * R, y = -u * .28 + Math.sin(b) * R * .34; g.beginPath(); g.moveTo(x - 9, y + 5); g.lineTo(x + 1, y); g.lineTo(x - 5, y - 9); g.stroke(); g.globalAlpha = 1; }
  }
}

// 摄像头小窗：把手画成一串星座
export function drawHands(canvas, tracks, aspect) {
  const w = canvas.clientWidth, h = canvas.clientHeight, k = Math.min(2, devicePixelRatio || 1), g = canvas.getContext('2d');
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
  g.lineCap = g.lineJoin = 'round';
  // 小窗会把视频裁成合适的形状，骨架要按同样的方式放大和居中
  const vh = Math.max(h, w / aspect), vw = vh * aspect, ox = (w - vw) / 2, oy = (h - vh) / 2;
  for (const { f } of tracks) {
    const P = f.p.map(p => [ox + p.x / aspect * vw, oy + p.y * vh]);
    g.strokeStyle = 'rgba(255,201,120,.85)'; g.lineWidth = 1.8;
    for (const ids of LINKS) { g.beginPath(); ids.forEach((i, n) => n ? g.lineTo(...P[i]) : g.moveTo(...P[i])); g.stroke(); }
    P.forEach((p, i) => { const tip = i % 4 === 0 && i; g.fillStyle = tip ? '#fff' : GOLD; g.beginPath(); g.arc(p[0], p[1], tip ? 3 : 1.9, 0, TAU); g.fill(); });
  }
}

// 铺满屏幕的一层：指尖的光带和飘起来的爱心
export class Ribbon {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.pts = []; this.hearts = []; this.clean = true; }
  resize(w, h) { const k = Math.min(1.5, devicePixelRatio || 1); this.w = w; this.h = h; this.c.width = w * k; this.c.height = h * k; this.g.setTransform(k, 0, 0, k, 0, 0); this.clean = true; }
  add(x, y, t) { const l = this.pts[this.pts.length - 1]; if (l && Math.hypot(l.x - x, l.y - y) < 2) { l.t = t; return; } this.pts.push({ x, y, t, cut: !l || t - l.t > 260 }); }
  love(x, y, t) { for (let i = 0; i < 16; i++) this.hearts.push({ x: x + (Math.random() - .5) * 90, y: y + (Math.random() - .5) * 60, s: 7 + Math.random() * 15, t: t + Math.random() * 500, v: 60 + Math.random() * 90, p: Math.random() * TAU, c: ['#ff5a78', '#ff8fa0', '#ffc978'][i % 3] }); }
  draw(t) {
    this.pts = this.pts.filter(p => t - p.t < 1000); this.hearts = this.hearts.filter(q => t - q.t < 2400);
    const g = this.g;
    if (!this.pts.length && !this.hearts.length) { if (!this.clean) g.clearRect(0, 0, this.w, this.h); this.clean = true; return; }
    this.clean = false; g.clearRect(0, 0, this.w, this.h); g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i]; if (b.cut) continue;
      const k = 1 - (t - b.t) / 1000;
      for (const [w, al, c] of [[22, .10, '255,170,80'], [9, .30, '255,190,110'], [3, .95, '255,240,215']]) { g.strokeStyle = `rgba(${c},${al * k})`; g.lineWidth = w * (.3 + .7 * k); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    }
    const tip = this.pts[this.pts.length - 1];
    if (tip && t - tip.t < 220) { const q = g.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, 30); q.addColorStop(0, 'rgba(255,245,225,.95)'); q.addColorStop(.25, 'rgba(255,200,120,.5)'); q.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = q; g.fillRect(tip.x - 30, tip.y - 30, 60, 60); }
    g.globalCompositeOperation = 'source-over';
    for (const q of this.hearts) { const e = (t - q.t) / 1000; if (e < 0) continue; g.globalAlpha = Math.min(1, e * 5, (2.4 - e) * 1.2); g.fillStyle = q.c; heartPath(g, q.x + Math.sin(e * 3 + q.p) * 14, q.y - e * q.v, q.s * Math.min(1, e * 4)); g.fill(); }
    g.globalAlpha = 1;
  }
}
