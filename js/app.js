// 玩法流程：六步一棵树，外加两个随时能用的手势
import { createWorld } from './world.js';
import { GestureEngine } from './gestures.js';
import { Tracker } from './tracker.js';
import { Demo, Ribbon, drawHands } from './draw.js';

const $ = id => document.getElementById(id);
const STEPS = [
  { id: 'trunk', name: '长出树干', how: '握拳，再张开', single: true },
  { id: 'grow', name: '树长高', how: '一只手张开，另一只手食指画圈', tip: '只有一只手方便？多画一圈也行' },
  { id: 'star', name: '星星亮', how: '打响指', single: true },
  { id: 'lights', name: '彩灯亮', how: '再画一圈', single: true },
  { id: 'gifts', name: '礼物出现', how: '两只手一起张开', tip: '只有一只手方便？握拳再张开' },
  { id: 'deer', name: '小鹿出来', how: '两手比心', tip: '单手比心也行' },
];
const ANY = [
  { id: 'snow', name: '下雪', how: '手从上面伸进来，搓搓手指' },
  { id: 'spin', name: '树转起来', how: '像拧灯泡一样，转一下手' },
];
const NIGHT = { trunk: .10, grow: .34, star: .55, lights: .86, gifts: .94, deer: 1 };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const framed = self !== top, saved = location.protocol === 'file:';           // 嵌在 Claude 里打开的；存在电脑上双击打开的

let world;
try { world = createWorld($('scene'), { calm }); } catch (e) {
  console.error(e);
  $('trouble').textContent = '这台设备的浏览器画不出 3D 画面，换 Chrome、Edge 或 Safari 的新版本试试。'; $('trouble').hidden = false;
  document.querySelectorAll('.go button').forEach(b => { b.disabled = true; });
  throw e;
}
const engine = new GestureEngine(), tracker = new Tracker($('video')), demo = new Demo($('demo')), ribbon = new Ribbon($('ribbon'));
let mode = 'intro', source = '', at = 0, part = 0, later = [], fallUntil = 0, lastSeen = 0, asking = false, message = 0, area = { x: 0, y: 0, w: 1, h: 1 }, since = 0, stuck = false, awake = 0;
const wake = ms => { awake = Math.max(awake, performance.now() + ms); };      // 接下来这段时间画面会动

/* ---------- 界面 ---------- */
const TICK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';
const row = s => `<li data-id="${s.id}"><button type="button"><span class="name">${s.name}</span><span class="how">${s.how}</span>${TICK}</button></li>`;
$('list').innerHTML = STEPS.map(row).join('');
$('any').innerHTML = ANY.map(row).join('');

function layout() {
  const w = innerWidth, h = innerHeight, tall = matchMedia('(max-width: 900px) and (orientation: portrait)').matches;
  let free = { x: 0, y: 0, w, h };
  if (mode === 'intro') free = tall ? { x: 0, y: 8, w, h: Math.max(h * .4, $('intro').getBoundingClientRect().top - 4) } : { x: w * .40, y: 0, w: w * .60, h };
  else if (tall) free = { x: 0, y: 8, w, h: h - ($('panel').classList.contains('open') ? 230 : $('panel').offsetHeight + 24) };
  else { const left = $('panel').getBoundingClientRect().right, cam = $('cam').hidden ? 0 : $('cam').offsetWidth; free = { x: left, y: 0, w: w - left - Math.min(cam * .45, w * .08), h, moon: cam ? -1 : 1 }; }
  if (tall) free.moon = -1;                                 // 右上角留给分享按钮和摄像头小窗
  area = free; world.resize(w, h, free); ribbon.resize(w, h); wake(400);
}
const later_ = (fn, ms) => later.push(setTimeout(fn, ms));
const cancel = () => { later.forEach(clearTimeout); later = []; };

function render() {
  const s = STEPS[at];
  document.body.dataset.mode = mode; document.body.dataset.cam = source === 'camera' ? 'on' : 'off'; document.body.dataset.source = source;
  document.querySelectorAll('#list li').forEach((li, i) => {
    li.className = i < at ? 'done' : i === at ? 'now' : '';
    li.firstChild.setAttribute('aria-current', i === at ? 'step' : 'false');
  });
  if (s) {
    $('nowName').textContent = s.name; $('nowHow').textContent = s.how;
    $('nowTip').textContent = source === 'camera' ? s.tip || '' : source === 'tap' ? '点一下这里，就算做了这个手势' : '';
    demo.show(s.id);
  } else {
    $('nowName').textContent = '树种好了'; $('nowHow').textContent = source === 'camera' ? '手势还能接着玩，打个响指试试' : '点一下步骤，可以再看一遍';
    $('nowTip').textContent = ''; demo.show('deer');
  }
  $('bar').hidden = !s || !(s.id === 'grow' || s.id === 'lights'); bar(part);
  $('foot').textContent = source === 'camera' ? '一次一个手势，手放在摄像头小窗里' : '点步骤就能播放，按住画面左右拖能转树';
  $('leave').textContent = at >= STEPS.length ? '再种一棵' : '退出';
  $('panelTitle').innerHTML = s ? `第 ${at + 1} 步<span>，共 ${STEPS.length} 步</span>` : '完成';
  since = performance.now(); stuck = false; tracker.focus(!!s?.single);
}
const bar = v => { $('bar').firstChild.style.transform = `scaleX(${Math.min(1, v)})`; };

/* ---------- 每一步的效果 ---------- */
function show(id, amount = 1) {
  const from = id === 'trunk' ? 0 : NIGHT[STEPS[STEPS.findIndex(s => s.id === id) - 1].id];
  world.to('night', from + (NIGHT[id] - from) * amount);
  if (id === 'trunk') { world.to('trunk', 1); world.to('ring', 1); world.burstTrunk(); }
  else world.to(id, amount);
  if (id === 'deer') world.to('aurora', 1);
  if (id === 'lights' && amount === 1) world.idle(calm ? 0 : .07);
}
function finish(now = performance.now()) {
  const s = STEPS[at];
  if (!s) return;
  show(s.id); part = 0; at++; wake(s.id === 'deer' ? 9500 : 5000);
  engine.setStage(at < STEPS.length ? STEPS[at].id : 'done', now);
  render();
  if (at === STEPS.length) layout();
}
function advance(turns, now) {
  part = Math.min(1, part + turns); bar(part); show(STEPS[at].id, part); wake(3000);
  if (part >= .96) finish(now);
}
const REPLAY = { fistOpen: () => world.burstTrunk(), circle: () => world.replay.lights(), snap: () => world.replay.star(), bothOpen: () => world.replay.gifts(), heart: () => world.replay.deer() };
const AGAIN = { trunk: 'fistOpen', star: 'snap', lights: 'circle', gifts: 'bothOpen', deer: 'heart' };

function snowfall(power, now) { world.to('fall', .25 + power * .75); world.to('pack', 1); fallUntil = now + 5000 + power * 7000; wake(5000 + power * 8000); }

function reset() {
  cancel(); at = 0; part = 0; fallUntil = 0;
  for (const k of ['trunk', 'grow', 'star', 'lights', 'gifts', 'deer', 'ring', 'aurora', 'night']) world.to(k, 0);
  world.to('fall', .16); world.to('pack', .35); world.idle(0);
  engine.setStage(STEPS[0].id, performance.now());
}
// 开场先给看一眼种好的树
function preview() {
  for (const k of ['trunk', 'grow', 'star', 'lights', 'gifts', 'deer', 'ring', 'aurora', 'night']) world.jump(k, 1);
  world.jump('pack', .5); world.jump('fall', .3); world.idle(calm ? 0 : .10);
  if (world.soft) for (let i = 0; i < 50; i++) world.update(.05, false);        // 让星星刚亮的那一下先过去
}

/* ---------- 三种玩法 ---------- */
function enter(kind) {
  source = kind; mode = 'play'; $('trouble').hidden = true;
  reset(); wake(3500); $('cam').hidden = kind !== 'camera'; $('panel').classList.remove('open'); $('fold').setAttribute('aria-expanded', 'false');
  render(); layout(); $('panel').scrollTop = 0;
}
function leave() {
  if (at >= STEPS.length && mode === 'play') { if (source === 'auto') play(); else { reset(); render(); layout(); } return; }
  cancel(); tracker.stop(); lock?.release?.().catch(() => {}); lock = null;
  mode = 'intro'; source = ''; $('cam').hidden = true; render(); preview(); layout();
}

// 点一下步骤：播放它；点后面的步骤，就把前面的也补上
function press(id) {
  const now = performance.now(), i = STEPS.findIndex(s => s.id === id);
  wake(5000);
  if (id === 'snow') { snowfall(1, now); return; }
  if (id === 'spin') { world.twist(1.5); return; }
  if (i < at) { if (id === 'grow') world.replay.grow(); else REPLAY[AGAIN[id]](); return; }
  cancel();
  const run = () => { if (at > i) return; const s = STEPS[at].id; finish(); later_(run, s === 'star' ? 900 : s === 'grow' ? 700 : 400); };
  run();
}
function play() {
  enter('auto');
  let t = 1500;
  const smoothPart = ms => { const n = 40; for (let k = 1; k <= n; k++) later_(() => { if (STEPS[at] && (STEPS[at].id === 'grow' || STEPS[at].id === 'lights')) advance(1 / n * 1.0001, performance.now()); }, t + ms * k / n); };
  for (const s of STEPS) {
    if (s.id === 'grow' || s.id === 'lights') { smoothPart(2600); t += 2600 + 1900; }
    else { later_(finish, t); t += { trunk: 2300, star: 3000, gifts: 3200, deer: 5200 }[s.id]; }
  }
  later_(() => snowfall(1, performance.now()), t); later_(() => world.twist(1.5), t + 1600);
}

// 手机转个方向，摄像头画面的横竖也会跟着变
$('video').addEventListener('resize', () => { document.querySelector('.lens').style.aspectRatio = tracker.aspect < 1 ? '3 / 4' : ''; if (mode === 'play') layout(); });

let lock = null;
async function useCamera() {
  if (asking) return;
  asking = true;
  const b = $('start'), label = b.textContent; b.disabled = true; $('trouble').hidden = true;
  try { sessionStorage.setItem('tree-asked', '1'); } catch {}
  let stage = 'camera';
  try {
    b.textContent = '请允许使用摄像头';
    const model = tracker.load(v => { if (stage === 'model') b.textContent = `正在准备手势识别 ${Math.round(v * 100)}%`; });
    model.catch(() => {});
    await tracker.open(); stage = 'model'; b.textContent = '正在准备手势识别'; await model;
    try { sessionStorage.removeItem('tree-asked'); } catch {}
    enter('camera'); tracker.start(onHands);
    navigator.wakeLock?.request('screen').then(l => { lock = l; }, () => {});
  } catch (e) {
    tracker.stop(); console.warn(e);
    const why = stage === 'model' ? '手势识别没有加载出来，' + (framed ? '检查一下网络再试。如果是别人分享给你的链接，可能用不了手势，可以先点着玩。' : saved ? '换新版的 Chrome 或 Edge 打开再试，或者先点着玩。' : '检查一下网络再试，或者先点着玩。')
      : e.name === 'NotAllowedError' || e.name === 'SecurityError' ? (framed ? '没有拿到摄像头权限。如果刚才已经允许，再点一次就好；如果在 Claude 应用里打不开，请用手机或电脑的浏览器打开这个网址。' : '没有拿到摄像头权限。点地址栏里的摄像头图标，改成允许，再点一次开始。' + (saved ? '' : '如果是在微信里打开的，换成手机自带的浏览器。'))
      : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? '没有找到摄像头。接上摄像头再试，或者先点着玩。'
      : e.name === 'NotReadableError' ? '摄像头正被别的程序占用，关掉那个程序再试。'
      : saved ? '这里用不了摄像头。用 Chrome 或 Edge 打开这个文件再试，或者先点着玩。' : '这里用不了摄像头。换 Chrome、Edge 或 Safari 打开这个网址再试，或者先点着玩。';
    $('trouble').textContent = why; $('trouble').hidden = false; layout();
  } finally { asking = false; b.disabled = false; b.textContent = label; }
}
tracker.onLost = () => { if (mode === 'play' && source === 'camera') { leave(); $('trouble').textContent = '摄像头断开了，重新打开就能继续。'; $('trouble').hidden = false; layout(); } };

/* ---------- 手势来了 ---------- */
function onHands(frame) {
  const now = performance.now(), { events, hint, tracks } = engine.update(frame), stage = engine.stage;
  // 摄像头里的位置 → 屏幕上的位置
  const X = p => area.x + p.x / frame.aspect * area.w, Y = p => area.y + p.y * area.h;
  drawHands($('bones'), tracks, frame.aspect);
  if (tracks.length) { lastSeen = now; world.aim(tracks.reduce((s, k) => s + k.f.center.x, 0) / tracks.length / frame.aspect * 2 - 1, .5 - tracks[0].f.center.y); }
  if (hint.circling) ribbon.add(X(hint.circling), Y(hint.circling), now);
  if (hint.charge) world.charge(hint.charge);
  if (events.length || hint.charge) wake(5000);

  let said = '';
  for (const e of events) {
    if (e.type === 'sprinkle') { snowfall(e.power, now); said = '下雪了'; continue; }
    if (e.type === 'twist') { if (at > 0) { world.twist(e.delta); said = '树转起来了'; } continue; }
    if (stage === 'done') { REPLAY[e.type]?.(); if (e.type === 'snap') world.sparkAt(X(e.at), Y(e.at)); if (e.type === 'heart') ribbon.love(X(e.at), Y(e.at), now); continue; }
    if (engine.stage !== stage) break;                        // 这一帧已经换步骤了
    if (e.type === 'circle' && (stage === 'grow' || stage === 'lights')) advance(e.turns * (stage === 'lights' || e.helped ? 1.04 : .55), now);
    else if (e.type === 'fistOpen' && (stage === 'trunk' || stage === 'gifts')) finish(now);
    else if (e.type === 'snap' && stage === 'star') { world.sparkAt(X(e.at), Y(e.at)); finish(now); }
    else if (e.type === 'bothOpen' && stage === 'gifts') finish(now);
    else if (e.type === 'heart' && stage === 'deer') { ribbon.love(X(e.at), Y(e.at), now); finish(now); }
  }
  status(now, tracks.length, said);
  // 一步做了很久还没认出来，告诉人可以直接点过去
  if (!stuck && STEPS[at] && now - since > 20000) { stuck = true; $('nowTip').textContent = '一直认不出？点一下这里，直接到下一步'; layout(); }
}
function status(now, count, said) {
  if (said) { message = now + 1200; $('seen').textContent = said; }
  $('cam').className = count ? 'hit' : 'miss';
  if (now < message) return;
  const small = $('cam').offsetWidth < 130;
  const text = count ? (small ? `${count} 只手` : `看到 ${count} 只手`) : small ? '没看到手' : now - lastSeen > 2500 ? '没看到手，把手举到小窗里' : '正在找手';
  if ($('seen').textContent !== text) $('seen').textContent = text;
}

/* ---------- 按钮、拖动、循环 ---------- */
$('start').onclick = useCamera;
$('tap').onclick = () => enter('tap');
$('auto').onclick = play;
$('leave').onclick = leave;
$('fold').onclick = () => { const open = $('panel').classList.toggle('open'); $('fold').setAttribute('aria-expanded', open); $('fold').textContent = open ? '收起' : '全部手势'; layout(); };
$('steps').onclick = e => {
  const li = e.target.closest('li'); if (!li) return;
  if (source === 'auto' && STEPS.findIndex(s => s.id === li.dataset.id) >= at) source = 'tap';   // 自己点了后面的步骤，就不再自动往下放
  press(li.dataset.id);
};
$('now').onclick = () => { if ((source === 'tap' || source === 'camera' && stuck) && STEPS[at]) press(STEPS[at].id); };

let drag = null;
$('scene').addEventListener('pointerdown', e => { drag = { x: e.clientX }; });
addEventListener('pointermove', e => {
  if (drag) { world.twist((e.clientX - drag.x) * .010); drag.x = e.clientX; wake(5000); }
  else if (source !== 'camera' && e.pointerType === 'mouse') world.aim(e.clientX / innerWidth * 2 - 1, .5 - e.clientY / innerHeight);
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { drag = null; });
addEventListener('resize', layout);
document.addEventListener('visibilitychange', () => { last = 0; if (!document.hidden && source === 'camera') $('video').play().catch(() => {}); });

let last = 0, still = false, rest = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (mode === 'play') demo.draw(now, calm);
  ribbon.draw(now);
  if (world.soft && !softTurn(now)) return;
  if (asking && !world.soft && now - last < 140) return;      // 正在准备手势识别：少画几帧，把显卡让给它
  const real = last ? (now - last) / 1000 : 1 / 60; last = now;
  if (fallUntil && now > fallUntil) { fallUntil = 0; world.to('fall', .22); }
  if (!world.soft && !asking) world.adapt(real);
  for (let left = Math.min(real, .25); left > 0; left -= .05) world.update(Math.min(left, .05), left <= .05);      // 画得慢的时候，动画还是按真实时间走
  if (!world.soft) return;
  world.drain(); rest = performance.now() + Math.min(160, Math.max(40, (performance.now() - now) * 1.4));    // 每画一帧就多歇一会儿，不把处理器占满
}
// 没有显卡加速时：这一刻该不该画。没有东西在动，就画一张清楚的，然后停下
function softTurn(now) {
  if (now < rest) return false;
  if (now < awake) { if (still) { still = false; world.crisp(false); } return true; }
  if (!still) { still = true; world.crisp(true); world.update(1 / 60); last = 0; }
  return false;
}

try { if (sessionStorage.getItem('tree-asked')) { $('trouble').textContent = '刚才允许了摄像头的话，再点一次按钮就能开始。'; $('trouble').hidden = false; sessionStorage.removeItem('tree-asked'); } } catch {}
// Claude 应用里的预览拿不到摄像头，提前说一声，免得白点
if (/Electron|Claude\/|; wv\)/.test(navigator.userAgent) && document.featurePolicy?.allowsFeature('camera') === false) {
  $('trouble').textContent = '在 Claude 应用里用不了摄像头。用手机或电脑的浏览器打开这个网址，就能用手势玩。'; $('trouble').hidden = false;
}
preview(); render(); layout(); if (world.soft) awake = 0; requestAnimationFrame(loop); requestAnimationFrame(() => $('scene').classList.add('on'));
document.fonts?.ready.then(layout);
if (!navigator.connection?.saveData) setTimeout(() => tracker.fetch().catch(() => {}), 1200);      // 先把识别文件取回来，点开始时就不用等下载
window.tree = { world, engine, tracker, get at() { return at; }, get part() { return part; } };
