// 树下的礼物盒：一个接一个落下来，弹一下，扬起一点雪
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../lib/three/geometries/RoundedBoxGeometry.js';
import { clamp, bounceOut } from './util.js';

const SETS = [
  // 角度，离树的距离，宽，高，深，盒子颜色，丝带颜色
  [1.25, 1.95, .82, .62, .74, '#b3152f', '#f0c46a'],
  [2.05, 2.30, .56, .78, .56, '#f1e3d3', '#b3152f'],
  [.45, 2.25, .62, .46, .62, '#1f6b52', '#f3e6da'],
  [2.85, 2.05, .78, .44, .62, '#6b3a86', '#f0c46a'],
  [3.95, 2.25, .60, .60, .60, '#e0a63e', '#8d1030'],
  [5.05, 2.10, .84, .52, .66, '#28508f', '#f3e6da'],
  [5.75, 2.40, .50, .66, .50, '#c8455e', '#f1e3d3'],
  [1.70, 2.72, .36, .30, .36, '#e0a63e', '#b3152f'],
  [.92, 2.74, .34, .38, .34, '#6b3a86', '#f3e6da'],
];

function bow(mat, s) {
  const g = new THREE.Group();
  const loop = new THREE.TorusGeometry(.13, .036, 8, 20);
  for (const d of [1, -1]) {
    const m = new THREE.Mesh(loop, mat);
    m.scale.set(1.15, .72, 2.1); m.position.set(d * .135, .085, 0); m.rotation.z = d * .42;
    g.add(m);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.20, .012, .075), mat);
    tail.position.set(d * .13, .012, .10); tail.rotation.set(.10, d * -.75, d * -.10);
    g.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(.052, 12, 10), mat);
  knot.position.y = .07; knot.scale.set(1, .85, 1.25);
  g.add(knot);
  g.scale.setScalar(s);
  return g;
}

export function makeGifts(sparks) {
  const group = new THREE.Group();
  const boxes = SETS.map(([a, r, w, h, d, c, rib], i) => {
    const box = new THREE.Group();
    const paper = new THREE.MeshPhysicalMaterial({ color: c, roughness: .42, metalness: .06, clearcoat: .55, clearcoatRoughness: .3, envMapIntensity: .8 });
    const silk = new THREE.MeshStandardMaterial({ color: rib, roughness: .3, metalness: .35, envMapIntensity: 1.1 });
    const put = (g, m, y) => { const q = new THREE.Mesh(g, m); q.position.y = y; box.add(q); return q; };
    const lid = Math.min(.13, h * .24);
    put(new RoundedBoxGeometry(w, h - lid * .5, d, 3, .03), paper, (h - lid * .5) / 2);
    put(new RoundedBoxGeometry(w + .05, lid, d + .05, 3, .028), paper, h - lid / 2);
    const rw = Math.max(.07, w * .13);
    put(new THREE.BoxGeometry(rw, h + .008, d + .016), silk, h / 2); put(new THREE.BoxGeometry(w + .016, h + .008, rw), silk, h / 2);
    put(new THREE.BoxGeometry(rw, lid + .012, d + .066), silk, h - lid / 2); put(new THREE.BoxGeometry(w + .066, lid + .012, rw), silk, h - lid / 2);
    const b = bow(silk, Math.min(1.5, w * 1.75)); b.position.y = h; b.rotation.y = i * 1.3; box.add(b);
    // 盒盖上的薄雪
    box.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    box.rotation.y = -a + Math.PI / 2 + Math.sin(i * 5) * .4;
    box.visible = false;
    group.add(box);
    return { box, a, r, at: i * .085, landed: false, hop: 0 };
  });

  const world = new THREE.Vector3();
  return {
    group,
    hop() { boxes.forEach((b, i) => { b.hop = 1 + i * .06; }); },
    // k 从 0 到 1 走完所有礼物的落下过程
    update(k, dt) {
      for (const b of boxes) {
        const t = clamp((k * 1.55 - b.at) / .62);
        b.box.visible = t > 0;
        if (!t) { b.landed = false; continue; }
        const y = (1 - bounceOut(t)) * 6.5, squash = t > .36 && t < .75 ? Math.sin((t - .36) / .39 * Math.PI) * .10 : 0;
        let hop = 0;
        if (b.hop > 0) { b.hop -= dt * 1.7; const h = clamp(b.hop); hop = Math.sin(h * Math.PI) * .75 * (b.hop < 1 ? 1 : 0); }
        b.box.position.y = y + hop;
        b.box.scale.set(1 + squash * .7, 1 - squash, 1 + squash * .7);
        if (!b.landed && t > .364) {
          b.landed = true;
          b.box.getWorldPosition(world);
          sparks.emit(16, () => {
            const a = Math.random() * 6.283, v = .5 + Math.random() * 1.1;
            return { x: world.x + Math.cos(a) * .25, y: .06, z: world.z + Math.sin(a) * .25, vx: Math.cos(a) * v, vy: .5 + Math.random() * .9, vz: Math.sin(a) * v, life: .7 + Math.random() * .5, size: .10 + Math.random() * .12, g: -2.2, c: [.55, .52, .70] };
          });
        }
      }
    },
  };
}
