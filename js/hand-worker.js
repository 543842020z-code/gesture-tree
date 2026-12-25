// 手部识别。正常在后台线程里跑，不拖慢动画；老浏览器不支持时，主线程也可以加载同一个文件。
// 摄像头画面只在这台设备上处理，不会发到任何地方。
(function (scope) {
  const inWorker = typeof importScripts === 'function';
  const script = url => inWorker ? Promise.resolve(importScripts(url)) : new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = url; s.onload = ok; s.onerror = () => no(new Error('脚本没加载出来'));
    document.head.append(s);
  });

  async function createHands(base, wasm, model) {
    scope.exports = {};
    await script(base + 'vision_bundle.js');
    const lib = scope.exports;
    delete scope.exports;
    // 识别库会自己再去取一次 wasm，这里直接把下载好的那份给它
    const real = scope.fetch;
    scope.fetch = (u, o) => String(u && u.url || u).endsWith('.wasm') ? Promise.resolve(new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } })) : real.call(scope, u, o);
    try {
      return await lib.HandLandmarker.createFromOptions(
        { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' },
        { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5 });
    } finally { scope.fetch = real; }
  }

  const slim = r => (r.landmarks || []).map((lm, i) => ({ lm: lm.map(p => ({ x: p.x, y: p.y, z: p.z })), world: (r.worldLandmarks[i] || []).map(p => ({ x: p.x, y: p.y, z: p.z })) }));
  if (!inWorker) { scope.createHands = createHands; scope.slimHands = slim; return; }

  // 识别库每帧都把画面传进显卡，再原样读回内存，读的时候要排队等 3D 画面画完，会慢好几倍。
  // 送进来的本来就是内存里的像素，所以直接交给它，不绕显卡。
  for (const C of [scope.WebGL2RenderingContext, scope.WebGLRenderingContext]) {
    if (!C) continue;
    const upload = C.prototype.texImage2D, read = C.prototype.readPixels, sized = new WeakMap();
    let held = null;
    C.prototype.texImage2D = function (...a) {
      const s = a[5];
      if (a.length !== 6 || !(s instanceof ImageData)) { held = null; return upload.apply(this, a); }
      held = s;
      const key = s.width + 'x' + s.height, tex = this.getParameter(this.TEXTURE_BINDING_2D);
      if (tex && sized.get(tex) !== key) { sized.set(tex, key); return upload.apply(this, a); }
    };
    C.prototype.readPixels = function (x, y, w, h, format, type, out, at) {
      if (held && !x && !y && w === held.width && h === held.height && format === this.RGBA && type === this.UNSIGNED_BYTE && out && out.set) { out.set(held.data, at || 0); return; }
      return read.apply(this, arguments);
    };
  }

  let hands = null;
  scope.onmessage = async e => {
    const m = e.data;
    if (m.type === 'init') {
      try {
        hands = await createHands(m.base, m.wasm, m.model);
        hands.detectForVideo(new ImageData(320, 240), 1);   // 先空跑一次，第一次识别特别慢
        scope.postMessage({ type: 'ready' });
      } catch (err) { scope.postMessage({ type: 'failed', message: String(err && err.message || err) }); }
    } else if (m.type === 'limit') {                        // 只跟一只手会快很多
      const t0 = performance.now();
      try { await hands.setOptions({ numHands: m.n }); } catch (err) { scope.postMessage({ type: 'trouble', message: String(err && err.message || err) }); }
      scope.postMessage({ type: 'limited', n: m.n, ms: performance.now() - t0 });
    } else if (m.type === 'frame') {
      let list = [];
      const t0 = performance.now();
      try { if (hands) list = slim(hands.detectForVideo(m.image, m.t)); } catch (err) { scope.postMessage({ type: 'trouble', message: String(err && err.message || err) }); }
      if (m.image.close) m.image.close();
      scope.postMessage({ type: 'hands', t: m.t, hands: list, ms: performance.now() - t0 });
    }
  };
})(self);
