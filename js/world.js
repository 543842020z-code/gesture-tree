// 把所有东西放进一个场景，并负责镜头、辉光和画质自适应
import * as THREE from 'three';
import { Post } from './post.js';
import { TAU, clamp, lerp, smooth, shared, Sparks, glowTexture } from './util.js';
import { makeSky, makeStars, makeHills, makeForest, makeGround, makeRing, makeSnow } from './backdrop.js';
import { makeTree, TOP, FOOT, radiusAt } from './tree.js';
import { makeGifts } from './gifts.js';
import { makeDeer } from './deer.js';

// 给金属和彩球用的反射环境：暮色渐变加几盏暖灯
function environment(renderer) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 256);
  [[0, '#1a1640'], [.42, '#5a3f7c'], [.5, '#d58a88'], [.54, '#8f86b4'], [1, '#c9c6e2']].forEach(([k, v]) => sky.addColorStop(k, v));
  g.fillStyle = sky; g.fillRect(0, 0, 512, 256);
  for (const [x, y, r, v] of [[330, 66, 34, '#fff3dc'], [120, 92, 20, '#ffcf96'], [205, 52, 13, '#ffe7c4'], [440, 104, 16, '#ff9f86'], [30, 60, 15, '#bcd0ff'], [262, 118, 10, '#ffd9a0']]) {
    const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, v); q.addColorStop(.45, v); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(t).texture;
  t.dispose(); pm.dispose();
  return env;
}

const FOV = 35, HALF = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

export function createWorld(canvas, { calm = false } = {}) {
  const small = Math.min(innerWidth, innerHeight) < 600 || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  // 没有显卡加速的环境（Claude 应用里的预览、关掉硬件加速的浏览器），画面全靠处理器算
  const ctx = renderer.getContext(), info = ctx.getExtension('WEBGL_debug_renderer_info');
  const soft = /SwiftShader|Basic Render|llvmpipe|softpipe|software/i.test(info ? ctx.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, .5, 220);
  scene.environment = environment(renderer); scene.environmentIntensity = .7;

  const sky = makeSky(), stars = makeStars(small ? 420 : 700), ground = makeGround(), ring = makeRing(), snow = makeSnow(small ? 900 : 1700), sparks = new Sparks();
  const tree = makeTree({ dense: !small, bulbs: small ? 210 : 280 }), gifts = makeGifts(sparks), glowMap = glowTexture(64, 2.4), deer = makeDeer(sparks, glowMap);
  const table = new THREE.Group(); table.add(tree.group, gifts.group, ring);
  scene.add(sky, stars, makeHills(), makeForest(small ? 60 : 90, tree.shoot(renderer)), ground, table, deer.root, sparks.points, snow);

  const moon = new THREE.DirectionalLight('#ffd9d2', 1.6), hemi = new THREE.HemisphereLight('#8a78b8', '#7a5a70', .9);
  const warm = new THREE.PointLight('#ff9d4f', 0, 11, 1.4), warm2 = new THREE.PointLight('#ffb266', 0, 10, 1.4), starLight = new THREE.PointLight('#ffc877', 0, 9, 1.6);
  warm.position.set(1.7, 1.5, 3.3); warm2.position.set(-2.4, 1.3, 2.6); starLight.position.set(0, TOP + .5, .6);
  scene.add(moon, hemi, warm, warm2, starLight);
  shared.uMoon.value.set(.62, .52, .50).normalize(); moon.position.copy(shared.uMoon.value).multiplyScalar(20);

  const post = new Post(renderer, 2);

  // 每一步的进度：v 是画面上的值，to 是目标值，rate 是每秒最多走多少
  const S = {
    trunk: { v: 0, to: 0, rate: .75 }, grow: { v: 0, to: 0, soft: 2.6 }, star: { v: 0, to: 0, rate: .52 }, lights: { v: 0, to: 0, soft: 3.2 },
    gifts: { v: 0, to: 0, rate: .42 }, deer: { v: 0, to: 0, rate: .150 }, night: { v: 0, to: 0, soft: .7 }, fall: { v: .16, to: .16, soft: 1.4 }, pack: { v: .35, to: .35, soft: .35 }, aurora: { v: 0, to: 0, soft: .45 }, ring: { v: 0, to: 0, rate: .55 },
  };
  let spin = 0, spinBase = 0, time = 0, starFlash = 0, wave = 0, landed = false, pulse = 0, charge = 0, growSpark = 0, snowClock = 0, view = { x: 0, y: 0, w: 1, h: 1 }, W = 1, H = 1, ratio = 1;
  const maxRatio = Math.min(devicePixelRatio || 1, small ? 2 : 1.75), minRatio = Math.min(maxRatio, small ? 1 : .75), disc = { az: null, el: .118, to: .3, up: .118 }, aim = { x: 0, y: 0, vx: 0, vy: 0 }, cam = { dist: 24, dx: 0, dy: 0 }, eye = new THREE.Vector3(), look = new THREE.Vector3();

  const setRatio = r => { ratio = r; renderer.setPixelRatio(r); applySize(); };
  function applySize() {
    renderer.setSize(W, H, false); post.setSize(Math.max(2, Math.round(W * ratio)), Math.max(2, Math.round(H * ratio)));
    const px = H * ratio / (2 * HALF);
    snow.material.uniforms.uScale.value = sparks.uScale.value = tree.lightUniforms.uScale.value = px;
    stars.material.uniforms.uPx.value = ratio * (H > 900 ? 1.25 : 1);
  }
  // free：画面里没被面板挡住的区域，树要放在它中间
  function resize(w, h, free) {
    W = w; H = h; view = free || { x: 0, y: 0, w, h };
    camera.aspect = w / h;
    const tan = HALF, tall = 10.1, wide = view.w < view.h * .8 ? 7.9 : 9.6;
    cam.dist = Math.max(tall / (2 * tan) / (view.h / h), wide / (2 * tan * camera.aspect) / (view.w / w));
    cam.dx = view.x + view.w / 2 - w / 2; cam.dy = view.y + view.h / 2 - h / 2;
    camera.setViewOffset(w, h, -cam.dx, -cam.dy, w, h);
    // 月亮放在树旁边空着的那一侧，换边的时候慢慢移过去
    const angle = px => Math.atan(px / h * 2 * tan), right = angle(w / 2 - cam.dx), left = angle(view.w / 2);
    disc.to = view.moon < 0 ? -Math.min(.30, left * .64) : Math.min(.30, right * .66);
    const above = angle(h / 2 + cam.dy) - .138 - .055;          // 竖屏时天空矮，月亮放低一点才看得全
    disc.up = above < .02 ? .118 : Math.min(.118, above);
    if (disc.az === null) { disc.az = disc.to; disc.el = disc.up; }
    applySize();
  }

  const step = (s, dt) => {
    const d = s.to - s.v; if (!d) return;
    if (s.soft) { s.v += d * (1 - Math.exp(-dt * s.soft * (d < 0 ? 2.2 : 1))); if (Math.abs(s.to - s.v) < .0006) s.v = s.to; }
    else { const m = s.rate * (d < 0 ? 4 : 1) * dt; s.v = Math.abs(d) <= m ? s.to : s.v + Math.sign(d) * m; }
  };

  const comet = new THREE.Vector3(), starHome = TOP + .44;
  function updateStar(k, dt) {
    const g = tree.star.group, u = tree.star.u;
    const fly = clamp(k / .56), e = 1 - Math.pow(1 - fly, 2.2);
    g.visible = k > .001;
    if (fly < 1) {                                        // 从左上方像流星一样飞来
      comet.set(lerp(-7.5, 0, e), lerp(starHome + 3.4, starHome, e) + Math.sin(e * Math.PI) * 1.1, lerp(-5, 0, e));
      const c = Math.cos(-table.rotation.y), s = Math.sin(-table.rotation.y);
      g.position.set(comet.x * c + comet.z * s, comet.y, -comet.x * s + comet.z * c);
      if (g.visible) sparks.emit(Math.ceil(dt * 170), () => ({ x: comet.x + (Math.random() - .5) * .22, y: comet.y + (Math.random() - .5) * .22, z: comet.z, vx: -1.2 + Math.random() * .5, vy: .3 + Math.random() * .4, life: .7 + Math.random() * .7, size: .08 + Math.random() * .16, g: -.5 }));
      landed = false;
    } else {
      g.position.set(0, starHome, 0);
      if (!landed) { landed = true; starFlash = 1; pulse = 1; sparks.burst(170, 0, starHome, 0, 3.6, { up: .4, each: () => ({ g: -1.4, size: .06 + Math.random() * .16 }) }); }
    }
    starFlash *= Math.exp(-dt * 2.4);
    u.uOn.value = smooth(0, .12, k) * lerp(.62, 1, smooth(.5, .7, k)); u.uFlash.value = starFlash;
    tree.star.mat.emissiveIntensity = .55 + starFlash * 3 + .12 * Math.sin(time * 2.2);
    tree.star.body.rotation.y = -table.rotation.y * 0 + time * .35 + (1 - e) * 14; tree.star.body.scale.setScalar(.6 + .4 * e + starFlash * .25);
    shared.uStar.value = smooth(.54, .66, k) * (1 + starFlash * 1.6);
  }

  // 太卡就先降分辨率，再关抗锯齿，最后少画些松针；有余力再升回来，升完又卡的话，下次等得更久才试
  let slow = 0, fast = 0, settle = 2.5, drops = 0;
  function adapt(dt) {
    dt = Math.min(dt, .5);
    if (settle > 0) { settle -= dt; return; }
    if (dt > 1 / 38) slow += dt; else if (dt < 1 / 54) fast += dt; else slow = Math.max(0, slow - dt * .5);
    const change = f => { f(); slow = fast = 0; settle = 1.2; };
    if (slow > .9) {
      if (ratio > minRatio) change(() => { setRatio(Math.max(minRatio, ratio * .84)); drops++; });
      else if (post.samples) change(() => { post.samples = 0; drops++; });
      else if (tree.lodNow > .5) change(() => { tree.lod(.45); drops++; });
      else slow = 0;
    } else if (fast > 5 * 2 ** Math.min(drops, 5)) {
      if (tree.lodNow < 1) change(() => tree.lod(1));
      else if (!post.samples) change(() => { post.samples = 2; });
      else if (ratio < maxRatio) change(() => setRatio(Math.min(maxRatio, ratio * 1.12)));
    }
  }

  function update(dt, draw = true) {
    time += dt; shared.uTime.value = calm ? time * .35 : time;
    for (const k in S) step(S[k], dt);
    const lights = S.lights.v, grow = S.grow.v;
    shared.uGrow.value = grow; shared.uLights.value = lights * 1.02; shared.uNight.value = S.night.v; shared.uPack.value = S.pack.v; shared.uAurora.value = calm ? S.aurora.v * .6 : S.aurora.v;

    if (disc.az !== null) {
      const k = 1 - Math.exp(-dt * 1.5); disc.az += (disc.to - disc.az) * k; disc.el += (disc.up - disc.el) * k;
      sky.material.uniforms.uDisc.value.set(Math.sin(disc.az) * Math.cos(disc.el), Math.sin(disc.el), -Math.cos(disc.az) * Math.cos(disc.el));
    }

    // 音乐盒：拧一下就转，慢慢停到一个很缓的速度
    spin += (spinBase - spin) * (1 - Math.exp(-dt * .42)); table.rotation.y += spin * dt;
    tree.update(S.trunk.v, grow); tree.updateWire(lights); wave = Math.max(0, wave - dt * .28); tree.lightUniforms.uWave.value = smooth(0, .4, wave);
    updateStar(S.star.v, dt);
    gifts.update(S.gifts.v, dt); deer.update(S.deer.v, dt, time);
    pulse *= Math.exp(-dt * 1.6); charge = Math.max(0, charge - dt * 1.8);
    ring.material.uniforms.uRing.value = S.ring.v; ring.material.uniforms.uPulse.value = pulse + charge * .8 + Math.min(1, Math.abs(spin) * .25);
    const gu = ground.material.uniforms; gu.uTrunk.value = S.trunk.v; gu.uRing.value = S.ring.v * (.7 + pulse); gu.uGifts.value = smooth(.25, .75, S.gifts.v); gu.uDeer.value.set(deer.spot.x, deer.spot.y, deer.spot.z);

    // 树往上长的时候，金色的光点绕着它盘旋
    growSpark = Math.max(0, growSpark - dt);
    if (Math.abs(S.grow.to - grow) > .02 && S.grow.to > grow || growSpark > 0) {
      const y = lerp(1.2, TOP, smooth(0, 1, grow)), n = Math.ceil(dt * 70);
      sparks.emit(n, i => { const a = time * 5.5 + (i % 2) * Math.PI + Math.random() * .3, r = radiusAt(y - .5) * .9 + .3; return { x: Math.cos(a) * r, y: y - .4 + Math.random() * .5, z: Math.sin(a) * r, vx: -Math.sin(a) * 1.1, vy: .5, vz: Math.cos(a) * 1.1, life: .8 + Math.random() * .8, size: .06 + Math.random() * .11, g: -.3 }; });
    }
    if (charge > .05) sparks.emit(Math.random() < dt * 60 ? 2 : 0, () => { const a = Math.random() * TAU, r = .5 + Math.random() * 1.1; return { x: Math.cos(a) * r, y: .05, z: Math.sin(a) * r, vx: -Math.cos(a) * r * 1.1, vy: .5 + Math.random() * .8, vz: -Math.sin(a) * r * 1.1, life: .9, size: .06 + Math.random() * .1, g: 0, drag: .3 }; });
    sparks.update(dt);

    const fu = snow.material.uniforms; snowClock += dt * (1 + S.fall.v * 1.1) * (calm ? .6 : 1); fu.uTime.value = snowClock; fu.uFall.value = S.fall.v; fu.uWind.value = Math.sin(time * .11) * 1.5;

    const n = S.night.v;
    moon.color.setRGB(lerp(1, .62, n), lerp(.76, .74, n), lerp(.76, 1.15, n)); moon.intensity = lerp(1.7, .75, n);
    hemi.color.setRGB(lerp(.62, .20, n), lerp(.46, .24, n), lerp(.70, .50, n)); hemi.groundColor.setRGB(lerp(.62, .22, n), lerp(.44, .20, n), lerp(.52, .34, n)); hemi.intensity = lerp(.85, .7, n);
    const flick = 1 + Math.sin(time * 1.6) * .05; warm.intensity = lights * 10 * flick; warm2.intensity = lights * 8 * flick; starLight.intensity = shared.uStar.value * 5;
    scene.environmentIntensity = lerp(.75, .5, n);

    aim.vx += (aim.x - aim.vx) * (1 - Math.exp(-dt * 2)); aim.vy += (aim.y - aim.vy) * (1 - Math.exp(-dt * 2));
    const sway = calm ? 0 : 1, az = (aim.vx * .10 + Math.sin(time * .13) * .022) * sway, el = .138 + aim.vy * .025 * sway;
    look.set(0, 3.52, 0); eye.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(cam.dist).add(look);
    camera.position.copy(eye); camera.lookAt(look); camera.updateMatrixWorld();
    post.strength = lerp(.16, .27, n) + starFlash * .16;
    if (draw) post.render(scene, camera);
  }

  // 靠处理器画的时候：动起来省着画，停下来画一张完整清楚的
  function crisp(on) { tree.lod(on ? 1 : .35); post.samples = on ? 2 : 0; setRatio(on ? Math.min(maxRatio, 1.25) : .6); }
  const pixel = new Uint8Array(4);
  function drain() { renderer.setRenderTarget(null); ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel); }   // 等这一帧真正画完

  setRatio(maxRatio);
  return {
    soft, crisp, drain, S, resize, update, adapt, sparks, camera, renderer, scene, post,
    get time() { return time; }, get spin() { return spin; },
    stats: () => ({ ratio: +ratio.toFixed(2), sprigs: tree.sprigCount, samples: post.samples, lod: tree.lodNow, small, soft }),
    aim(x, y) { aim.x = x; aim.y = y; },
    to(name, v) { S[name].to = v; },
    jump(name, v) { S[name].v = S[name].to = v; },
    charge(v) { charge = Math.max(charge, v); },
    twist(rad) { const d = Math.sign(rad); spin = clamp(spin + rad * 1.9, -5.5, 5.5); spinBase = d * .16; },
    idle(v) { spinBase = soft ? 0 : v; },
    burstTrunk() { pulse = 1; sparks.burst(80, 0, .4, 0, 2.2, { up: 1.6 }); growSpark = .8; },
    replay: { star() { starFlash = 1; pulse = 1; sparks.burst(120, 0, starHome, 0, 3.2, { up: .4 }); }, lights() { wave = 1.4; }, gifts() { gifts.hop(); }, deer() { deer.hop(); }, grow() { growSpark = 1.2; } },
    // 把屏幕上的一点放到树前面的空间里，让火花从手的位置冒出来
    sparkAt(sx, sy, n = 40) {
      const p = new THREE.Vector3(sx / W * 2 - 1, 1 - sy / H * 2, .5).unproject(camera).sub(camera.position).normalize().multiplyScalar(cam.dist * .82).add(camera.position);
      sparks.burst(n, p.x, p.y, p.z, 2.4, { each: () => ({ g: -1.6 }) });
    },
  };
}
