// 打开摄像头，把画面一帧一帧交给识别线程，再把结果交回来
const BASE = new URL('../lib/hand/', import.meta.url).href;
const WORKER = new URL('./hand-worker.js', import.meta.url).href;
const FILES = [['vision_wasm_internal.wasm', 9574032], ['hand_landmarker.task', 7819105]];

async function download(onProgress) {
  const all = FILES.reduce((s, f) => s + f[1], 0);
  let got = 0;
  return Promise.all(FILES.map(async ([name, size]) => {
    const r = await fetch(BASE + name);
    if (!r.ok) throw new Error('下载失败 ' + r.status);
    if (!r.body?.getReader) return new Uint8Array(await r.arrayBuffer());
    const reader = r.body.getReader(), out = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      out.push(value); n += value.length; got += value.length; onProgress(Math.min(1, got / all));
    }
    const whole = new Uint8Array(n);
    let at = 0;
    for (const p of out) { whole.set(p, at); at += p.length; }
    return whole;
  }));
}

export class Tracker {
  constructor(video) { this.video = video; this.onHands = null; this.on = false; this.crew = []; this.seen = 0; this.sent = 0; this.single = false; this.pairAt = 0; }

  get ms() { return this.crew.reduce((s, c) => s + c.ms, 0) / (this.crew.length || 1); }

  // 只下载一次，失败后可以再试
  load(onProgress) {
    this.onProgress = onProgress;
    if (!this.loading) this.loading = this.prepare().catch(e => { this.loading = null; throw e; });
    return this.loading;
  }

  fetch() { return this.files ||= download(v => this.onProgress?.(v)).catch(e => { this.files = null; throw e; }); }

  async prepare() {
    const files = await this.fetch();
    try { await this.hire(files); } catch (e) {
      console.warn('后台识别不可用，改在页面里识别：', e.message);
      if (!self.createHands) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = WORKER; s.onload = ok; s.onerror = () => no(new Error('识别程序没加载出来')); document.head.append(s); });
      this.local = await self.createHands(BASE, ...files);
      return;
    }
    // 电脑核心多，就多开线程轮流识别，反应更快
    const cores = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 1 : navigator.hardwareConcurrency || 2;
    this.more(cores >= 12 ? 2 : cores >= 8 ? 1 : 0, files);
  }

  // 一个一个来，免得刚开始玩的时候卡
  async more(n, files) { while (n-- > 0) await this.hire(files).catch(() => {}); }

  hire([wasm, model]) {
    return new Promise((ok, no) => {
      if (typeof OffscreenCanvas === 'undefined') return no(new Error('浏览器较旧'));
      const w = new Worker(WORKER), one = { w, busy: 0, sent: 0, ms: 100, limit: 2, since: 0 };
      const fail = e => { w.terminate(); no(e); };
      w.onerror = e => fail(new Error(e.message || '线程没启动'));
      w.onmessage = ({ data: m }) => {
        if (m.type === 'ready') { w.onerror = null; this.crew.push(one); ok(); }
        else if (m.type === 'failed') fail(new Error(m.message));
        else if (m.type === 'limited') { one.busy = 0; this.poll(); }
        else if (m.type === 'trouble') console.warn('识别出错：', m.message);
        else if (m.type === 'hands') {
          one.busy = 0; one.ms += (m.ms - one.ms) * .2;
          if (one.limit === 2 && m.hands.length > 1) this.pairAt = m.t;
          this.poll();
          if (this.on && m.t > this.seen) { this.seen = m.t; this.onHands?.({ t: m.t, hands: m.hands, aspect: this.aspect }); }
        }
      };
      w.postMessage({ type: 'init', base: BASE, wasm, model });
    });
  }

  async open() {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'NotSupportedError' });
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
    this.video.srcObject = this.stream;
    await this.video.play();
    for (const track of this.stream.getTracks()) track.onended = () => this.onLost?.();
  }

  get aspect() { return (this.video.videoWidth || 4) / (this.video.videoHeight || 3); }

  start(onHands) {
    this.onHands = onHands;
    if (this.on) return;
    this.on = true; this.last = -1; this.pairAt = performance.now();
    const next = () => { if (this.on) this.video.requestVideoFrameCallback ? this.video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick); };
    const tick = () => { this.poll(); next(); };
    next();
  }

  // 有新画面、又有线程空着，就送一帧过去。摄像头来了新画面时问一次，线程刚忙完时也问一次
  poll() {
    const v = this.video;
    if (!this.on || document.hidden || v.readyState < 2 || v.currentTime === this.last) return;
    if (this.feed(v, performance.now())) this.last = v.currentTime;
  }

  // 这一步是不是只看一只手。刚换步骤时先把两只手都看一会儿
  focus(single) { if (single !== this.single) { this.single = single; this.pairAt = performance.now(); } }

  // 只看一只手的步骤，让线程专心跟这只手，快一倍；留一个线程隔一会儿看一眼有没有第二只手。
  // 画面里真有两只手时，每个线程都看全，免得跟错手。只有一个线程时，隔几秒自己看一次全的。
  pick(t) {
    const [first, ...rest] = this.crew, alone = !rest.length, calm = this.single && t - this.pairAt > 900;
    if (!first) return null;
    for (const c of this.crew) {                              // 别的线程可能后来才加入，所以每次都把所有线程对一遍
      const one = alone ? (c.limit === 2 ? t - c.since > 700 : t - c.since < 5000) : c !== first, limit = calm && one ? 1 : 2;
      if (limit !== c.limit && !c.busy) { c.limit = limit; c.since = c.busy = t; c.w.postMessage({ type: 'limit', n: limit }); }
    }
    let team = this.crew;
    if (calm && !alone) { if (!first.busy && t - first.sent > 500) return first; team = rest; }
    const one = team.find(c => !c.busy);
    return one && t - this.sent >= one.ms / team.length * .6 ? one : null;             // 几个线程错开时间
  }

  // 返回 true 表示这一帧送去识别了
  feed(v, t) {
    if (this.local) {
      this.onHands?.({ t, hands: self.slimHands(this.local.detectForVideo(v, t)), aspect: this.aspect });
      return true;
    }
    for (const c of this.crew) if (c.busy && t - c.busy > 4000) c.busy = 0;
    const one = this.pick(t);
    if (!one) return false;
    one.busy = one.sent = this.sent = t;
    // 画到一张放在内存里的小画布上，取出像素交给后台线程
    const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
    if (!this.pad) { this.pad = document.createElement('canvas'); this.ink = this.pad.getContext('2d', { willReadFrequently: true, alpha: false }); }
    if (this.pad.width !== w || this.pad.height !== h) { this.pad.width = w; this.pad.height = h; }
    this.ink.drawImage(v, 0, 0, w, h);
    const image = this.ink.getImageData(0, 0, w, h);
    one.w.postMessage({ type: 'frame', image, t }, [image.data.buffer]);
    return true;
  }

  stop() {
    this.on = false;
    this.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
    this.stream = null; this.video.srcObject = null;
  }
}
