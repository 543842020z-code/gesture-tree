// 圣诞树：树干、松枝、积雪、彩球、彩灯、树顶的星星
import * as THREE from 'three';
import { TAU, clamp, lerp, smooth, backOut, random, noise2, color, shared, LIGHT_GLSL, glowTexture } from './util.js';

export const FOOT = 1.12, TOP = 6.75;
export const radiusAt = y => 2.42 * Math.pow(clamp(1 - (y - FOOT) / (TOP - FOOT + .15)), .90) + .07;
const birthAt = y => clamp((y - FOOT) / (TOP - FOOT)) * .74;
export const bornAt = (y, grow) => clamp((grow * 1.04 - birthAt(y)) / .28);

const BULBS = ['#ffb14a', '#ff3358', '#ffb14a', '#1fdc8c', '#ffb14a', '#3f93ff', '#ffb14a', '#ff6a1f', '#a562ff'].map(color);

// 一小枝松针：主茎加两对侧枝，每根针是一个细长三角形
function sprigGeometry(dense) {
  const r = random(3), pos = [], nor = [], tip = [];
  const stem = (ox, oy, oz, dx, dz, len, n, per, needle) => {
    for (let i = 0; i < n; i++) {
      const s = (i + r() * .6) / n, L = needle * (1 - s * .45) * (.8 + r() * .35);
      const bx = ox + dx * len * s, by = oy + Math.sin(s * 2.4) * .03, bz = oz + dz * len * s;
      for (let k = 0; k < per; k++) {
        const a = -.35 + (k + r() * .8) / per * (Math.PI + .7);
        const rx = Math.cos(a), ry = Math.sin(a) * .8, lean = .62 + s * .5;
        let nx = rx * dz + dx * lean, ny = ry, nz = -rx * dx + dz * lean;
        const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
        const wx = dx * .026, wz = dz * .026;
        pos.push(bx - wx, by, bz - wz, bx + wx, by, bz + wz, bx + nx * L, by + ny * L, bz + nz * L);
        const ux = rx * dz, uz = -rx * dx;
        for (let q = 0; q < 3; q++) nor.push(ux, ry + .15, uz);
        tip.push(s * .35, s * .35, .65 + s * .35);
      }
    }
  };
  stem(0, 0, 0, 0, 1, 1, dense ? 13 : 10, 3, .265);
  for (const [at, len] of [[.18, .50], [.46, .40]]) for (const side of [1, -1]) {
    const a = .72; stem(0, 0, at, Math.sin(a) * side, Math.cos(a), len, dense ? 6 : 5, 2, .215);
  }
  // 把针叶隔一根挑一根排到前面：需要省力时只画前一半，枝条的样子还在
  const mix = (a, size) => { const out = [], one = size * 3, n = a.length / one; for (const odd of [0, 1]) for (let i = odd; i < n; i += 2) out.push(...a.slice(i * one, i * one + one)); return out; };
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(mix(pos, 3), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(mix(nor, 3), 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(mix(tip, 1), 1));
  return g;
}

function layout(step) {
  const r = random(11), sprigs = [], clumps = [];
  const rows = 25, q = new THREE.Quaternion(), M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const add = (x, y, z, dx, dy, dz, scale, out) => {
    Z.set(dx, dy, dz).normalize(); Y.set((r() - .5) * .5, 1, (r() - .5) * .5); X.crossVectors(Y, Z).normalize(); Y.crossVectors(Z, X);
    q.setFromRotationMatrix(M.makeBasis(X, Y, Z));
    sprigs.push({ x, y, z, q: q.toArray(), scale, hue: r(), out, phase: r(), birth: birthAt(y) + r() * .02 });
  };
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1), y0 = lerp(FOOT + .10, TOP - .30, Math.pow(t, .96)), n = Math.round(lerp(12, 8, Math.pow(t, .8)));
    const tier = [1.05, .97, .86][i % 3];
    for (let j = 0; j < n; j++) {
      const a = (j + (r() - .5) * .45) / n * TAU + i * 2.399, L = radiusAt(y0) * tier * (.92 + r() * .16);
      const rise = lerp(.10, .58, Math.pow(t, 1.3)) + (r() - .5) * .16, sag = lerp(.235, .20, t);
      const cx = Math.cos(a), cz = Math.sin(a), yAt = s => y0 + L * (rise * s - sag * s * s);
      for (let s = clamp(.24 / L, .10, .40); s < .97; s += step / L * lerp(1, .8, t)) {
        const slope = rise - 2 * sag * s, size = lerp(.72, .50, s) * lerp(1, .72, t);
        for (const side of [1, -1]) {
          const b = a + side * (.62 + r() * .3);
          add(cx * L * s, yAt(s) + (r() - .5) * .05, cz * L * s, Math.cos(b), slope - .06 + (r() - .5) * .2, Math.sin(b), size * (.85 + r() * .3), s);
        }
        if (s > .40 && r() < .30) clumps.push({ x: cx * L * s, y: yAt(s) + .045, z: cz * L * s, a, w: lerp(.27, .18, s) * lerp(1, .60, t) * (.7 + r() * .6), birth: birthAt(y0), seed: r() });
      }
      add(cx * L * .9, yAt(.9), cz * L * .9, cx, rise - 1.8 * sag, cz, lerp(.62, .42, t), 1);
    }
  }
  for (let k = 0; k < 14; k++) {              // 树尖
    const a = k * 2.399, y = TOP - .45 + k * .034;
    add(Math.cos(a) * .03, y, Math.sin(a) * .03, Math.cos(a) * .55, 1.15, Math.sin(a) * .55, .34 - k * .010, .8);
  }
  for (let i = sprigs.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [sprigs[i], sprigs[j]] = [sprigs[j], sprigs[i]]; }   // 打乱顺序，少画几根时各处一样稀
  return { sprigs, clumps };
}

function garland(count) {
  const r = random(31), list = [], turns = 8.2;
  // 按弧长均匀分布，不然树尖会挤成一团
  const N = 1600, acc = [0], pts = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, y = lerp(FOOT + .10, TOP - .30, 1 - Math.pow(1 - u, 1.55)), a = -u * turns * TAU + 1.2, R = radiusAt(y) * 1.0 + .07;
    pts.push([Math.cos(a) * R, y - .10 * Math.abs(Math.sin(a * 3.5)), Math.sin(a) * R]);
    if (i) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  }
  let k = 0;
  for (let i = 0; i < count; i++) {
    const want = (i + .5) / count * acc[N];
    while (acc[k] < want) k++;
    const p = pts[k];
    list.push({ x: p[0], y: p[1] - .05, z: p[2], u: (i + .5) / count, c: BULBS[i % BULBS.length], phase: r() * TAU });
  }
  return { bulbs: list, path: pts.filter((_, i) => i % 3 === 0).map(p => new THREE.Vector3(...p)) };
}

const GROW_GLSL = /* glsl */`
  uniform float uGrow;
  float born(float b){ return clamp((uGrow * 1.04 - b) / .28, 0., 1.); }
  float pop(float k){ k -= 1.; return 1. + 2.4 * k*k*k + 1.4 * k*k; }
  vec3 turn(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;

export function makeTree({ dense, bulbs: bulbCount }) {
  const group = new THREE.Group(), out = { group };
  const { sprigs, clumps } = layout(dense ? .225 : .28);
  const { bulbs, path } = garland(bulbCount);

  // 每根枝条被最近的几只灯照亮的颜色，提前算好
  const glowOf = p => {
    let R = 0, G = 0, B = 0, u = 1, best = 9;
    for (const b of bulbs) {
      const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2 + (b.z - p.z) ** 2;
      if (d > .8) continue;
      const k = Math.exp(-d * 5.5); R += b.c.r * k; G += b.c.g * k; B += b.c.b * k;
      if (d < best) { best = d; u = b.u; }
    }
    return [R, G, B, u];
  };

  { // 松枝
    const g = sprigGeometry(dense), n = sprigs.length;
    const put = (name, size, fn) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(sprigs.flatMap(fn)), size));
    put('iPos', 4, s => [s.x, s.y, s.z, s.birth]);
    put('iQuat', 4, s => s.q);
    put('iMix', 4, s => [s.scale, s.hue, s.out, s.phase]);
    put('iGlow', 4, s => glowOf(s));
    g.instanceCount = n;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...shared, uFat: { value: 1 } },
      vertexShader: LIGHT_GLSL + GROW_GLSL + /* glsl */`
        uniform float uFat; attribute float aTip; attribute vec4 iPos, iQuat, iMix, iGlow; varying vec3 vC;
        void main(){
          float k = born(iPos.w), s = pop(k) * step(.001, k);
          vec3 n = normalize(turn(iQuat, normal));
          vec3 p = turn(iQuat, position * iMix.x * s * uFat);
          float sway = sin(uTime * 1.1 + iMix.w * 6.28 + iPos.y * 1.3) * .012 * aTip;
          vec3 at = iPos.xyz; at.xz *= mix(.12, 1., k * k * (3. - 2. * k));
          vec4 w = modelMatrix * vec4(at + p + vec3(sway, sway * .5, 0.), 1.);
          vec3 wn = normalize(mat3(modelMatrix) * (n + normalize(vec3(iPos.x, .9, iPos.z) + 1e-4) * .55));
          float depth = smoothstep(.05, .95, iMix.z) * mix(.55, 1., aTip);
          vec3 leaf = mix(vec3(.006, .050, .030), mix(vec3(.022, .205, .090), vec3(.060, .225, .062), iMix.y), aTip * .85 + .15);
          float cap = smoothstep(.60, 1.04, normalize(mat3(modelMatrix) * n).y * .72 + iMix.w * .46 + aTip * .10 - .16) * smoothstep(.2, .9, iMix.z);
          vec3 alb = mix(leaf, vec3(.80, .85, .94), clamp(cap * uPack * 1.2, 0., .9));
          vec3 c = alb * (ambient(wn) * mix(.35, 1.25, depth) + moonlight(wn, .25) * mix(.15, 1.45, depth));
          c += leaf * mix(vec3(1., .5, .5), vec3(.3, .5, 1.), uNight) * pow(max(0., dot(wn, uMoon)), 3.) * aTip * 1.1 * depth;
          float on = smoothstep(iGlow.w - .004, iGlow.w + .012, uLights);
          float breathe = .86 + .14 * sin(uTime * 1.6 + iGlow.w * 40.);
          c += (alb * .34 + leaf * 1.1 + vec3(.003)) * iGlow.rgb * on * breathe * .56;
          float ds = distance(at, vec3(0., 7.1, 0.));
          c += (alb * .5 + leaf + .006) * vec3(1., .70, .34) * uStar * .95 * exp(-ds * ds * .60);
          vC = c;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    }));
    mesh.frustumCulled = false;
    group.add(mesh);
    out.sprigCount = n;
    // k 是要画的松针比例，画得少的时候每根枝条放大一点补上空隙
    out.lod = k => { const s = Math.sqrt(k); g.instanceCount = Math.round(n * s); g.setDrawRange(0, 3 * Math.round(g.attributes.position.count / 3 * s)); mesh.material.uniforms.uFat.value = 1 + (1 - k) * .3; out.lodNow = k; };
    out.lodNow = 1;
  }

  { // 压在枝条上的雪团
    const base = new THREE.IcosahedronGeometry(1, 1), p = base.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (noise2(x * 2.2 + 4, z * 2.2 + y) - .5) * .85; p.setXYZ(i, x * k, y > 0 ? y * k : y * .35, z * k); }
    base.computeVertexNormals();
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal);
    const put = (name, size, fn) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(clumps.flatMap(fn)), size));
    put('iPos', 4, s => [s.x, s.y, s.z, s.birth]);
    put('iMix', 4, s => [s.w, Math.cos(-s.a), Math.sin(-s.a), s.seed]);
    put('iGlow', 4, s => glowOf(s));
    g.instanceCount = clumps.length;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...shared },
      vertexShader: LIGHT_GLSL + GROW_GLSL + /* glsl */`
        attribute vec4 iPos, iMix, iGlow; varying vec3 vC;
        void main(){
          float k = born(iPos.w + .10), heap = smoothstep(iMix.w * .75, iMix.w * .75 + .35, uPack + .12);
          vec3 q = position * vec3(1.35, .34 * (.6 + uPack * .6), .80) * iMix.x * smoothstep(0., 1., k) * heap, n = normal;
          q.xz = vec2(q.x * iMix.y + q.z * iMix.z, -q.x * iMix.z + q.z * iMix.y); n.xz = vec2(n.x * iMix.y + n.z * iMix.z, -n.x * iMix.z + n.z * iMix.y);
          vec3 at = iPos.xyz; at.xz *= mix(.12, 1., k);
          vec3 wn = normalize(mat3(modelMatrix) * n);
          vec3 snow = vec3(.84, .88, .97);
          vec3 c = snow * (ambient(wn) * 1.05 + moonlight(wn, .3) * .85);
          float on = smoothstep(iGlow.w - .004, iGlow.w + .012, uLights);
          c += snow * iGlow.rgb * on * .105;
          c += snow * vec3(1., .72, .36) * uStar * .34 * exp(-pow(distance(at, vec3(0., 7.1, 0.)), 2.) * .5);
          vC = c;
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(at + q, 1.);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    }));
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  { // 树干和小枝桠，树心用暗色挡住背景
    const g = new THREE.CylinderGeometry(.045, .23, 1, 16, 30).translate(0, .5, 0), p = g.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), flare = 1 + Math.exp(-y * 26) * .9 * (.75 + .25 * Math.cos(a * 5)), k = flare * (1 + (noise2(a * 3 + 9, y * 38) - .5) * .22);
      p.setXYZ(i, x * k, y, z * k);
      const v = .55 + noise2(a * 5, y * 60) * .7; col.push(.150 * v, .078 * v, .056 * v);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 });
    const trunk = out.trunk = new THREE.Mesh(g, wood);
    group.add(trunk);
    const twigG = new THREE.CylinderGeometry(.008, .026, 1, 6).translate(0, .5, 0), twigM = new THREE.MeshStandardMaterial({ color: '#5a3527', roughness: .9 });
    out.twigs = [[1.15, .3, .52, 1.0], [1.45, 2.5, .46, .95], [1.62, 4.4, .42, .9], [1.85, 1.3, .34, .85], [1.98, 3.5, .30, .8], [2.14, 5.4, .24, .7], [1.05, 5.3, .48, 1.05]].map(([y, a, l, tilt]) => {
      const m = new THREE.Mesh(twigG, twigM), pivot = new THREE.Group();
      pivot.position.y = y; pivot.rotation.y = a; m.rotation.z = -tilt; m.userData = { y, l };
      pivot.add(m); group.add(pivot);
      const fork = new THREE.Mesh(twigG, twigM); fork.scale.set(.7, .42, .7); fork.position.y = .55; fork.rotation.z = .7; m.add(fork);
      return m;
    });
    const core = out.core = new THREE.Mesh(new THREE.ConeGeometry(1.15, TOP - FOOT - 1.5, 18, 1).translate(0, (TOP - FOOT - 1.5) / 2, 0), new THREE.MeshBasicMaterial({ color: '#071a12' }));
    core.position.y = FOOT + .28;
    group.add(core);
  }

  { // 彩球
    const r = random(5), list = [], tones = ['#c4122f', '#e8a93c', '#f3e6da', '#c4122f', '#8d1030', '#e8a93c'];
    for (let i = 0; i < 46; i++) {
      const t = (i + .5) / 46, y = lerp(FOOT + .10, TOP - 1.15, 1 - Math.pow(1 - t, 1.45)), a = i * 2.399 + .7;
      list.push({ y, a, R: radiusAt(y) * .93 + .03, s: lerp(.160, .092, t) * (.85 + r() * .35), c: tones[i % 6], birth: birthAt(y) + .16 });
    }
    const mat = new THREE.MeshPhysicalMaterial({ metalness: .72, roughness: .16, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.5 });
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 13), mat, list.length);
    const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(.24, .28, .26, 10), new THREE.MeshStandardMaterial({ color: '#e3b45c', metalness: 1, roughness: .3 }), list.length);
    list.forEach((b, i) => balls.setColorAt(i, color(b.c)));
    balls.frustumCulled = caps.frustumCulled = false;
    group.add(balls, caps);
    const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
    let last = -1;
    out.updateBalls = grow => {
      if (grow === last) return;
      last = grow;
      list.forEach((b, i) => {
        const k = clamp((grow * 1.04 - b.birth) / .16), s = Math.max(1e-4, backOut(k) * b.s * (k > 0 ? 1 : 0));
        P.set(Math.cos(b.a) * b.R, b.y - b.s * .8, Math.sin(b.a) * b.R); S.setScalar(s);
        balls.setMatrixAt(i, M.compose(P, Q, S)); P.y += s * 1.06; caps.setMatrixAt(i, M.compose(P, Q, S));
      });
      balls.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = true;
    };
  }

  { // 彩灯：电线、灯泡、光晕
    const curve = new THREE.CatmullRomCurve3(path), seg = dense ? 900 : 560;
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, .0085, 4), new THREE.MeshBasicMaterial({ color: '#0b1f18' }));
    wire.frustumCulled = false;
    const full = wire.geometry.index.count, per = full / seg;
    const g = new THREE.InstancedBufferGeometry(), base = new THREE.SphereGeometry(.043, 10, 8);
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal);
    const pack = fn => new THREE.InstancedBufferAttribute(new Float32Array(bulbs.flatMap(fn)), 4);
    const iA = pack(b => [b.x, b.y, b.z, b.u]), iB = pack(b => [b.c.r, b.c.g, b.c.b, b.phase]);
    g.setAttribute('iA', iA); g.setAttribute('iB', iB); g.instanceCount = bulbs.length;
    const uniforms = { ...shared, uScale: { value: 600 }, uWave: { value: 0 }, uMap: { value: glowTexture(128, 2.6) } };
    const TW = /* glsl */`uniform float uTime, uLights, uWave; float lit(float u, float ph){
      float on = smoothstep(u - .002, u + .010, uLights), flash = exp(-abs(uLights - u) * 60.) * step(uLights, .998) * on;
      float tw = .78 + .22 * sin(uTime * 2.1 + ph) + .35 * pow(max(0., sin(uTime * .9 + ph * 3.)), 18.);
      float wave = uWave * pow(max(0., cos((u * 5. - uTime * 1.6) * 6.28318)), 6.) * 1.4;
      return on * (tw * mix(1., .45, uWave) + wave + flash * 2.5); }`;
    const lamps = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms,
      vertexShader: TW + `attribute vec4 iA, iB; varying vec3 vC; void main(){ float l = lit(iA.w, iB.w); vec3 n = normalize(normalMatrix * normal);
        float show = smoothstep(iA.w - .004, iA.w + .006, uLights);
        vC = mix(iB.rgb * .10, mix(iB.rgb, vec3(1., .96, .9), .04 + .30 * pow(max(0., n.z), 2.)) * 1.75, min(1., l)) + iB.rgb * max(0., l - 1.) * 1.4; vec3 s = vec3(1., 1.45, 1.) * show;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * s + iA.xyz, 1.); }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    }));
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flatMap(b => { const k = 1 + .05 / Math.hypot(b.x, b.z); return [b.x * k, b.y, b.z * k]; }), 3));
    hg.setAttribute('iA', new THREE.Float32BufferAttribute(iA.array, 4)); hg.setAttribute('iB', new THREE.Float32BufferAttribute(iB.array, 4));
    const halo = new THREE.Points(hg, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: TW + `attribute vec4 iA, iB; uniform float uScale; varying vec3 vC; void main(){ float l = lit(iA.w, iB.w); vC = iB.rgb * l; vec4 m = modelViewMatrix * vec4(position, 1.); m.z += .12; gl_Position = projectionMatrix * m; gl_PointSize = (.44 + .16 * l) * uScale / -m.z * step(.01, l); }`,
      fragmentShader: `uniform sampler2D uMap; varying vec3 vC; void main(){ float a = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(vC * a * .46, a); }`,
    }));
    lamps.frustumCulled = halo.frustumCulled = false; halo.renderOrder = 5;
    group.add(wire, lamps, halo);
    out.lightUniforms = uniforms;
    out.updateWire = v => wire.geometry.setDrawRange(0, Math.floor(seg * clamp(v)) * per);
    out.bulbs = bulbs;
  }

  // 单拍松枝和积雪，给远处的树林当贴图
  out.shoot = renderer => {
    const W = 384, H = 768, aspect = .72, tall = TOP + .25, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-tall * aspect / 2, tall * aspect / 2, tall, 0, .1, 40), keep = {};
    cam.position.z = 20;
    for (const k of ['uGrow', 'uLights', 'uStar', 'uNight', 'uPack']) keep[k] = shared[k].value;
    shared.uGrow.value = 1; shared.uLights.value = shared.uStar.value = 0; shared.uPack.value = .95;
    const parts = group.children.slice(0, 2), stub = new THREE.Mesh(new THREE.CylinderGeometry(.10, .22, 2.4, 10).translate(0, 1.2, 0), new THREE.MeshBasicMaterial({ color: '#1c1018' }));
    const holder = new THREE.Group(); scene.add(holder); holder.add(...parts, stub);
    const shot = night => {
      shared.uNight.value = night;
      const rt = new THREE.WebGLRenderTarget(W * 3, H, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
      renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear();
      const auto = renderer.autoClear; renderer.autoClear = false;
      for (let i = 0; i < 3; i++) { holder.rotation.y = i * 2.1 + .4; rt.viewport.set(W * i, 0, W, H); rt.scissor.set(W * i, 0, W, H); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(scene, cam); }
      renderer.autoClear = auto; renderer.setRenderTarget(null);
      return rt.texture;
    };
    const dusk = shot(0), night = shot(1);
    group.add(...parts);
    for (const k in keep) shared[k].value = keep[k];
    return { dusk, night, aspect };
  };

  out.star = makeStar();
  group.add(out.star.group);

  // 树干先冒出来，再随着长高往上伸
  out.update = (trunk, grow) => {
    const h = lerp(0, 2.35, trunk) + (TOP - 2.45) * smooth(0, .92, grow) * trunk;
    out.trunk.visible = h > .02;
    out.trunk.scale.set(lerp(.35, .62, trunk) + .38 * grow, Math.max(h, .001), lerp(.35, .62, trunk) + .38 * grow);
    for (const m of out.twigs) {
      const k = clamp((h - m.userData.y - .1) / .5) * (1 - smooth(.25, .5, grow));
      m.visible = k > .01; m.scale.set(k, m.userData.l * k, k);
    }
    const c = smooth(.12, .95, grow);
    out.core.visible = c > .01; out.core.scale.set(c, Math.max(c, .001), c);
    out.updateBalls(grow);
  };
  return out;
}

function makeStar() {
  const group = new THREE.Group(), body = new THREE.Group();
  group.position.y = TOP + .44;
  const pts = [], R = .44, r = .185, d = .13;
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, q = i % 2 ? r : R; pts.push([Math.cos(a) * q, Math.sin(a) * q, 0]); }
  const pos = [];
  for (let i = 0; i < 10; i++) { const a = pts[i], b = pts[(i + 1) % 10]; pos.push(...a, ...b, 0, 0, d, ...b, ...a, 0, 0, -d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: '#ffc44d', metalness: .85, roughness: .24, emissive: '#ff9a2e', emissiveIntensity: .7, flatShading: true });
  body.add(new THREE.Mesh(g, mat));
  const u = { uTime: shared.uTime, uOn: { value: 0 }, uFlash: { value: 0 } };
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; vec4 c = modelViewMatrix * vec4(0.,0.,0.,1.); float s = length(modelMatrix[0].xyz); gl_Position = projectionMatrix * (c + vec4(position.xy * s, .3, 0.)); }`,
    fragmentShader: `uniform float uTime, uOn, uFlash; varying vec2 vP;
      float ray(vec2 p, float a, float len){ vec2 d = vec2(cos(a), sin(a)); float x = abs(dot(p, d)), y = abs(dot(p, vec2(-d.y, d.x))); return exp(-y * 46. * (1. + x)) * exp(-x * len); }
      void main(){ float r = length(vP), e = 1. - smoothstep(1.9, 2.55, r); float t = uTime;
        float k = exp(-r * 5.2) * .50 + exp(-r * 2.1) * .085;
        k += ray(vP, 1.5708, 1.5 - uFlash * .8) * 1.0 + ray(vP, 0., 1.8 - uFlash * .9) * .9;
        k += (ray(vP, .7854, 3.4) + ray(vP, 2.3562, 3.4)) * (.42 + .14 * sin(t * 2.3));
        k *= uOn * (.92 + .08 * sin(t * 3.1)) + uFlash * 1.6;
        gl_FragColor = vec4(vec3(1., .74, .40) * k * e * 1.25, 1.); }`,
  }));
  glow.renderOrder = 7; glow.frustumCulled = false;
  group.add(body, glow);
  return { group, body, mat, u };
}
