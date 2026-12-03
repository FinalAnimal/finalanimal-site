// The hand theremin's backdrop (mediapipe-osc/visuals.py, EdgeView) in WebGL:
// webcam -> blur -> edges -> phosphor trails -> glow, in one colour on black.
// main.js renders it at the camera's own size and draws it where the camera
// picture used to go, so the tracked hands still sit on the image exactly.
//
// theremin.py does it in OpenCV: GaussianBlur 5x5, Canny(low, high), dilate
// to `thickness`, then a running accumulator that decays by `trails` each
// camera frame and keeps the brighter of old and new -- the feedback loop you'd
// build round an Edge TOP in TouchDesigner. Here Canny is approximated by
// Sobel + non-maximum suppression + a soft low/high threshold (no hysteresis
// tracing), which draws the same thin contours.

const VERT = `
attribute vec2 p;
varying vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const PASSES = {
  // Grey + 5x5 Gaussian (sigma ~1.1, OpenCV's default for ksize 5). Mirrors x
  // so the picture matches the player, like a mirror.
  blur: `
precision mediump float;
varying vec2 uv; uniform sampler2D src; uniform vec2 px;
void main() {
  float k[5]; k[0] = 1.0; k[1] = 4.0; k[2] = 6.0; k[3] = 4.0; k[4] = 1.0;
  float sum = 0.0;
  for (int i = 0; i < 5; i++) for (int j = 0; j < 5; j++) {
    vec2 o = vec2(float(i - 2), float(j - 2)) * px;
    vec3 c = texture2D(src, vec2(1.0 - uv.x, 1.0 - uv.y) + o).rgb;
    sum += dot(c, vec3(0.299, 0.587, 0.114)) * k[i] * k[j];
  }
  gl_FragColor = vec4(vec3(sum / 256.0), 1.0);
}`,
  // Sobel. r = L1 magnitude / 8 (Canny's default norm, scaled into 0..1),
  // gb = gradient direction, packed.
  sobel: `
precision mediump float;
varying vec2 uv; uniform sampler2D src; uniform vec2 px;
float g(float x, float y) { return texture2D(src, uv + vec2(x, y) * px).r; }
void main() {
  float gx = -g(-1.,-1.) - 2.*g(-1.,0.) - g(-1.,1.) + g(1.,-1.) + 2.*g(1.,0.) + g(1.,1.);
  float gy = -g(-1.,-1.) - 2.*g(0.,-1.) - g(1.,-1.) + g(-1.,1.) + 2.*g(0.,1.) + g(1.,1.);
  float m = abs(gx) + abs(gy);
  vec2 d = m > 0.0 ? normalize(vec2(gx, gy)) : vec2(0.0);
  gl_FragColor = vec4(m / 8.0, d * 0.5 + 0.5, 1.0);
}`,
  // Non-maximum suppression along the gradient, then a soft Canny threshold.
  // low/high are Canny's, in 0..255 grey units as theremin.py takes them.
  edge: `
precision mediump float;
varying vec2 uv; uniform sampler2D src; uniform vec2 px; uniform vec2 thresh;
void main() {
  vec4 c = texture2D(src, uv);
  vec2 d = c.gb * 2.0 - 1.0;
  float a = texture2D(src, uv + d * px).r, b = texture2D(src, uv - d * px).r;
  float m = (c.r >= a && c.r >= b) ? c.r * 8.0 * 255.0 : 0.0;
  gl_FragColor = vec4(vec3(smoothstep(thresh.x, thresh.y, m)), 1.0);
}`,
  // Dilate to 2 px (theremin's default thickness), then the trail feedback:
  // accum = max(accum * decay, edges).
  accum: `
precision mediump float;
varying vec2 uv; uniform sampler2D src; uniform sampler2D prev; uniform vec2 px; uniform float decay;
void main() {
  float e = max(max(texture2D(src, uv).r, texture2D(src, uv + vec2(px.x, 0.)).r),
                max(texture2D(src, uv + vec2(0., px.y)).r, texture2D(src, uv + px).r));
  float old = texture2D(prev, uv).r * decay;
  gl_FragColor = vec4(vec3(max(old, e)), 1.0);
}`,
  // One direction of the halo's Gaussian (sigma 7 px at the camera's size).
  glow: `
precision mediump float;
varying vec2 uv; uniform sampler2D src; uniform vec2 dir;
void main() {
  float sum = 0.0, w = 0.0;
  for (int i = -10; i <= 10; i++) {
    float f = float(i) * 2.0;
    float k = exp(-f * f / 98.0);
    sum += texture2D(src, uv + dir * f).r * k; w += k;
  }
  gl_FragColor = vec4(vec3(sum / w), 1.0);
}`,
  // intensity = clip(core + halo * glow) * gain, in the colour. Covers the
  // screen (crops, never letterboxes).
  show: `
precision mediump float;
varying vec2 uv; uniform sampler2D core; uniform sampler2D halo;
uniform vec2 scale; uniform vec3 color; uniform float glow; uniform float gain;
void main() {
  vec2 t = (uv - 0.5) * scale + 0.5;
  float i = clamp(texture2D(core, t).r + texture2D(halo, t).r * glow, 0.0, 1.0) * gain;
  gl_FragColor = vec4(color * i, 1.0);
}`,
};

export const COLORS = {           // theremin.py's, RGB
  cyan: [120, 230, 255], green: [160, 255, 130], amber: [255, 190, 60],
  magenta: [220, 120, 255], white: [245, 245, 245],
};

export class EdgeView {
  constructor(canvas, { color = 'cyan', low = 60, high = 160, trails = 0.8, glow = 0.6 } = {}) {
    const gl = this.gl = canvas.getContext('webgl', { antialias: false, alpha: false });
    if (!gl) throw new Error('WebGL is not available');
    this.canvas = canvas;
    Object.assign(this, { color, low, high, trails, glow });
    this.trailDecay = trails || 0.8;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.prog = {};
    for (const [name, frag] of Object.entries(PASSES)) this.prog[name] = this.link(VERT, frag);

    this.video = this.texture();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.w = this.h = 0;
  }

  link(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  texture() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  target(w, h) {
    const gl = this.gl, tex = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb };
  }

  // Working buffers at the camera's size, capped at 960 wide like theremin's frames.
  size(vw, vh) {
    const s = Math.min(1, 960 / vw);
    const w = Math.round(vw * s), h = Math.round(vh * s);
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.t = {};
    for (const n of ['grey', 'grad', 'edge', 'accA', 'accB', 'haloA', 'haloB']) this.t[n] = this.target(w, h);
  }

  pass(name, out, inputs, uniforms = {}) {
    const gl = this.gl, p = this.prog[name];
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fb : null);
    if (out) gl.viewport(0, 0, this.w, this.h);
    else gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    Object.entries(inputs).forEach(([u, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(p, u), i);
    });
    for (const [u, v] of Object.entries(uniforms)) {
      const loc = gl.getUniformLocation(p, u);
      if (typeof v === 'number') gl.uniform1f(loc, v);
      else if (v.length === 2) gl.uniform2fv(loc, v);
      else gl.uniform3fv(loc, v);
    }
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // Once per camera frame: new edges into the trail accumulator.
  update(video) {
    if (video.readyState < 2 || !video.videoWidth) return;
    this.size(video.videoWidth, video.videoHeight);
    const gl = this.gl, t = this.t, px = [1 / this.w, 1 / this.h];
    gl.bindTexture(gl.TEXTURE_2D, this.video);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    this.pass('blur', t.grey, { src: this.video }, { px: [1 / video.videoWidth, 1 / video.videoHeight] });
    this.pass('sobel', t.grad, { src: t.grey.tex }, { px });
    this.pass('edge', t.edge, { src: t.grad.tex }, { px, thresh: [this.low, this.high] });
    this.pass('accum', t.accB, { src: t.edge.tex, prev: t.accA.tex }, { px, decay: this.trails });
    [t.accA, t.accB] = [t.accB, t.accA];
    this.pass('glow', t.haloA, { src: t.accA.tex }, { dir: [px[0], 0] });
    this.pass('glow', t.haloB, { src: t.haloA.tex }, { dir: [0, px[1]] });
  }

  // Every screen frame. lift (0-1) brightens with the lead's level; pulse
  // (0-1) is the flash on a bell, as theremin.py flashes on a new note.
  draw(lift = 0, pulse = 0) {
    const gl = this.gl, c = this.canvas;
    if (!this.t) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    const va = this.w / this.h, sa = c.width / c.height;
    const scale = va > sa ? [sa / va, 1] : [1, va / sa];
    const gain = (0.55 + 0.45 * lift) * (1 + 1.2 * pulse);
    this.pass('show', null, { core: this.t.accA.tex, halo: this.t.haloB.tex }, {
      scale, color: COLORS[this.color].map(v => v / 255), glow: this.glow, gain,
    });
  }
}
