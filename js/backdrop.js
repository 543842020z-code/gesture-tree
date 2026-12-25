// 天空、星星、远山、远处的树林、雪地、雪地上的金色花环、落雪
import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, random, noise2, color, shared, LIGHT_GLSL } from './util.js';

const HORIZON = { uHazeDusk: { value: color('#e79a86') }, uHazeNight: { value: color('#3a2c62') } };

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      uTime: shared.uTime, uNight: shared.uNight, uAurora: shared.uAurora, uDisc: { value: new THREE.Vector3(0, .2, -1) },
      uD: { value: ['#f8b48c', '#d9748a', '#7b4a86', '#2c2358'].map(color) },
      uN: { value: ['#4b3370', '#271f57', '#10133a', '#06081c'].map(color) },
    },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = vec4(p.xy, p.w * .99999, p.w); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uNight, uAurora; uniform vec3 uD[4], uN[4], uDisc; varying vec3 vD;
      vec3 ramp(vec3 c[4], float h){
        vec3 a = mix(c[0], c[1], smoothstep(.0, .055, h));
        a = mix(a, c[2], smoothstep(.045, .115, h));
        return mix(a, c[3], smoothstep(.10, .235, h));
      }
      float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(fract(sin(i*91.7)*4375.5), fract(sin((i+1.)*91.7)*4375.5), f); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec4 v = fract(sin(vec4(dot(i, vec2(12.99,78.23)), dot(i + vec2(1.,0.), vec2(12.99,78.23)), dot(i + vec2(0.,1.), vec2(12.99,78.23)), dot(i + vec2(1.,1.), vec2(12.99,78.23)))) * 43758.5); return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y); }
      void main(){
        vec3 d = normalize(vD); float h = d.y;
        vec3 col = mix(ramp(uD, h), ramp(uN, h), uNight);
        float az = atan(d.x, -d.z);
        // 月亮和光晕
        float m = distance(d, normalize(uDisc));
        float disc = smoothstep(.0190, .0178, m);
        vec2 mq = (d.xy - normalize(uDisc).xy) * 95.; float mare = .72 + .28 * smoothstep(.25, .75, n2(mq + 7.) * .65 + n2(mq * 2.3 + 3.) * .35); mare *= 1. - .22 * smoothstep(.008, .019, m);
        col += vec3(1., .86, .78) * (exp(-m * 30.) * .26 + exp(-m * 9.) * mix(.10, .055, uNight));
        col = mix(col, vec3(1.22, 1.06, .92) * mare, disc);
        // 极光，走到最后一步才出现
        if (uAurora > .003) {
          float t = uTime * .07;
          float w1 = .082 + .020 * sin(az * 5. + t * 3.) + .012 * sin(az * 11. - t * 5.);
          float w2 = .125 + .02 * sin(az * 4. - t * 2. + 2.);
          float ray = .28 + 1.15 * n1(az * 95. + sin(t) * 6.) * n1(az * 31. - t * 4.) + .35 * n1(az * 210. + t * 9.) * n1(az * 12. + t * 2.); ray *= .45 + .75 * n1(az * 4.2 + t * 1.3);
          float a1 = smoothstep(w1 - .010, w1 + .004, h) * exp(-max(0., h - w1) * 24.);
          float a2 = smoothstep(w2 - .012, w2 + .004, h) * exp(-max(0., h - w2) * 20.);
          vec3 au = mix(vec3(.05, .80, .46), vec3(.42, .22, .95), smoothstep(w1 + .005, w1 + .085, h)) * a1 + vec3(.60, .16, .62) * a2 * .40;
          col += au * ray * uAurora * .34 * smoothstep(.02, .07, h);
        }
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

export function makeStars(count) {
  const r = random(7), pos = [], dat = [];
  for (let i = 0; i < count; i++) {
    const az = (r() - .5) * 1.7, el = Math.pow(r(), .8) * .5 + .02, R = 95;
    pos.push(Math.sin(az) * Math.cos(el) * R, Math.sin(el) * R, -Math.cos(az) * Math.cos(el) * R);
    dat.push(r() * TAU, Math.pow(r(), 5) * 3.2 + 1.1, r());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aD', new THREE.Float32BufferAttribute(dat, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: shared.uTime, uNight: shared.uNight, uPx: { value: 1 } },
    vertexShader: `attribute vec3 aD; uniform float uTime, uNight, uPx; varying float vA; varying float vT;
      void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = aD.y * uPx;
        float tw = .65 + .35 * sin(uTime * (.6 + aD.z * 1.8) + aD.x); float h = position.y / 95.;
        vA = tw * mix(smoothstep(.10, .24, h) * .55, smoothstep(.03, .10, h), uNight); vT = aD.z; }`,
    fragmentShader: `varying float vA, vT; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .1, d) * vA; gl_FragColor = vec4(mix(vec3(.8,.88,1.), vec3(1.,.86,.72), vT) * a * 1.3, a); }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false; p.renderOrder = -9;
  return p;
}

export function makeHills() {
  const group = new THREE.Group();
  [[-88, 7.4, 19, '#a5678f', '#2b2457', 3], [-70, 4.9, 14, '#7f5490', '#211c49', 9], [-54, 2.7, 10, '#69508c', '#1c1b45', 17]].forEach(([z, top, wide, dusk, night, seed], i) => {
    const n = 160, pos = [], up = [], idx = [];
    for (let k = 0; k <= n; k++) {
      const x = (k / n - .5) * 190;
      const ridge = top * (.45 + .9 * noise2(x / wide + seed, seed)) + noise2(x / 3.1, seed + 4) * top * .10 + noise2(x / 1.1, seed + 8) * top * .035;
      pos.push(x, ridge, z, x, -1.2, z); up.push(1, 0);
      if (k < n) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aUp', new THREE.Float32BufferAttribute(up, 1));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uNight: shared.uNight, uA: { value: color(dusk) }, uB: { value: color(night) }, ...HORIZON },
      vertexShader: `attribute float aUp; varying float vU; varying vec3 vP; void main(){ vU = aUp; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform float uNight; uniform vec3 uA, uB, uHazeDusk, uHazeNight; varying float vU; varying vec3 vP;
        void main(){ vec3 c = mix(uA, uB, uNight), h = mix(uHazeDusk, uHazeNight, uNight);
          float k = clamp(vP.y / ${top.toFixed(1)}, 0., 1.);
          c = mix(h, c, .12 + .8 * smoothstep(-.05, .95, k)); c += h * smoothstep(.86, 1., vU) * .10;
          gl_FragColor = vec4(c, 1.); }`,
    }));
    m.renderOrder = 3 - i * .1; m.frustumCulled = false;
    group.add(m);
  });
  return group;
}

// 远处的树林。贴图是把主树从三个角度、黄昏和深夜各拍一张得到的，所以远近是同一种树
export function makeForest(count, shots) {
  const r = random(23), list = [];
  for (let i = 0; list.length < count && i < 3000; i++) {
    const z = -lerp(8, 50, Math.pow(r(), .7)), x = (r() - .5) * (36 + -z * 1.35);
    const clear = 6.2 + (z + 9) * -.10;
    if (Math.abs(x) < clear && z > -34) continue;
    if (list.some(t => Math.hypot(t.x - x, (t.z - z) * .6) < 1.9)) continue;
    list.push({ x, z, s: lerp(4.4, 8.6, Math.pow(r(), 1.3)) * (z > -15 ? .82 : 1), v: Math.floor(r() * 3), f: r() < .5 ? 1 : -1 });
  }
  list.sort((a, b) => a.z - b.z);
  const base = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(t => [t.x, groundHeight(t.x, t.z) - .12 * t.s / 6, t.z, t.s])), 4));
  g.setAttribute('iV', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(t => [t.v, t.f])), 2));
  g.instanceCount = list.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uNight: shared.uNight, uDusk: { value: shots.dusk }, uDark: { value: shots.night }, uFrame: { value: shots.aspect }, ...HORIZON },
    vertexShader: `attribute vec4 iP; attribute vec2 iV; uniform float uFrame; varying vec2 vUv; varying float vZ, vH;
      void main(){ vUv = vec2((uv.x + iV.x) / 3., uv.y); vH = uv.y; vZ = -iP.z; vec3 p = vec3(position.x * uFrame * iP.w * iV.y, position.y * iP.w, 0.) + iP.xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform sampler2D uDusk, uDark; uniform float uNight; uniform vec3 uHazeDusk, uHazeNight; varying vec2 vUv; varying float vZ, vH;
      void main(){ vec4 a = texture2D(uDusk, vUv), b = texture2D(uDark, vUv); if (a.a < .01) discard;
        vec3 c = mix(a.rgb, b.rgb, uNight) / max(a.a, .02);
        vec3 haze = mix(uHazeDusk * vec3(.62, .55, .74), uHazeNight * .55, uNight);
        c = mix(c * mix(.80, .95, uNight), haze, clamp(.06 + vZ / 74. + (1. - vH) * .16, 0., .88));
        gl_FragColor = vec4(c, smoothstep(.05, .55, a.a)); }`,
  }));
  m.frustumCulled = false; m.renderOrder = -3;
  return m;
}

export function groundHeight(x, z) {
  const d = Math.hypot(x, z), k = smooth(5, 17, d);
  return k * ((noise2(x * .09 + 5, z * .09 + 2) - .42) * 2.6 + (noise2(x * .3, z * .3 + 7) - .5) * .5);
}

// 雪面起伏：红绿两个通道是坡度，蓝色是高低，可以无缝平铺
function noiseTexture() {
  const S = 256, h = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
  const wrap = (x, y, n) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (p, r) => { const s = Math.sin(((p % n + n) % n) * 127.1 + ((r % n + n) % n) * 311.7 + n) * 43758.5453; return s - Math.floor(s); }; return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b); };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = [[6, .5], [13, .28], [29, .14], [61, .08]].reduce((s, [n, k]) => s + wrap(x / S * n, y / S * n, n) * k, 0);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, gx = h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S], gy = h[(y + 1) % S * S + x] - h[(y + S - 1) % S * S + x];
    d.set([128 + clamp(gx * 1100, -127, 127), 128 + clamp(gy * 1100, -127, 127), h[i] * 255, 255], i * 4);
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function makeGround() {
  const rings = 84, seg = 120, pos = [0, 0, 0], idx = [];
  for (let i = 1; i <= rings; i++) {
    const R = Math.pow(i / rings, 2.1) * 62;
    for (let j = 0; j < seg; j++) { const a = j / seg * TAU, x = Math.cos(a) * R, z = Math.sin(a) * R; pos.push(x, groundHeight(x, z), z); }
  }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + (j + 1) % seg, 1 + j);
  for (let i = 1; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = 1 + (i - 1) * seg + j, b = 1 + (i - 1) * seg + (j + 1) % seg;
    idx.push(a, b, a + seg, b, b + seg, a + seg);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const uniforms = { ...shared, uGifts: { value: 0 }, uRing: { value: 0 }, uTrunk: { value: 0 }, uDeer: { value: new THREE.Vector3(0, 0, 0) }, uNoise: { value: noiseTexture() }, ...HORIZON };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: LIGHT_GLSL + /* glsl */`
      uniform float uGrow, uRing, uGifts, uTrunk; uniform vec3 uHazeDusk, uHazeNight, uDeer; varying vec3 vP, vN;
      uniform sampler2D uNoise;
      void main(){
        float r = length(vP.xz), far = length(vP - cameraPosition);
        vec4 nz = texture2D(uNoise, vP.xz * .040), nf = texture2D(uNoise, vP.zx * .13); float b = nz.b * .6 + nf.b * .25;
        vec3 n = normalize(vN + vec3(nz.r - .5 + (nf.r - .5) * .4, 0., nz.g - .5 + (nf.g - .5) * .4) * .20);
        vec3 snow = vec3(.80, .82, .90);
        vec3 c = snow * (ambient(n) * 1.15 + moonlight(n, .35) * .62) * (.94 + b * .10);
        // 树在月光下的影子，和树脚下的暗处
        vec2 s = -normalize(uMoon.xz); float along = dot(vP.xz, s), side = dot(vP.xz, vec2(-s.y, s.x));
        float len = mix(1.6, 7.5, uGrow), w = mix(.18, 2.1, uGrow) * clamp(1.05 - along / len * .8, .12, 1.);
        float shade = smoothstep(w * 1.25, w * .45, abs(side)) * smoothstep(-.6, .4, along) * smoothstep(len * 1.05, len * .55, along);
        c *= 1. - shade * .42 * min(1., uTrunk * 3. + uGrow * 4.);     // 树没长出来就没有影子
        c *= 1. - .50 * uGrow * exp(-r * r / 3.2);
        c *= 1. - .38 * uGifts * exp(-pow((r - 2.25) / .62, 2.));
        vec2 dd = vP.xz - uDeer.xy; c *= 1. - .50 * uDeer.z * exp(-dot(dd, dd) / .34);
        // 彩灯、星星、花环照在雪上的光
        c += snow * vec3(1., .56, .30) * uLights * .34 * exp(-r * r / 13.) * (.9 + .1 * sin(uTime * 1.7));
        c += snow * vec3(1., .74, .42) * uStar * .10 * exp(-r * r / 34.);
        c += snow * vec3(1., .62, .28) * uRing * .16 * exp(-pow((r - 3.7) / .95, 2.));
        // 雪面的细小闪光
        vec2 q = vP.xz * 26.; float sp = hash(floor(q)); vec2 o = fract(q) - .5;
        float tw = sin(uTime * (1. + sp * 2.) + sp * 60. + dot(cameraPosition.xz, vec2(3.)) ) * .5 + .5;
        c += vec3(1., .95, 1.) * step(.985, sp) * smoothstep(.28, .0, length(o)) * tw * smoothstep(22., 8., r) * 1.1;
        vec3 haze = mix(uHazeDusk, uHazeNight, uNight);
        c = mix(c, haze * .92, smoothstep(26., 78., far) * .94);
        gl_FragColor = vec4(c, 1.);
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = 2;
  return m;
}

// 雪地上的金色花环，像一只音乐盒的底盘
function ringTexture() {
  const S = 2048, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), u = S / 2 / 4.2;
  g.translate(S / 2, S / 2); g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
  const circle = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r * u, 0, TAU); g.stroke(); };
  const around = (n, off, fn) => { for (let i = 0; i < n; i++) { g.save(); g.rotate((i + off) / n * TAU); fn(i); g.restore(); } };
  const star = (r, x, rot = 0) => { g.save(); g.translate(x * u, 0); g.rotate(rot); g.beginPath(); for (let k = 0; k < 8; k++) { const q = (k % 2 ? .28 : 1) * r * u, a = k / 8 * TAU; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); g.restore(); };
  circle(4.07, 15); circle(3.93, 6); circle(3.30, 9); circle(3.20, 5);
  around(120, 0, i => { g.lineWidth = i % 10 ? 5 : 11; g.beginPath(); g.moveTo(3.97 * u, 0); g.lineTo((i % 10 ? 4.03 : 4.05) * u, 0); g.stroke(); });
  around(12, 0, () => {                       // 雪花
    g.save(); g.translate(3.62 * u, 0); g.lineWidth = 9;
    for (let k = 0; k < 6; k++) {
      g.rotate(TAU / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(.235 * u, 0);
      for (const [a, b] of [[.10, .075], [.165, .055]]) { g.moveTo((a + b) * u, b * u); g.lineTo(a * u, 0); g.lineTo((a + b) * u, -b * u); }
      g.stroke();
    }
    g.restore();
  });
  around(12, .5, () => {                      // 松枝
    g.save(); g.translate(3.62 * u, 0); g.rotate(Math.PI / 2); g.lineWidth = 8; g.beginPath(); g.moveTo(-.42 * u, 0); g.quadraticCurveTo(0, -.10 * u, .42 * u, 0); g.stroke();
    g.lineWidth = 7;
    for (let k = -5; k <= 5; k++) { const x = k * .075 * u, y = -.05 * u * (1 - (k / 5.6) ** 2); g.beginPath(); g.moveTo(x + .075 * u, y - .105 * u); g.lineTo(x, y); g.lineTo(x + .075 * u, y + .105 * u); g.stroke(); }
    g.restore();
  });
  around(24, .5, () => { g.beginPath(); g.arc(3.80 * u, 0, 10, 0, TAU); g.fill(); g.beginPath(); g.arc(3.43 * u, 0, 10, 0, TAU); g.fill(); });
  g.lineWidth = 7;                            // 内圈的花边
  around(36, 0, () => { g.beginPath(); g.arc(3.20 * u, 0, .275 * u, Math.PI * .5, Math.PI * 1.5); g.stroke(); });
  around(36, .5, () => { g.beginPath(); g.arc(3.03 * u, 0, 10, 0, TAU); g.fill(); });
  circle(2.72, 6);
  around(12, 0, i => star(i % 3 ? .13 : .22, 2.46));
  around(48, .5, i => { g.lineWidth = 5; g.beginPath(); g.moveTo(2.60 * u, 0); g.lineTo(2.68 * u, 0); g.stroke(); });
  circle(1.92, 7); circle(1.84, 4);
  around(60, 0, i => { g.lineWidth = 5; g.beginPath(); g.moveTo(1.84 * u, 0); g.lineTo((i % 5 ? 1.74 : 1.6) * u, 0); g.stroke(); });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 16;
  return t;
}

export function makeRing() {
  const uniforms = { uTime: shared.uTime, uNight: shared.uNight, uMap: { value: ringTexture() }, uRing: { value: 0 }, uPulse: { value: 0 } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 8.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uTime, uRing, uPulse, uNight; varying vec2 vUv;
      void main(){ vec2 p = vUv * 2. - 1.; float a = atan(p.x, -p.y) / 6.28318 + .5, r = length(p);
        float on = smoothstep(a - .02, a + .02, uRing * 1.06 - .02);
        float line = texture2D(uMap, vUv).a;
        float head = exp(-abs(a - uRing) * 26.) * step(uRing, .995) * step(.004, uRing);
        float run = pow(.5 + .5 * cos((a - uTime * .045) * 6.28318 * 2.), 14.);
        float k = line * on * (.72 + run * .7 + head * 3. + uPulse * 1.2);
        vec3 c = mix(vec3(1.55, .70, .17), vec3(1.7, .98, .42), run) * (min(k, 2.4) * .85 + .35);
        float ghost = line * .13;
        gl_FragColor = vec4(mix(vec3(.9, .8, .95) * .6, c, clamp(on, 0., 1.)), max(ghost, clamp(k, 0., 1.))); }`,
  }));
  m.position.y = .02; m.renderOrder = -2;
  return m;
}

export function makeSnow(count) {
  const r = random(77), a = [], b = [];
  for (let i = 0; i < count; i++) { a.push((r() - .5) * 26, r() * 15, (r() - .5) * 26 + 3); b.push(r() * TAU, .5 + r() * .9, .6 + Math.pow(r(), 3) * 2.2, i / count); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
  g.setAttribute('aD', new THREE.Float32BufferAttribute(b, 4));
  const uniforms = { uTime: { value: 0 }, uFall: { value: .15 }, uScale: { value: 600 }, uNight: shared.uNight, uWind: { value: 0 } };
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aD; uniform float uTime, uFall, uScale, uWind; varying float vA;
      void main(){ vec3 p = position; float v = aD.y * 1.05;
        p.y = mod(p.y - uTime * v, 15.) - .1;
        p.x = mod(p.x + sin(uTime * .5 * aD.y + aD.x) * .7 + uWind + 13., 26.) - 13.; p.z += cos(uTime * .37 + aD.x * 2.) * .5;
        vec4 m = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m;
        float px = .046 * aD.z * uScale / -m.z; gl_PointSize = max(px, 1.6);
        float near = smoothstep(4., 9., -m.z);
        vA = smoothstep(aD.w - .04, aD.w + .04, uFall * 1.08) * near * min(1., px / 1.6) * smoothstep(-.1, .5, p.y) * smoothstep(14.9, 13., p.y) * mix(.95, .5, clamp(px / 26., 0., 1.)); }`,
    fragmentShader: `uniform float uNight; varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .25, d) * vA; if (a < .01) discard; gl_FragColor = vec4(mix(vec3(1., .93, .96), vec3(.78, .86, 1.05), uNight) * .95, a * .9); }`,
  }));
  p.frustumCulled = false; p.renderOrder = 8;
  return p;
}
