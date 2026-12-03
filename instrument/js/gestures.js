// Hands -> instrument. The musical design is leap-instrument v1; the gesture
// ranges follow main's wider ones, restated for a webcam: normalised image
// coordinates instead of millimetres, and hand size standing in for depth.

import { midicps } from './synth.js';

// ---- ranges (the webcam equivalents of instrument.scd's constants) ----
// Height: the middle of the frame, as in theremin.py. The top and bottom
// edges are where hands get cropped and tracking goes unreliable. Main widened
// the Leap's height range to 80-500 mm; the webcam's band is already arm-sized.
export const HEIGHT_LOW = 0.15, HEIGHT_HIGH = 0.85;   // image y, from the top
const HYSTERESIS = 0.65;                              // of a step, as v1
// Depth has no absolute scale on a webcam, so it's read as hand size relative
// to where this player usually holds that hand (a slow running average).
// DEPTH_SPAN is the size ratio across the whole range: 2.3x is roughly a hand
// moving from 30 to 70 cm, main's +-200 mm around a comfortable distance.
const DEPTH_SPAN = Math.log(2.3);
const DEPTH_SETTLE = 15;                              // s, running-average time constant
// Right-hand pan across the (mirrored) frame; main's +-300 mm.
const PAN_LEFT = 0.1, PAN_RIGHT = 0.9;
// Left-hand reverb, dry at the far left to wet just right of centre;
// main's -400 .. 150 mm.
const VERB_DRY = 0.1, VERB_WET = 0.6;
// Vibrato from twisting the palm (|palm normal x|). Main used 0.25-0.95 on the
// Leap; a palm held up to a webcam already reads ~0.15-0.33, so start later.
const ROLL_LOW = 0.4, ROLL_HIGH = 0.95;
// Fist: tip-to-wrist / knuckle-to-wrist over the middle, ring and little
// fingers. Measured on MediaPipe's test photos: open 1.6-2.0, fist 0.75-0.9.
// The index is left out so pinching doesn't count as closing the hand.
const CURL_OPEN = 1.6, CURL_FIST = 0.95;
// Pinch: thumb-to-index gap over palm length. Strike below PINCH_ON, re-arm
// above PINCH_OFF (v1: strength > 0.85 strikes, < 0.5 re-arms).
const PINCH_ON = 0.25, PINCH_OFF = 0.5;
// A hand that drops out of tracking for a frame or two isn't gone.
const GRACE = 0.15;                                   // s
// One-hand mode: the reverb has no hand, so it sits where v1's rested.
const ONE_HAND_MIX = 0.4;

// ---- v1's notes and chords ----
const SCALE = [0, 3, 5, 7, 10];
export const NOTES = Array.from({ length: 15 }, (_, i) => 50 + SCALE[i % 5] + 12 * Math.floor(i / 5));
export const CHORDS = [[50, 53, 57, 62], [46, 50, 53, 58], [53, 57, 60, 65], [48, 52, 55, 60]];
export const CHORD_NAMES = ['Dm', 'B♭', 'F', 'C'];
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const noteName = m => NAMES[m % 12] + (Math.floor(m / 12) - 1);
// One-hand mode picks the chord for the melody: keep the current chord while
// it contains the note, otherwise move to this one.
const CHORD_FOR = { 2: 0, 5: 1, 7: 3, 9: 2, 0: 2 };

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const linlin = (v, a, b, c, d) => c + (d - c) * clamp((v - a) / (b - a));

// ---- measuring one hand ----
const dist = (a, b, sx = 1, sz = 1) =>
  Math.hypot((a.x - b.x) * sx, a.y - b.y, (a.z - b.z) * sz);

// lm: image landmarks (0..1), world: metric landmarks, aspect: width / height.
// Returned x is mirrored, so it matches what the player sees.
export function measureHand(lm, world, label, aspect) {
  const palm = lm[9];
  const size = (dist(lm[0], lm[9], aspect, aspect) + dist(lm[5], lm[17], aspect, aspect)) / 2;
  const curl = [[9, 12], [13, 16], [17, 20]]
    .map(([m, t]) => dist(world[t], world[0]) / dist(world[m], world[0]));
  const meanCurl = curl.reduce((a, b) => a + b) / curl.length;
  const grab = clamp((CURL_OPEN - meanCurl) / (CURL_OPEN - CURL_FIST));
  const pinch = dist(world[4], world[8]) / dist(world[0], world[9]);
  const a = world[5], b = world[17], w = world[0];
  const ax = a.x - w.x, ay = a.y - w.y, az = a.z - w.z;
  const bx = b.x - w.x, by = b.y - w.y, bz = b.z - w.z;
  const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  const roll = Math.abs(nx) / (Math.hypot(nx, ny, nz) || 1);
  return { x: 1 - palm.x, y: palm.y, size, grab, pinch, roll, label, lm };
}

// Which hand is which. Labels are for the raw (unmirrored) camera frame, which
// is what MediaPipe sees here, so "Right" is the player's right hand.
export function assignHands(hands, mode) {
  if (mode === 'one') return { right: hands[0] || null, left: null };
  if (hands.length >= 2) {
    const [a, b] = hands;
    if (a.label !== b.label) return a.label === 'Right' ? { right: a, left: b } : { right: b, left: a };
    return a.x > b.x ? { right: a, left: b } : { right: b, left: a };   // same label: go by side
  }
  if (hands.length === 1) return hands[0].label === 'Left' ? { right: null, left: hands[0] } : { right: hands[0], left: null };
  return { right: null, left: null };
}

class DepthGauge {
  constructor() { this.center = null; this.age = 0; }
  read(size, dt) {
    const l = Math.log(size);
    if (this.center === null) this.center = l;
    // Settle fast at first, so the first seconds aren't spent at one extreme.
    const tau = this.age < 2 ? 0.4 : DEPTH_SETTLE;
    this.center += (l - this.center) * (1 - Math.exp(-dt / tau));
    this.age += dt;
    return clamp(0.5 + (l - this.center) / DEPTH_SPAN);
  }
}

// Holds the playing state across frames and drives an Instrument.
export class Performer {
  constructor(inst) {
    this.inst = inst;
    this.noteIdx = 0;
    this.chordIdx = 0;
    this.pinched = false;
    this.depth = { right: new DepthGauge(), left: new DepthGauge() };
    this.last = { right: null, left: null };
    this.seen = { right: -1, left: -1 };
    this.state = {};
    this.onBell = null;
  }

  // hands: from assignHands. t: seconds (performance time). Returns what to draw.
  update(hands, mode, t, dt) {
    const inst = this.inst;
    const s = { mode, right: null, left: null, bell: false };

    for (const role of ['right', 'left']) {
      if (hands[role]) { this.last[role] = hands[role]; this.seen[role] = t; }
    }
    const live = role => this.last[role] && t - this.seen[role] <= GRACE ? this.last[role] : null;
    const r = live('right'), l = mode === 'one' ? null : live('left');

    // ---- right hand: melody ----
    if (r) {
      const h = linlin(r.y, HEIGHT_HIGH, HEIGHT_LOW, 0, 1);
      const raw = h * (NOTES.length - 1);
      if (Math.abs(raw - this.noteIdx) > HYSTERESIS) this.noteIdx = Math.round(raw);
      const amp = Math.pow(1 - r.grab, 1.5);
      const bright = this.depth.right.read(r.size, dt);
      const vib = linlin(r.roll, ROLL_LOW, ROLL_HIGH, 0, 1);
      const pan = linlin(r.x, PAN_LEFT, PAN_RIGHT, -0.8, 0.8);
      const note = NOTES[this.noteIdx];
      inst.setLead({ freq: midicps(note), amp, bright, vib, pan });
      if (!this.pinched && r.pinch < PINCH_ON && r.grab < 0.5) {
        this.pinched = true;
        inst.bell(midicps(note + 12));
        s.bell = true;
        if (this.onBell) this.onBell(t, r);
      }
      if (r.pinch > PINCH_OFF) this.pinched = false;
      s.right = { hand: r, height: h, note, amp, bright, vib, pan };
    } else {
      inst.setLead({ amp: 0 });
    }

    // ---- left hand: harmony (or, one-handed, harmony follows the melody) ----
    if (l) {
      const h = linlin(l.y, HEIGHT_HIGH, HEIGHT_LOW, 0, 1);
      const raw = h * (CHORDS.length - 1);
      if (Math.abs(raw - this.chordIdx) > HYSTERESIS) this.chordIdx = Math.round(raw);
      const amp = 1 - l.grab;
      const cutoff = this.depth.left.read(l.size, dt);
      const mix = linlin(l.x, VERB_DRY, VERB_WET, 0.05, 0.9);
      inst.setPad({ notes: CHORDS[this.chordIdx], amp, cutoff });
      inst.setMix(mix);
      s.left = { hand: l, height: h, chord: this.chordIdx, amp, cutoff, mix };
    } else if (mode === 'one' && r) {
      const pc = NOTES[this.noteIdx] % 12;
      if (!CHORDS[this.chordIdx].some(n => n % 12 === pc)) this.chordIdx = CHORD_FOR[pc];
      inst.setPad({ notes: CHORDS[this.chordIdx], amp: s.right.amp, cutoff: s.right.bright });
      inst.setMix(ONE_HAND_MIX);
      s.autoChord = this.chordIdx;
    } else {
      inst.setPad({ amp: 0 });
    }

    s.noteIdx = this.noteIdx;
    s.chordIdx = this.chordIdx;
    this.state = s;
    return s;
  }
}
