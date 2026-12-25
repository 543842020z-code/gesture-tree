import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
export const backOut = k => { k = clamp(k) - 1; return 1 + 2.4 * k * k * k + 1.4 * k * k; };
export const bounceOut = k => {
  const n = 7.5625, d = 2.75;
  if (k < 1 / d) return n * k * k;
  if (k < 2 / d) return n * (k -= 1.5 / d) * k + .75;
  if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + .9375;
  return n * (k -= 2.625 / d) * k + .984375;
};

export function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), a), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), a), b);
}

export const color = hex => new THREE.Color(hex);

// 所有自写着色器共用的天色和光。uNight 从黄昏 0 走到深夜 1
export const shared = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uLights: { value: 0 },
  uStar: { value: 0 },
  uGrow: { value: 0 },
  uPack: { value: .35 },
  uAurora: { value: 0 },
  uMoon: { value: new THREE.Vector3(.5, .35, .6).normalize() },
};

export const LIGHT_GLSL = /* glsl */`
  uniform float uTime, uNight, uLights, uStar, uPack;
  uniform vec3 uMoon;
  const vec3 MOON_DUSK = vec3(.92, .52, .54), MOON_NIGHT = vec3(.120, .185, .43);
  const vec3 SKY_DUSK = vec3(.20, .145, .31), SKY_NIGHT = vec3(.020, .030, .098);
  const vec3 BOUNCE_DUSK = vec3(.30, .17, .21), BOUNCE_NIGHT = vec3(.022, .022, .058);
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec3 ambient(vec3 n){
    float up = n.y * .5 + .5;
    return mix(mix(BOUNCE_DUSK, SKY_DUSK, up), mix(BOUNCE_NIGHT, SKY_NIGHT, up), uNight);
  }
  vec3 moonlight(vec3 n, float wrap){
    float d = clamp((dot(n, uMoon) + wrap) / (1. + wrap), 0., 1.);
    return mix(MOON_DUSK, MOON_NIGHT, uNight) * d * d * 1.25;
  }
`;

export function glowTexture(size = 128, power = 2.2) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (let i = 0; i <= 12; i++) grad.addColorStop(i / 12, `rgba(255,255,255,${Math.pow(1 - i / 12, power)})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

// 火花：打响指、星星落定、礼物落地、小鹿现身都用它
export class Sparks {
  constructor(max = 900) {
    this.max = max; this.live = [];
    const g = this.geometry = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.uScale = { value: 600 };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uScale: this.uScale },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uScale; varying vec3 vC;
        void main(){ vC = aColor; vec4 m = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * m; gl_PointSize = aSize * uScale / -m.z; }`,
      fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = pow(max(0., 1. - d), 2.4); gl_FragColor = vec4(vC * a * 2.2, a); }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
  }

  emit(n, make) {
    for (let i = 0; i < n && this.live.length < this.max; i++) {
      const p = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: .12, g: -.6, drag: 1.2, c: [1, .8, .45], age: 0, ...make(i, n) };
      this.live.push(p);
    }
  }

  burst(n, x, y, z, speed, opts = {}) {
    this.emit(n, () => {
      const a = Math.random() * TAU, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), v = speed * (.35 + Math.random() * .8);
      return { x, y, z, vx: Math.cos(a) * r * v, vy: u * v + (opts.up || 0), vz: Math.sin(a) * r * v, life: .6 + Math.random() * .9, size: .05 + Math.random() * .12, ...opts.each?.() };
    });
  }

  update(dt) {
    const L = this.live;
    for (let i = L.length - 1; i >= 0; i--) { L[i].age += dt; if (L[i].age >= L[i].life) { L[i] = L[L.length - 1]; L.pop(); } }
    L.forEach((p, i) => {
      const f = Math.exp(-p.drag * dt);
      p.vx *= f; p.vz *= f; p.vy = p.vy * f + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = p.age / p.life, a = Math.min(1, k * 8) * (1 - k) * (1 - k);
      this.pos.set([p.x, p.y, p.z], i * 3);
      this.col.set([p.c[0] * a, p.c[1] * a, p.c[2] * a], i * 3);
      this.size[i] = p.size * (1.1 - k * .5);
    });
    this.geometry.setDrawRange(0, L.length);
    if (L.length || this.dirty) for (const n of ['position', 'aColor', 'aSize']) this.geometry.attributes[n].needsUpdate = true;
    this.dirty = L.length > 0;
  }
}
