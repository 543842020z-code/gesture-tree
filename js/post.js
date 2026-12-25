// 后期：场景画到抗锯齿缓冲 → 逐级缩小再放大得到辉光 → 合成、调色、输出到屏幕
import * as THREE from 'three';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const pass = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, ...extra });

export class Post {
  constructor(renderer, samples) {
    this.renderer = renderer;
    const packed = !!renderer.getContext().getExtension('EXT_color_buffer_float');
    // 10 位浮点格式只占一半带宽，不支持的设备退回半精度
    this.kind = packed ? { type: THREE.HalfFloatType, format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' } : { type: THREE.HalfFloatType };
    this.target = new THREE.WebGLRenderTarget(4, 4, { ...this.kind, samples });
    this.strength = .4;
    this.chain = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, { ...this.kind, depthBuffer: false }));
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.camera = new THREE.Camera();
    const px = () => ({ uMap: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.first = pass(px(), `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uPx;
      vec3 pick(vec2 o){ vec3 c = min(texture2D(uMap, vUv + o * uPx).rgb, vec3(12.)); float l = max(c.r, max(c.g, c.b)); float k = clamp(l - .62, 0., .56); k = k * k / 1.12; return c * max(k, l - .90) / max(l, 1e-4); }
      void main(){ gl_FragColor = vec4((pick(vec2(-1.)) + pick(vec2(1.,-1.)) + pick(vec2(-1.,1.)) + pick(vec2(1.))) * .25, 1.); }`);
    this.down = pass(px(), `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uPx;
      void main(){ vec3 c = texture2D(uMap, vUv).rgb * 4.; c += texture2D(uMap, vUv - uPx).rgb + texture2D(uMap, vUv + uPx).rgb + texture2D(uMap, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(uMap, vUv + vec2(-uPx.x, uPx.y)).rgb; gl_FragColor = vec4(c / 8., 1.); }`);
    this.up = pass({ ...px(), uK: { value: 1 } }, `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uPx; uniform float uK;
      void main(){ vec2 p = uPx, q = p * .5; vec3 c = texture2D(uMap, vUv + vec2(-p.x, 0.)).rgb + texture2D(uMap, vUv + vec2(p.x, 0.)).rgb + texture2D(uMap, vUv + vec2(0., p.y)).rgb + texture2D(uMap, vUv + vec2(0., -p.y)).rgb;
        c += 2. * (texture2D(uMap, vUv + vec2(-q.x, q.y)).rgb + texture2D(uMap, vUv + q).rgb + texture2D(uMap, vUv + vec2(q.x, -q.y)).rgb + texture2D(uMap, vUv - q).rgb); gl_FragColor = vec4(c / 12. * uK, 1.); }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.last = pass({ uMap: { value: null }, uGlow: { value: null }, uK: { value: .4 } }, `varying vec2 vUv; uniform sampler2D uMap, uGlow; uniform float uK;
      void main(){ vec3 c = texture2D(uMap, vUv).rgb + texture2D(uGlow, vUv).rgb * uK; gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; }`);
  }

  get samples() { return this.target.samples; }
  set samples(n) { this.target.samples = n; this.target.dispose(); }

  setSize(w, h) {
    this.target.setSize(w, h);
    this.chain.forEach((t, i) => t.setSize(Math.max(2, Math.round(w / 2 ** (i + 1))), Math.max(2, Math.round(h / 2 ** (i + 1)))));
  }

  draw(mat, from, to) {
    mat.uniforms.uMap.value = from.texture; mat.uniforms.uPx?.value.set(1 / from.width, 1 / from.height);
    this.quad.material = mat; this.renderer.setRenderTarget(to); this.renderer.render(this.scene, this.camera);
  }

  render(scene, camera) {
    const R = this.renderer, C = this.chain;
    R.setRenderTarget(this.target); R.autoClear = true; R.render(scene, camera);
    R.autoClear = false;
    this.draw(this.first, this.target, C[0]);
    for (let i = 1; i < C.length; i++) this.draw(this.down, C[i - 1], C[i]);
    for (let i = C.length - 1; i > 0; i--) { this.up.uniforms.uK.value = i > 3 ? 1.15 : .95; this.draw(this.up, C[i], C[i - 1]); }
    this.last.uniforms.uGlow.value = C[0].texture; this.last.uniforms.uK.value = this.strength;
    this.draw(this.last, this.target, null);
    R.autoClear = true;
  }
}
