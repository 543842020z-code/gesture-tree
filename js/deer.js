// 小鹿：身体由一组平滑融合的椭球和圆柱算出表面，再绑上骨骼，能走、能转头、能跳
import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, noise2, color, shared } from './util.js';

// 朝 +x 站立，肩高约 1.3。骨骼编号见 BONES
const BONES = [
  ['body', -1, 0, 1.22, 0], ['neck', 0, .50, 1.38, 0], ['head', 1, .93, 2.02, 0],
  ['flU', 0, .40, 1.12, .13], ['flL', 3, .43, .60, .13], ['frU', 0, .40, 1.12, -.13], ['frL', 5, .43, .60, -.13],
  ['hlU', 0, -.46, 1.16, .14], ['hlL', 7, -.62, .62, .14], ['hrU', 0, -.46, 1.16, -.14], ['hrL', 9, -.62, .62, -.14],
];
const leg = (z, up, low) => z > 0 ? [up, low] : [up + 2, low + 2];
const PARTS = [
  // 类型，骨骼，起点，终点，起点半径，终点半径
  ['cap', 0, [-.40, 1.27, 0], [.34, 1.24, 0], .265, .275], ['cap', 0, [-.44, 1.24, 0], [-.30, 1.24, 0], .285, .27],
  ['cap', 0, [.36, 1.20, 0], [.44, 1.32, 0], .29, .245],
  ['cap', 1, [.50, 1.42, 0], [.80, 1.88, 0], .200, .122], ['cap', 1, [.78, 1.84, 0], [.92, 2.02, 0], .124, .128],
  ['cap', 2, [.93, 2.06, 0], [1.05, 2.02, 0], .138, .118], ['cap', 2, [1.05, 2.005, 0], [1.40, 1.875, 0], .100, .058],
  ['cap', 0, [-.70, 1.40, 0], [-.80, 1.30, 0], .070, .045],
];
for (const z of [.13, -.13]) {
  const [u, l] = leg(z, 3, 4);
  PARTS.push(['cap', u, [.38, 1.12, z], [.43, .62, z * .92], .125, .056], ['cap', l, [.43, .60, z * .92], [.42, .14, z * .92], .054, .036], ['cap', l, [.42, .12, z * .92], [.445, .035, z * .92], .040, .052]);
}
for (const z of [.14, -.14]) {
  const [u, l] = leg(z, 7, 8);
  PARTS.push(['cap', u, [-.44, 1.16, z], [-.40, .92, z], .205, .135], ['cap', u, [-.40, .92, z], [-.61, .64, z * .92], .115, .056], ['cap', l, [-.62, .62, z * .92], [-.55, .14, z * .92], .054, .037], ['cap', l, [-.55, .12, z * .92], [-.525, .035, z * .92], .040, .052]);
}

const capsule = (p, a, b, ra, rb) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - lerp(ra, rb, h);
};
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function field(p) {
  let d = 9;
  for (const [, , a, b, ra, rb] of PARTS) d = smin(d, capsule(p, a, b, ra, rb), .13);
  return d;
}

function surface() {
  const lo = [-.98, -.05, -.42], cell = .034, n = [70, 68, 26], S = n.map(v => v + 1);
  const val = new Float32Array(S[0] * S[1] * S[2]), at = (i, j, k) => i + S[0] * (j + S[1] * k);
  for (let k = 0; k < S[2]; k++) for (let j = 0; j < S[1]; j++) for (let i = 0; i < S[0]; i++) val[at(i, j, k)] = field([lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell]);
  const cellId = new Int32Array(n[0] * n[1] * n[2]).fill(-1), cid = (i, j, k) => i + n[0] * (j + n[1] * k), pos = [], idx = [];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    let c = 0, x = 0, y = 0, z = 0;
    const edge = (a, b, ax, ay, az, bx, by, bz) => { if ((a < 0) !== (b < 0)) { const t = a / (a - b); x += ax + (bx - ax) * t; y += ay + (by - ay) * t; z += az + (bz - az) * t; c++; } };
    const v = [];
    for (let q = 0; q < 8; q++) v.push(val[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]);
    for (let q = 0; q < 8; q++) for (const bit of [1, 2, 4]) if (!(q & bit)) { const w = q | bit; edge(v[q], v[w], q & 1, q >> 1 & 1, q >> 2, w & 1, w >> 1 & 1, w >> 2); }
    if (!c) continue;
    cellId[cid(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + x / c) * cell, lo[1] + (j + y / c) * cell, lo[2] + (k + z / c) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (Math.min(a, b, c, d) < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < n[2]; k++) for (let j = 1; j < n[1]; j++) for (let i = 1; i < n[0]; i++) {
    const s = val[at(i, j, k)] < 0;
    if (s !== val[at(i + 1, j, k)] < 0) quad(cellId[cid(i, j - 1, k - 1)], cellId[cid(i, j, k - 1)], cellId[cid(i, j, k)], cellId[cid(i, j - 1, k)], !s);
    if (s !== val[at(i, j + 1, k)] < 0) quad(cellId[cid(i - 1, j, k - 1)], cellId[cid(i - 1, j, k)], cellId[cid(i, j, k)], cellId[cid(i, j, k - 1)], !s);
    if (s !== val[at(i, j, k + 1)] < 0) quad(cellId[cid(i - 1, j - 1, k)], cellId[cid(i, j - 1, k)], cellId[cid(i, j, k)], cellId[cid(i - 1, j, k)], !s);
  }
  return { pos, idx };
}

function bodyGeometry() {
  const { pos, idx } = surface(), n = pos.length / 3, nor = [], col = [], si = [], sw = [], e = .006;
  const fur = color('#d3a47c'), pale = color('#fff4e8'), dark = color('#7c4d38'), hoof = color('#3a2430'), spot = color('#fffaf0');
  for (let v = 0; v < n; v++) {
    const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    const g = [0, 1, 2].map(a => { const q = p.slice(), w = p.slice(); q[a] += e; w[a] -= e; return field(q) - field(w); }), l = Math.hypot(...g) || 1;
    nor.push(g[0] / l, g[1] / l, g[2] / l);
    const c = fur.clone(), [x, y, z] = p, ny = g[1] / l;
    c.lerp(dark, .28 * smooth(.2, .95, ny) * smooth(1.2, 1.45, y));
    c.lerp(pale, smooth(.1, -.6, ny) * smooth(.8, 1.0, y) * .95);
    c.lerp(pale, smooth(.62, .74, x) * smooth(1.75, 1.5, y) * smooth(1.2, 1.4, y) * .8);   // 胸前的白毛
    c.lerp(pale, smooth(-.62, -.74, x) * .9);
    c.lerp(hoof, smooth(.13, .10, y));
    c.lerp(dark, smooth(.62, .3, y) * .30 * smooth(.09, .16, y));
    c.lerp(dark, smooth(1.26, 1.38, x) * smooth(1.78, 1.86, y) * .6);
    if (y > 1.22 && y < 1.55 && x < .42 && x > -.68 && Math.abs(z) > .05) {                 // 背上的白斑
      const u = x * 9.5, w = Math.atan2(Math.abs(z), y - 1.24) * 4.4, i = Math.floor(u), j = Math.floor(w + (i % 2 ? .5 : 0));
      const du = u - i - .5 + (noise2(i * 3.1, j * 5.7) - .5) * .5, dw = w + (i % 2 ? .5 : 0) - j - .5;
      c.lerp(spot, smooth(.34, .22, Math.hypot(du, dw)) * .95);
    }
    col.push(c.r, c.g, c.b);
    const w = new Array(BONES.length).fill(0);
    for (const [, b, a, q, ra, rb] of PARTS) w[b] = Math.max(w[b], Math.exp(-Math.max(0, capsule(p, a, q, ra, rb)) * 34));
    const top = w.map((k, i) => [k, i]).sort((a, b) => b[0] - a[0]).slice(0, 4), sum = top.reduce((s, t) => s + t[0], 0) || 1;
    for (const t of top) { si.push(t[1]); sw.push(t[0] / sum); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  return g;
}

// 一根由粗到细的弯管
function horn(points, r0, r1) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), seg = 14, ring = 7, g = new THREE.TubeGeometry(curve, seg, 1, ring), p = g.attributes.position;
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), r = lerp(r0, r1, i / seg);
    for (let j = 0; j <= ring; j++) { const k = i * (ring + 1) + j; p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r); }
  }
  return g;
}

export function makeDeer(sparks, glowMap) {
  const root = new THREE.Group(), reveal = { value: 0 };
  // 从星光里慢慢显形
  const dissolve = m => {
    m.onBeforeCompile = s => {
      s.uniforms.uReveal = reveal; s.uniforms.uTime = shared.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = (modelMatrix * vec4(position, 1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float uReveal;
        float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float v3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float a = mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y), b = mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y); return mix(a, b, f.z); }`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat dv = v3(vRest * 13.) * .7 + v3(vRest * 31.) * .3; float cut = uReveal * 1.2 - .1; if (dv > cut) discard;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(2.4, 1.3, .45) * smoothstep(.10, .0, cut - dv) * step(uReveal, .995);');
    };
    return m;
  };

  const bones = BONES.map(([name, , x, y, z]) => { const b = new THREE.Bone(); b.name = name; b.userData = { x, y, z }; return b; });
  BONES.forEach(([, parent, x, y, z], i) => {
    if (parent < 0) { bones[i].position.set(x, y, z); return; }
    const p = BONES[parent]; bones[i].position.set(x - p[2], y - p[3], z - p[4]); bones[parent].add(bones[i]);
  });
  const skin = new THREE.SkinnedMesh(bodyGeometry(), dissolve(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: 0, envMapIntensity: .55, emissive: '#5a3a3c', emissiveIntensity: .22 })));
  skin.add(bones[0]); root.add(skin); root.updateMatrixWorld(true);
  skin.bind(new THREE.Skeleton(bones)); skin.frustumCulled = false;
  const B = Object.fromEntries(bones.map(b => [b.name, b])), onHead = (x, y, z) => [x - .93, y - 2.02, z];

  const gold = dissolve(new THREE.MeshStandardMaterial({ color: '#f0bd62', metalness: .9, roughness: .28, emissive: '#b8641c', emissiveIntensity: .35, envMapIntensity: 1.3 }));
  const furM = dissolve(new THREE.MeshStandardMaterial({ color: '#cf9f78', roughness: .8, emissive: '#5a3a3c', emissiveIntensity: .2 }));
  const inner = dissolve(new THREE.MeshStandardMaterial({ color: '#f3b7ad', roughness: .9, emissive: '#5a2a2c', emissiveIntensity: .2 }));
  const ears = [], tips = [];
  for (const s of [1, -1]) {
    const main = [[.90, 2.15, .06], [.80, 2.36, .17], [.72, 2.60, .31], [.80, 2.84, .40], [.98, 3.00, .40]];
    const tines = [[[.83, 2.30, .14], [.98, 2.38, .19], [1.09, 2.52, .20]], [[.73, 2.58, .30], [.90, 2.66, .37], [1.03, 2.80, .39]], [[.74, 2.68, .34], [.64, 2.82, .43], [.62, 2.98, .46]]];
    for (const [i, line] of [main, ...tines].entries()) {
      B.head.add(new THREE.Mesh(horn(line.map(([x, y, z]) => onHead(x, y, z * s)), i ? .024 : .034, .008), gold));
      const [x, y, z] = line[line.length - 1]; tips.push(onHead(x, y, z * s));
    }
    const ear = new THREE.Group(), a = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), furM), b = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), inner);
    a.scale.set(.042, .068, .150); a.position.z = .13 * s; b.scale.set(.024, .046, .112); b.position.set(.026, -.004, .135 * s);
    ear.add(a, b); ear.position.set(...onHead(.87, 2.13, .09 * s)); ear.rotation.set(-.42 * s, -.25 * s, 0);
    B.head.add(ear); ears.push([ear, s]);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.040, 16, 14), dissolve(new THREE.MeshStandardMaterial({ color: '#150b10', roughness: .08, metalness: .1, envMapIntensity: 1.6 })));
    eye.scale.set(1.1, 1.15, .7); eye.position.set(...onHead(1.085, 2.062, .112 * s)); B.head.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(.011, 8, 6), dissolve(new THREE.MeshBasicMaterial({ color: '#ffffff' })));
    glint.position.set(...onHead(1.103, 2.082, .134 * s)); B.head.add(glint);
  }
  const noseM = dissolve(new THREE.MeshStandardMaterial({ color: '#d3122c', roughness: .22, emissive: '#ff2338', emissiveIntensity: .9 }));
  const nose = new THREE.Mesh(new THREE.SphereGeometry(.050, 16, 12), noseM); nose.position.set(...onHead(1.452, 1.885, 0)); nose.scale.set(.9, .85, 1.05); B.head.add(nose);

  // 红围巾
  const wool = dissolve(new THREE.MeshStandardMaterial({ color: '#b51530', roughness: .85, emissive: '#4a0612', emissiveIntensity: .4 }));
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(.178, .058, 10, 26), wool); wrap.position.set(.15, .23, 0); wrap.rotation.set(Math.PI / 2, -.60, 0); wrap.scale.set(1, .92, 1.25); B.neck.add(wrap);
  const tail = new THREE.Group(); tail.position.set(.20, .17, .165);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(.115, .34, .035, 2, 5, 1), wool); cloth.position.y = -.17; tail.add(cloth);
  const band = new THREE.Mesh(new THREE.BoxGeometry(.119, .035, .040), dissolve(new THREE.MeshStandardMaterial({ color: '#f0c46a', roughness: .6 }))); band.position.y = -.285; tail.add(band);
  tail.rotation.set(-.25, 0, -.25); B.neck.add(tail);

  // 鹿角尖上的小灯
  const lampG = new THREE.BufferGeometry(); lampG.setAttribute('position', new THREE.Float32BufferAttribute([...tips.flat(), ...onHead(1.47, 1.885, 0)], 3));
  lampG.setAttribute('color', new THREE.Float32BufferAttribute([...tips.flatMap(() => [1, .72, .34]), 1, .16, .18], 3));
  const lamps = new THREE.Points(lampG, new THREE.PointsMaterial({ map: glowMap, size: .46, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  lamps.renderOrder = 6; B.head.add(lamps);

  let gait = 0, hop = 0, look = 0, last = null, trot = 0;
  const RAD = 4.0;
  const place = k => { const a = lerp(-.62, .93, k); return [Math.cos(a) * RAD, Math.sin(a) * RAD, a]; };
  return {
    root, hop() { hop = 1; },
    spot: new THREE.Vector3(),
    // k：0 不在，0→0.12 显形，之后绕着花环走出来，1 到位
    update(k, dt, t) {
      reveal.value = smooth(0, .22, k);
      root.visible = k > .001; this.spot.z = reveal.value;
      if (!root.visible) { last = null; lamps.material.opacity = 0; return; }
      const w = clamp((k - .06) / .86), walk = w * w * w * (w * (w * 6 - 15) + 10), [x, z, a] = place(walk);
      const moved = last ? Math.hypot(x - last[0], z - last[1]) : 0; last = [x, z];
      const speed = dt > 0 ? moved / dt : 0; trot = lerp(trot, clamp(speed / 1.1), 1 - Math.exp(-dt * 8)); gait += moved * TAU / 1.25;
      if (hop > 0) hop = Math.max(0, hop - dt * 1.35);
      const h = hop > 0 ? Math.sin(hop * TAU) ** 2 * .42 : 0;
      root.position.set(x, h, z); root.rotation.y = -(a + Math.PI / 2) - .10; this.spot.x = x; this.spot.y = z;
      if (reveal.value < .98 && Math.random() < dt * 60) sparks.emit(3, () => ({ x: x + (Math.random() - .5) * 1.7, y: .2 + Math.random() * 2.7, z: z + (Math.random() - .5) * .9, vy: .3 + Math.random() * .4, life: .9 + Math.random() * .8, size: .07 + Math.random() * .10, g: .05, c: [1, .74, .38] }));

      const breathe = Math.sin(t * 1.7) * .5 + .5, idle = 1 - trot;
      B.body.position.y = 1.22 + Math.abs(Math.sin(gait)) * .030 * trot + breathe * .006; B.body.rotation.z = Math.sin(gait * 2) * .014 * trot + h * .28 * Math.sin(hop * TAU * 2);
      [['fl', .25], ['fr', .75], ['hl', 0], ['hr', .5]].forEach(([n, off], i) => {
        const p = gait + off * TAU, swing = Math.sin(p), lift = Math.max(0, Math.cos(p));
        B[n + 'U'].rotation.z = swing * .42 * trot + (i < 2 ? 1 : -1) * h * 1.1;
        B[n + 'L'].rotation.z = (i < 2 ? -1 : 1) * (lift * .85 * trot + h * 1.6);
      });
      look = lerp(look, smooth(.90, 1, k), 1 - Math.exp(-dt * 2.2));
      const wander = Math.sin(t * .43) * .5 + Math.sin(t * .27 + 2) * .5, peek = smooth(.55, .95, Math.sin(t * .31 + 1.1));
      B.neck.rotation.z = -.10 * trot + Math.sin(gait * 2) * .035 * trot + breathe * .018 * idle + peek * .10 * look;
      B.neck.rotation.y = look * (.34 + wander * .16) * (1 - peek * 1.3); B.head.rotation.y = look * (.36 + wander * .22) * (1 - peek * 1.2);
      B.head.rotation.z = .02 + trot * .06 + peek * .20 * look + Math.sin(t * .9) * .015; B.head.rotation.x = look * Math.sin(t * .37) * .07;
      ears.forEach(([e, s], i) => { const f = Math.pow(Math.max(0, Math.sin(t * .8 + i * 2.1)), 40); e.rotation.x = (-.42 + f * .35) * s; e.rotation.y = (-.25 - f * .5) * s; });
      tail.rotation.x = -.25 + Math.sin(t * 1.5) * .05 + Math.sin(gait * 2) * .16 * trot;
      noseM.emissiveIntensity = .8 + .5 * Math.sin(t * 2.2); lamps.material.opacity = reveal.value * (.72 + .12 * Math.sin(t * 2.2));
    },
  };
}
