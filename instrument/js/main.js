import { Instrument } from './synth.js';
import { Tracker } from './tracking.js';
import { EdgeView } from './edges.js';
import {
  measureHand, assignHands, Performer, NOTES, CHORD_NAMES, noteName, HEIGHT_LOW, HEIGHT_HIGH,
} from './gestures.js';

const $ = id => document.getElementById(id);
// ?embed: running inside the Work page's panel. The panel has its own close and
// full-screen buttons, and the visitor already pressed Play there.
const EMBED = new URLSearchParams(location.search).has('embed');
if (EMBED) for (const id of ['home', 'exit', 'info']) document.getElementById(id).hidden = true;
const video = $('cam'), canvas = $('view'), g = canvas.getContext('2d');

// Report errors and a heartbeat to serve.py's /log, which prints them.
// Only serve.py (port 8443) listens; on finalanimal.com it stays silent.
const REPORT = location.port === '8443';
function report(kind, data) {
  if (!REPORT) return;
  try {
    fetch('log', { method: 'POST', keepalive: true, body: JSON.stringify({ kind, t: Math.round(performance.now()), ...data }) })
      .catch(() => {});
  } catch { /* no fetch */ }
}
const errText = e => (e && (e.stack || e.message)) || String(e);
window.addEventListener('error', e => report('error', { msg: errText(e.error || e.message) }));
window.addEventListener('unhandledrejection', e => report('rejection', { msg: errText(e.reason) }));
report('load', { ua: navigator.userAgent, cores: navigator.hardwareConcurrency, mem: navigator.deviceMemory });

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// A phone is a touch screen that's small; that decides the default mode and
// a lighter camera. Everything else adapts on its own.
const isPhone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;
let mode = store.get('hands.mode') || (isPhone ? 'one' : 'two');

const COLORS = { melody: '#ffb454', chord: '#5ad1e6', fg: '#f2efe7', dim: '#aaa59a' };
const HOWTO = {
  two: [
    ['melody', 'Right hand plays the tune. Raise it for higher notes and close it to go quiet.'],
    ['melody', 'Pinch thumb and finger for a bell. Twist the hand for vibrato, push it toward the camera to brighten.'],
    ['chord', 'Left hand plays chords, chosen by its height. Open it to swell them in, close it to fade them.'],
    ['chord', 'Move the left hand right for more reverb.'],
  ],
  one: [
    ['melody', 'Your hand plays the tune. Raise it for higher notes and close it to go quiet.'],
    ['melody', 'Pinch thumb and finger for a bell. Twist the hand for vibrato, push it toward the camera to brighten.'],
    ['chord', 'Chords follow the tune on their own.'],
  ],
};

let ctx = null, inst = null, tracker = null, performer = null;
// The theremin's edge filter, in place of the plain camera picture. Its canvas
// is never on the page: draw() copies it into the camera's rectangle.
let edges = null, pulseUntil = 0;
const edgeCanvas = document.createElement('canvas');
let state = { mode };
let running = false, startedAt = 0;

// ---- mode ----
function setMode(m) {
  mode = m;
  store.set('hands.mode', m);
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  if ($('howto')) $('howto').replaceChildren(...HOWTO[m].map(([c, text]) => {
    const li = document.createElement('li');
    li.style.setProperty('--c', COLORS[c]);
    li.textContent = text;
    return li;
  }));
  if (tracker) tracker.setNumHands(m === 'one' ? 1 : 2);
}
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
setMode(mode);

// The model and WASM are ~20 MB; start fetching while the player reads.
const trackerReady = Tracker.load(mode === 'one' ? 1 : 2);
trackerReady.catch(() => {});

function say(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

if (!window.isSecureContext) say('The camera needs HTTPS. Open this page over https:// or on localhost.', true);

// ---- start: everything audio happens inside the tap, for iOS ----
$('go').addEventListener('click', async () => {
  $('go').disabled = true;
  try {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    // iOS: play through the silent switch, like a music app.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older Safari */ }
    ctx.resume();
    const unlock = ctx.createBufferSource();
    unlock.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    unlock.connect(ctx.destination);
    unlock.start();

    say('Asking for the camera…');
    const camera = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: isPhone ? 640 : 960 },
        height: { ideal: isPhone ? 480 : 540 },
        frameRate: { ideal: isPhone ? 30 : 60 },
      },
    });
    const worklet = ctx.audioWorklet.addModule(new URL('./fx-worklet.js', import.meta.url));
    video.srcObject = await camera;
    await video.play();
    say('Loading hand tracking…');
    [tracker] = await Promise.all([trackerReady, worklet]);
    await tracker.setNumHands(mode === 'one' ? 1 : 2);

    inst = new Instrument(ctx);
    performer = new Performer(inst);
    performer.onBell = (t, hand) => { rings.push({ t: performance.now(), hand }); pulseUntil = performance.now() + 120; };
    try { edges = new EdgeView(edgeCanvas); } catch (e) { console.warn('edge filter unavailable, showing the plain camera', e); }
    $('start').hidden = true;
    $('home').hidden = true;
    $('bar').hidden = false;
    running = true;
    nextFrame();
    requestAnimationFrame(draw);
    startedAt = performance.now();
  } catch (e) {
    console.error(e);
    $('go').disabled = false;
    const name = e && e.name;
    if (name === 'NotAllowedError') say('Camera permission was refused. Allow it in the browser’s site settings and tap again.', true);
    else if (name === 'NotFoundError' || name === 'OverconstrainedError') say('No camera found.', true);
    else if (name === 'NotReadableError') say('The camera is in use by another app.', true);
    else say('Could not start: ' + (e && e.message || e), true);
  }
});

// Anything that stops the audio (a phone call, a background tab) is undone by a tap.
canvas.addEventListener('pointerdown', () => { if (ctx && ctx.state !== 'running') ctx.resume(); });
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else ctx.resume();
});

$('info').addEventListener('click', () => {
  const on = $('stats').hidden;
  $('stats').hidden = !on;
  $('info').setAttribute('aria-pressed', String(on));
});

// ---- tracking: once per camera frame ----
const stats = { frames: 0, fps: 0, fpsT: performance.now(), infer: [], pipe: [], log: [] };
let lastTs = 0, lastT = 0, lastVideoTime = -1;

function nextFrame() {
  if (!running) return;
  if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback((now, meta) => onFrame(meta));
  else requestAnimationFrame(poll);
}

function poll() {
  if (video.currentTime !== lastVideoTime) { lastVideoTime = video.currentTime; onFrame(null); }
  else nextFrame();
}

// Whatever happens inside a frame, ask for the next one: a throw here used to
// end tracking for good and leave the last note sounding.
async function onFrame(meta) {
  try {
    await trackFrame(meta);
  } catch (e) {
    console.error(e);
    report('frame-error', { msg: errText(e) });
  }
  lastFrameAt = performance.now();
  nextFrame();
}

async function trackFrame(meta) {
  if (document.hidden || video.readyState < 2) return;
  if (edges) edges.update(video);   // once per camera frame, as theremin.py does
  const t0 = performance.now();
  const ts = Math.max(t0, lastTs + 1);
  lastTs = ts;
  let result;
  result = await tracker.detect(video, ts);
  const t1 = performance.now();
  const aspect = video.videoWidth / video.videoHeight;
  const hands = result.landmarks.map((lm, i) =>
    measureHand(lm, result.worldLandmarks[i], result.handedness[i][0].categoryName, aspect));
  const dt = lastT ? Math.min((t1 - lastT) / 1000, 0.2) : 1 / 30;
  lastT = t1;
  state = performer.update(assignHands(hands, mode), mode, t1 / 1000, dt);

  // Timing. captureTime is when the camera delivered the frame (Chrome,
  // Safari); without it, the frame's arrival is the best we know.
  const cap = meta && meta.captureTime ? meta.captureTime : (meta && meta.receiveTime) || t0;
  stats.frames++;
  push(stats.infer, t1 - t0);
  tracker.observe(t1 - t0);
  push(stats.pipe, t1 - cap);
  if (t1 - stats.fpsT >= 1000) {
    stats.fps = stats.frames * 1000 / (t1 - stats.fpsT);
    stats.frames = 0;
    stats.fpsT = t1;
  }
  push(stats.log, {
    cap, t0, t1, audio: ctx.currentTime, hands: hands.length,
    lead: state.right ? state.right.amp : 0, note: state.noteIdx, chord: state.chordIdx,
    pad: state.left ? state.left.amp : (state.autoChord !== undefined && state.right ? state.right.amp : 0),
  }, 4000);
}

// Heartbeat: if frames stop arriving while this keeps ticking, tracking is
// stuck rather than the whole page.
let lastFrameAt = 0, lastDrawAt = 0;
setInterval(() => {
  if (!running) return;
  const now = performance.now();
  report('beat', {
    fps: +stats.fps.toFixed(1), model: +median(stats.infer).toFixed(0), delegate: tracker.delegate,
    frameAge: Math.round(now - lastFrameAt), drawAge: Math.round(now - lastDrawAt),
    note: state.noteIdx, lead: state.right ? +state.right.amp.toFixed(2) : 0,
    audio: ctx.state, cam: cameraFps(2000).toFixed(0),
  });
}, 2000);

// ---- camera speed ----
// Webcams on auto-exposure slow down in dim rooms to gather light: this
// laptop's gives 10 fps at night, and a frame every 100 ms is most of the
// instrument's lag. Forcing a short manual exposure got 31 fps but a black
// picture (its gain drops too), so the page just tells the player instead.
function cameraFps(ms) {
  const caps = stats.log.filter(f => f.cap > performance.now() - ms).map(f => f.cap);
  if (caps.length < 5) return 0;
  const d = caps.slice(1).map((c, i) => c - caps[i]).sort((a, b) => a - b);
  return 1000 / d[d.length >> 1];
}

function push(arr, v, max = 120) { arr.push(v); if (arr.length > max) arr.shift(); }
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

function audioLatency() {
  // What the browser says sits between scheduling a change and hearing it.
  return ((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000 + 128 / ctx.sampleRate * 1000;
}

// Handy for testing from the console or a script.
window.hands = { stats, get state() { return state; }, get ctx() { return ctx; }, get inst() { return inst; },
  get tracker() { return tracker; }, audioLatency: () => ctx && audioLatency() };

// ---- drawing ----
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const rings = [];
let dpr = 1, W = 0, H = 0;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (w !== canvas.width || h !== canvas.height) { canvas.width = w; canvas.height = h; }
  W = w; H = h;
}

function frameRect() {
  const vw = video.videoWidth || 4, vh = video.videoHeight || 3;
  const s = Math.min(W / vw, H / vh);
  const w = vw * s, h = vh * s;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

const bandY = (r, h) => r.y + r.h * (HEIGHT_HIGH - h * (HEIGHT_HIGH - HEIGHT_LOW));

function text(str, x, y, size, color, align = 'left', weight = 500) {
  g.font = `${weight} ${size * dpr}px "Schibsted Grotesk", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(str, x, y);
}

function alpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

function drawHand(r, hand, color, amp) {
  const P = i => [r.x + (1 - hand.lm[i].x) * r.w, r.y + hand.lm[i].y * r.h];
  g.lineWidth = 2 * dpr;
  g.lineCap = 'round';
  g.strokeStyle = alpha(color, 0.85);
  g.beginPath();
  for (const [a, b] of BONES) { const [x1, y1] = P(a), [x2, y2] = P(b); g.moveTo(x1, y1); g.lineTo(x2, y2); }
  g.stroke();
  g.fillStyle = COLORS.fg;
  for (let i = 0; i < 21; i++) { const [x, y] = P(i); g.beginPath(); g.arc(x, y, 2.2 * dpr, 0, 7); g.fill(); }
  // The palm marker fills as the hand opens: full = sounding, hollow = silent.
  const [px, py] = [r.x + hand.x * r.w, r.y + hand.y * r.h];
  const rad = Math.max(14, 55 * hand.size * r.h / H) * dpr;
  g.beginPath(); g.arc(px, py, rad, 0, 7);
  g.fillStyle = alpha(color, 0.12 + 0.55 * amp); g.fill();
  g.lineWidth = 2.5 * dpr; g.strokeStyle = color; g.stroke();
  return [px, py, rad];
}

function drawLadder(r, s) {
  const x = r.x + r.w - 44 * dpr;
  const top = bandY(r, 1), bot = bandY(r, 0);
  g.strokeStyle = 'rgba(233,237,243,0.25)'; g.lineWidth = 2 * dpr;
  g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.stroke();
  const active = s.right ? s.noteIdx : -1;
  NOTES.forEach((n, i) => {
    const y = bandY(r, i / (NOTES.length - 1));
    const on = i === active;
    g.fillStyle = on ? COLORS.melody : 'rgba(233,237,243,0.5)';
    g.beginPath(); g.arc(x, y, (on ? 6 : 3) * dpr, 0, 7); g.fill();
    if (on || i % 5 === 0) text(noteName(n), x + 12 * dpr, y, on ? 15 : 11, on ? COLORS.melody : COLORS.dim, 'left', on ? 700 : 500);
  });
  return x;
}

function drawChords(r, s, auto) {
  const x = r.x + 20 * dpr;
  CHORD_NAMES.forEach((name, i) => {
    const on = i === s.chordIdx && (s.left || (auto && s.right));
    const y = bandY(r, i / (CHORD_NAMES.length - 1));
    const size = on ? 22 : 15;
    g.fillStyle = on ? alpha(COLORS.chord, 0.22) : 'rgba(233,237,243,0.06)';
    const bw = 46 * dpr, bh = 30 * dpr;
    g.beginPath(); g.roundRect ? g.roundRect(x, y - bh / 2, bw, bh, 8 * dpr) : g.rect(x, y - bh / 2, bw, bh); g.fill();
    text(name, x + bw / 2, y, size, on ? COLORS.chord : COLORS.dim, 'center', on ? 700 : 500);
  });
  if (auto) text('auto', x + 23 * dpr, bandY(r, 1) - 30 * dpr, 11, COLORS.dim, 'center');
}

// The meters and the hint along the bottom are drawn at BOTTOM times their
// first size, so they read from where you stand.
const BOTTOM = 2;

function meter(x, y, w, label, v, color) {
  g.fillStyle = 'rgba(233,237,243,0.12)';
  g.fillRect(x, y, w, 5 * BOTTOM * dpr);
  g.fillStyle = color;
  g.fillRect(x, y, w * v, 5 * BOTTOM * dpr);
  text(label, x, y - 10 * BOTTOM * dpr, 11 * BOTTOM, COLORS.dim);
}

// Centred text shrunk only if it wouldn't fit across the frame (phones).
function fitText(str, x, y, size, maxW, color, weight) {
  g.font = `${weight} ${size * dpr}px "Schibsted Grotesk", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const w = g.measureText(str).width;
  text(str, x, y, w > maxW ? size * maxW / w : size, color, 'center', weight);
}

function draw() {
  if (!running) return;
  resize();
  g.fillStyle = '#080808';
  g.fillRect(0, 0, W, H);
  const r = frameRect();
  const s = state;
  const now = performance.now();
  if (edges && edges.w) {
    // Already mirrored inside the filter. Brightens with the tune, flashes on a bell.
    if (edgeCanvas.width !== edges.w || edgeCanvas.height !== edges.h) { edgeCanvas.width = edges.w; edgeCanvas.height = edges.h; }
    const lift = s.right ? s.right.amp : 0;
    edges.draw(lift, Math.max(0, (pulseUntil - now) / 120) * Math.max(lift, 0.5));
    g.fillStyle = '#000';
    g.fillRect(r.x, r.y, r.w, r.h);
    g.drawImage(edgeCanvas, r.x, r.y, r.w, r.h);
  } else if (video.readyState >= 2) {
    g.save();
    g.translate(r.x + r.w, r.y);
    g.scale(-1, 1);
    g.drawImage(video, 0, 0, r.w, r.h);
    g.restore();
    g.fillStyle = 'rgba(11,13,18,0.5)';
    g.fillRect(r.x, r.y, r.w, r.h);
  }

  // The usable height band, faintly.
  g.fillStyle = 'rgba(233,237,243,0.035)';
  g.fillRect(r.x, bandY(r, 1), r.w, bandY(r, 0) - bandY(r, 1));

  const ladderX = drawLadder(r, s);
  drawChords(r, s, mode === 'one');

  if (s.left) {
    const [px, py, rad] = drawHand(r, s.left.hand, COLORS.chord, s.left.amp);
    text(CHORD_NAMES[s.chordIdx], px, py - rad - 18 * dpr, 22, COLORS.chord, 'center', 700);
    meter(r.x + 20 * dpr, r.y + r.h - 20 * BOTTOM * dpr, Math.min(160 * BOTTOM * dpr, r.w * 0.3), 'reverb', s.left.mix, COLORS.chord);
  }
  if (s.right) {
    const [px, py, rad] = drawHand(r, s.right.hand, COLORS.melody, s.right.amp);
    const ny = bandY(r, s.noteIdx / (NOTES.length - 1));
    g.strokeStyle = alpha(COLORS.melody, 0.15 + 0.5 * s.right.amp);
    g.lineWidth = 1.5 * dpr;
    g.setLineDash([4 * dpr, 6 * dpr]);
    g.beginPath(); g.moveTo(px + rad, py); g.lineTo(ladderX - 8 * dpr, ny); g.stroke();
    g.setLineDash([]);
    text(noteName(NOTES[s.noteIdx]), px, py - rad - 18 * dpr, 22, s.right.amp > 0.05 ? COLORS.melody : COLORS.dim, 'center', 700);
    const mw = Math.min(120 * BOTTOM * dpr, r.w * 0.22);
    const mx = r.x + r.w - mw - 90 * dpr, my = r.y + r.h - 20 * BOTTOM * dpr;
    meter(mx, my, mw, 'brightness', s.right.bright, COLORS.melody);
    meter(mx, my - 30 * BOTTOM * dpr, mw, 'vibrato', s.right.vib, COLORS.melody);
  }

  // Bell strikes: a ring that opens out from the pinch.
  while (rings.length && now - rings[0].t > 700) rings.shift();
  for (const ring of rings) {
    if (!ring.hand) continue;
    const k = (now - ring.t) / 700;
    const lm = ring.hand.lm;
    const x = r.x + (1 - (lm[4].x + lm[8].x) / 2) * r.w, y = r.y + (lm[4].y + lm[8].y) / 2 * r.h;
    g.strokeStyle = `rgba(255,255,255,${1 - k})`;
    g.lineWidth = 3 * dpr * (1 - k) + 0.5;
    g.beginPath(); g.arc(x, y, (10 + 70 * k) * dpr, 0, 7); g.stroke();
  }

  // What to do next, when it isn't obvious.
  let hint = '';
  if (!s.right && !s.left) hint = mode === 'one' ? 'Hold a hand up to the camera' : 'Hold both hands up to the camera';
  else if (mode === 'two' && !s.left) hint = 'Now add your left hand for chords';
  else if (mode === 'two' && !s.right) hint = 'Now add your right hand for the tune';
  if (hint) fitText(hint, W / 2, r.y + r.h - 95 * BOTTOM * dpr, 17 * BOTTOM, r.w - 32 * dpr, COLORS.fg, 600);
  if (now - startedAt > 3000 && now % 12000 < 6000 && cameraFps(2000) > 0 && cameraFps(2000) < 18) {
    text('The camera is slow in this light. More light makes it respond faster.', W / 2, r.y + 22 * dpr, 13, COLORS.dim, 'center');
  }
  if (ctx && ctx.state !== 'running') text('Tap to resume sound', W / 2, H / 2, 20, COLORS.fg, 'center', 700);

  if (!$('stats').hidden) {
    const inf = median(stats.infer), pipe = median(stats.pipe), aud = audioLatency();
    $('stats').textContent =
      `tracking   ${stats.fps.toFixed(0)} fps (${tracker.delegate})\n` +
      `model      ${inf.toFixed(0)} ms\n` +
      `frame->ctl ${pipe.toFixed(0)} ms\n` +
      `audio out  ${aud.toFixed(0)} ms\n` +
      `total      ~${(pipe + aud).toFixed(0)} ms + camera\n` +
      `camera     ${video.videoWidth}x${video.videoHeight} at ${cameraFps(2000).toFixed(0)} fps`;
  }
  lastDrawAt = performance.now();
  requestAnimationFrame(draw);
}

// Also resume sound from the top-bar buttons, which sit over the canvas.
$('bar').addEventListener('pointerdown', () => { if (ctx && ctx.state !== 'running') ctx.resume(); });

if (EMBED) $('go').click();
