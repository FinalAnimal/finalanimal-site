// The v1 instrument (leap-instrument, tag v1, instrument.scd) in Web Audio,
// with the voicing of the cables.gl rebuild (~/projects/cables-hand-instrument,
// Dec 2026), which Conor preferred: Web Audio's own full-level saw and square
// waves, four saw voices in the pad, linear filter ranges, and cables'
// Waveshaper curve as a gentle saturating ceiling. Each section names the
// SynthDef it started from. SuperCollider's `x.lag(t)`
// reaches the target within 60 dB in t seconds; setTargetAtTime takes a time
// constant, which is t / ln(1000).

const LAG = t => t / Math.log(1000);
export const midicps = m => 440 * Math.pow(2, (m - 69) / 12);

// Env.perc's curve: from a to b with SuperCollider curvature c, t in 0..1.
function curveSegment(a, b, c, points) {
  const out = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    out[i] = a + (b - a) * (1 - Math.exp(c * t)) / (1 - Math.exp(c));
  }
  return out;
}

// Filter cutoffs from the 0..1 depth controls, linear as in the cables patch
// (lead 400-6000 Hz, pad 300-3500 Hz; v1 swept 250-7000 and 200-3500 exponentially).
const leadCutoff = b => 400 + 5600 * b;
const padCutoff = c => 300 + 3200 * c;

export class Instrument {
  // js/fx-worklet.js must already be loaded with ctx.audioWorklet.addModule.
  // `fxOptions` (room, damp) overrides the reverb settings; v1 used the defaults.
  constructor(ctx, destination = ctx.destination, fxOptions = {}) {
    this.ctx = ctx;
    const now = ctx.currentTime;

    // cables' Waveshaper (distortion amount 2): (pi + 2) x / (pi + 2 |x|), a
    // gentle saturation that also lifts quiet playing (x1.64 near zero), then
    // its output gain 0.9 and the AudioOutput volume 0.9.
    this.master = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < curve.length; i++) {
      const x = i * 2 / curve.length - 1;
      curve[i] = (Math.PI + 2) * x / (Math.PI + 2 * Math.abs(x));
    }
    shaper.curve = curve;
    const out = ctx.createGain(); out.gain.value = 0.9 * 0.9;
    this.master.connect(shaper).connect(out).connect(destination);
    this.output = this.master;

    // ---- \leapFx ----
    this.fxBus = ctx.createGain();
    this.fxBus.channelCount = 2;
    this.fxBus.channelCountMode = 'explicit';
    this.fx = new AudioWorkletNode(ctx, 'leap-fx', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      processorOptions: fxOptions,
    });
    this.fxBus.connect(this.fx).connect(this.master);

    // ---- \leapLead ----
    // saw(f * [1, 1.006]) * 0.4 + square(f/2) * 0.25 -> resonant lowpass -> pan.
    // v1 used SuperCollider's half-level Saw and a 30% Pulse; the cables
    // version's full-level saw and square drive the filter and ceiling harder.
    const lead = this.lead = {};
    lead.sawA = ctx.createOscillator(); lead.sawA.type = 'sawtooth';
    lead.sawB = ctx.createOscillator(); lead.sawB.type = 'sawtooth';
    lead.sub = ctx.createOscillator(); lead.sub.type = 'square';
    const sawGain = ctx.createGain(); sawGain.gain.value = 0.4;
    const subGain = ctx.createGain(); subGain.gain.value = 0.25;
    lead.filter = ctx.createBiquadFilter();
    lead.filter.type = 'lowpass';
    lead.filter.Q.value = 20 * Math.log10(1 / 0.35);   // Web Audio's lowpass Q is in dB
    lead.filter.frequency.value = leadCutoff(0.5);
    lead.amp = ctx.createGain(); lead.amp.gain.value = 0;
    lead.pan = ctx.createStereoPanner();
    lead.sawA.connect(sawGain); lead.sawB.connect(sawGain);
    lead.sub.connect(subGain);
    sawGain.connect(lead.filter); subGain.connect(lead.filter);
    lead.filter.connect(lead.amp).connect(lead.pan);
    lead.pan.connect(this.master); lead.pan.connect(this.fxBus);
    // Vibrato: f * (1 + SinOsc(5.5) * vib * 0.025), as cents on every oscillator.
    lead.lfo = ctx.createOscillator(); lead.lfo.frequency.value = 5.5;
    lead.vib = ctx.createGain(); lead.vib.gain.value = 0;
    lead.lfo.connect(lead.vib);
    for (const o of [lead.sawA, lead.sawB, lead.sub]) { lead.vib.connect(o.detune); o.start(now); }
    lead.lfo.start(now);
    this.setLeadFreq(midicps(50), now, true);

    // ---- \leapPad ----
    // Four saw voices, one per chord note, a few cents apart and spread
    // -0.6..0.6, each * 0.12 -> lowpass (Q 0.7) -> amp.lag(0.6). Notes glide in
    // pitch (lag 0.6), done here by holding each oscillator on C4 and gliding
    // its detune. (v1: twelve VarSaws, Splay'd * 0.08.)
    const pad = this.pad = { voices: [] };
    pad.filter = ctx.createBiquadFilter();
    pad.filter.type = 'lowpass';
    pad.filter.Q.value = 0.7;
    pad.filter.frequency.value = padCutoff(0.5);
    pad.amp = ctx.createGain(); pad.amp.gain.value = 0;
    pad.filter.connect(pad.amp);
    pad.amp.connect(this.master); pad.amp.connect(this.fxBus);
    const cents = [-5, 3, -2, 6], pans = [-0.6, -0.2, 0.2, 0.6];
    for (let v = 0; v < 4; v++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = midicps(60);
      const g = ctx.createGain(); g.gain.value = 0.12;
      const p = ctx.createStereoPanner(); p.pan.value = pans[v];
      osc.connect(g).connect(p).connect(pad.filter);
      osc.start(now);
      pad.voices.push({ osc, note: v, offset: cents[v] });
    }
    this.setPadNotes([50, 53, 57, 62], now, true);
  }

  setLeadFreq(hz, t = this.ctx.currentTime, immediate = false) {
    const l = this.lead;
    for (const [o, r] of [[l.sawA, 1], [l.sawB, 1.006], [l.sub, 0.5]]) {
      if (immediate) o.frequency.setValueAtTime(hz * r, t);
      else o.frequency.setTargetAtTime(hz * r, t, LAG(0.07));
    }
  }

  // Everything \leapLead takes: freq (Hz), amp 0..1, bright 0..1, vib 0..1, pan -1..1.
  setLead({ freq, amp, bright, vib, pan }, t = this.ctx.currentTime) {
    const l = this.lead;
    if (freq !== undefined) this.setLeadFreq(freq, t);
    if (amp !== undefined) l.amp.gain.setTargetAtTime(amp * 0.35, t, LAG(0.06));
    if (bright !== undefined) l.filter.frequency.setTargetAtTime(leadCutoff(bright), t, LAG(0.1));
    if (vib !== undefined) l.vib.gain.setTargetAtTime(vib * 1200 * Math.log2(1.025), t, LAG(0.2));
    if (pan !== undefined) l.pan.pan.setTargetAtTime(pan, t, LAG(0.1));
  }

  setPadNotes(notes, t = this.ctx.currentTime, immediate = false) {
    for (const v of this.pad.voices) {
      const cents = (notes[v.note] - 60) * 100 + v.offset;
      if (immediate) v.osc.detune.setValueAtTime(cents, t);
      else v.osc.detune.setTargetAtTime(cents, t, LAG(0.6));
    }
  }

  setPad({ notes, amp, cutoff }, t = this.ctx.currentTime) {
    if (notes !== undefined) this.setPadNotes(notes, t);
    if (amp !== undefined) this.pad.amp.gain.setTargetAtTime(amp, t, LAG(0.6));
    if (cutoff !== undefined) this.pad.filter.frequency.setTargetAtTime(padCutoff(cutoff), t, LAG(0.2));
  }

  setMix(mix, t = this.ctx.currentTime) {
    this.fx.parameters.get('mix').setTargetAtTime(mix, t, LAG(0.3));
  }

  // ---- \leapBell ---- sines at 1 : 2.76 : 5.4, Env.perc(0.002, 2.5, curve -6)
  bell(freq, t = this.ctx.currentTime, amp = 0.2, pan = 0) {
    const ctx = this.ctx;
    const env = ctx.createGain();
    env.gain.value = 0;
    env.gain.setValueCurveAtTime(curveSegment(0, amp, -6, 16), t, 0.002);
    env.gain.setValueCurveAtTime(curveSegment(amp, 0, -6, 512), t + 0.002, 2.5);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    env.connect(p); p.connect(this.master); p.connect(this.fxBus);
    const end = t + 2.51;
    [[1, 1], [2.76, 0.35], [5.4, 0.12]].forEach(([ratio, level]) => {
      const o = ctx.createOscillator();
      o.frequency.value = freq * ratio;
      const g = ctx.createGain(); g.gain.value = level;
      o.connect(g).connect(env);
      o.start(t); o.stop(end);
      if (ratio === 1) o.onended = () => p.disconnect();
    });
  }
}
