// The shared effect from v1's \leapFx, run on the audio thread:
//   wet = FreeVerb2(inL, inR, mix 1, room 0.85, damp 0.4)
//   wet = wet + CombL(wet, 0.375 s, decay 3 s) * 0.3
//   out = wet * mix
// The reverb is a port of SuperCollider's own FreeVerb2_next (ReverbUGens.cpp),
// not textbook Freeverb: SC sums the input to mono, has no x3 wet gain, keeps
// the delay lengths in samples whatever the sample rate, and its damping and
// allpass stages read the previous sample's tap. Checked against an NRT render
// by test/compare_sc.py.

const COMBS_L = [1617, 1557, 1491, 1422, 1277, 1116, 1188, 1356];
const COMBS_R = [1640, 1580, 1514, 1445, 1300, 1139, 1211, 1379];
const ALLPASS_L = [556, 441, 341, 225];
const ALLPASS_R = [579, 464, 364, 248];

class Side {
  constructor(combs, allpasses) {
    this.combs = combs.map(n => ({ buf: new Float32Array(n), i: 0, tap: 0, store: 0 }));
    this.aps = allpasses.map(n => ({ buf: new Float32Array(n), i: 0, tap: 0 }));
  }

  run(x, feedback, damp) {
    let sum = 0;
    for (const c of this.combs) {
      if (++c.i === c.buf.length) c.i = 0;
      const t = c.buf[c.i];
      c.store = (1 - damp) * c.tap + damp * c.store;
      c.buf[c.i] = x + feedback * c.store;
      c.tap = t;
      sum += t;
    }
    let y = sum;
    for (const a of this.aps) {
      if (++a.i === a.buf.length) a.i = 0;
      const t = a.buf[a.i];
      a.buf[a.i] = 0.5 * a.tap + y;
      a.tap = t;
      y = t - y;
    }
    return y;
  }
}

class Echo {
  // CombL with a fixed delay: y[n] = x[n-d] + fb * y[n-d]
  constructor(n, fb) { this.buf = new Float32Array(n); this.i = 0; this.fb = fb; }
  run(x) {
    const y = this.buf[this.i];
    this.buf[this.i] = x + this.fb * y;
    if (++this.i === this.buf.length) this.i = 0;
    return y;
  }
}

class LeapFx extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'mix', defaultValue: 0.3, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }

  constructor(options) {
    super();
    const o = options.processorOptions || {};
    const room = o.room ?? 0.85, damp = o.damp ?? 0.4;
    this.feedback = 0.7 + 0.28 * room;
    this.damp = 0.4 * damp;
    this.left = new Side(COMBS_L, ALLPASS_L);
    this.right = new Side(COMBS_R, ALLPASS_R);
    const delay = 0.375, decay = 3;
    const fb = Math.pow(0.001, delay / decay);
    this.echoL = new Echo(Math.round(delay * sampleRate), fb);
    this.echoR = new Echo(Math.round(delay * sampleRate), fb);
  }

  process(inputs, outputs, params) {
    const input = inputs[0], out = outputs[0];
    const inL = input[0], inR = input[1] || input[0];
    const outL = out[0], outR = out[1];
    const mix = params.mix[0];
    const { feedback, damp } = this;
    for (let s = 0; s < outL.length; s++) {
      const x = inL ? 0.015 * (inL[s] + inR[s]) : 0;
      let l = this.left.run(x, feedback, damp);
      let r = this.right.run(x, feedback, damp);
      l += this.echoL.run(l) * 0.3;
      r += this.echoR.run(r) * 0.3;
      outL[s] = l * mix;
      outR[s] = r * mix;
    }
    return true;
  }
}

registerProcessor('leap-fx', LeapFx);
