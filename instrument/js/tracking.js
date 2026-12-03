// MediaPipe Hand Landmarker, web build. Pinned versions: the page must keep
// working on a static host without anyone touching it.
import { FilesetResolver, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/vision_bundle.mjs';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let files = null;

async function create(delegate, numHands) {
  files = files || await FilesetResolver.forVisionTasks(WASM);
  return HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO',
    numHands,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

// WebGL drawn in software (SwiftShader, llvmpipe) makes the GPU delegate far
// slower than the CPU one: 540 ms a frame against ~20 ms, measured in headless
// Chromium. Browsers fall back to it when the real GPU is blocklisted.
function softwareGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '';
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return true;
  }
}

export class Tracker {
  static async load(numHands) {
    const t = new Tracker();
    t.numHands = numHands;
    t.tried = new Set();
    const first = softwareGL() ? 'CPU' : 'GPU';
    try {
      await t.use(first);
    } catch (e) {
      console.warn(`${first} delegate unavailable`, e);
      await t.use(first === 'GPU' ? 'CPU' : 'GPU');
    }
    return t;
  }

  async use(delegate) {
    const next = await create(delegate, this.numHands);
    if (this.landmarker) this.landmarker.close();
    this.landmarker = next;
    this.delegate = delegate;
    this.tried.add(delegate);
  }

  // Called with each frame's model time. If the first delegate is slow, try
  // the other one, then keep whichever measured faster.
  observe(ms) {
    if (this.settled || this.switching) return;
    (this.times = this.times || []).push(ms);
    if (this.times.length < 30) return;
    const sorted = [...this.times].sort((a, b) => a - b);
    this.times = [];
    (this.speed = this.speed || {})[this.delegate] = sorted[sorted.length >> 1];
    const other = this.delegate === 'GPU' ? 'CPU' : 'GPU';
    const move = !this.tried.has(other) ? this.speed[this.delegate] > 45
      : this.speed[other] < this.speed[this.delegate];
    if (!move) { this.settled = true; return; }
    this.switching = true;
    this.use(other)
      .catch(e => { console.warn(`${other} delegate unavailable`, e); this.settled = true; })
      .finally(() => { this.switching = false; if (this.tried.size === 2 && this.speed[other] !== undefined) this.settled = true; });
  }

  async setNumHands(n) {
    if (n === this.numHands) return;
    this.numHands = n;
    await this.landmarker.setOptions({ numHands: n });
  }

  // Some browsers build the GPU graph fine and then fail on the first frame;
  // fall back to CPU once rather than leaving the player with nothing.
  async detect(video, ms) {
    try {
      return this.landmarker.detectForVideo(video, ms);
    } catch (e) {
      if (this.delegate !== 'GPU') throw e;
      console.warn('GPU detection failed, switching to CPU', e);
      await this.use('CPU');
      return this.landmarker.detectForVideo(video, ms);
    }
  }
}
