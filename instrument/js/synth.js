// The v1 instrument (leap-instrument, tag v1, instrument.scd) in Web Audio.
// Each section names the SynthDef it copies. SuperCollider's `x.lag(t)`
// reaches the target within 60 dB in t seconds; setTargetAtTime takes a time
// constant, which is t / ln(1000).

const LAG = t => t / Math.log(1000);
export const midicps = m => 440 * Math.pow(2, (m - 69) / 12);

// One period of a waveform -> a PeriodicWave with the same harmonic amplitudes,
// unnormalised so the level matches SuperCollider's UGen of the same name.
function waveFrom(ctx, fn, harmonics = 128) {
  const N = 4096;
  const samples = new Float32Array(N);
  for (let i = 0; i < N; i++) samples[i] = fn(i / N);
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let k = 1; k <= harmonics; k++) {
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) {
      const ph = 2 * Math.PI * k * i / N;
      re += samples[i] * Math.cos(ph);
      im += samples[i] * Math.sin(ph);
    }
    real[k] = 2 * re / N;
    imag[k] = 2 * im / N;
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
}

// Pulse.ar(f, width): SuperCollider's pulse swings +-0.5 (measured against an
// NRT render: a +-1 pulse came out exactly 6 dB loud).
const pulse = width => p => (p < width ? 0.5 : -0.5);
// Saw.ar: also +-0.5, and it ramps down. Web Audio's own sawtooth is +-1 and
// ramps up, which measured 4.5 dB loud and summed differently with the pulse.
const saw = p => 0.5 - p;
// VarSaw.ar(f, 0, width): rises for `width` of the cycle, falls for the rest.
const varsaw = width => p => (p < width ? -1 + 2 * p / width : 1 - 2 * (p - width) / (1 - width));

// Env.perc's curve: from a to b with SuperCollider curvature c, t in 0..1.
function curveSegment(a, b, c, points) {
  const out = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    out[i] = a + (b - a) * (1 - Math.exp(c * t)) / (1 - Math.exp(c));
  }
  return out;
}

export class Instrument {
  // js/fx-worklet.js must already be loaded with ctx.audioWorklet.addModule.
  // `fxOptions` (room, damp) overrides the reverb settings; v1 used the defaults.
  constructor(ctx, destination = ctx.destination, fxOptions = {}) {
    this.ctx = ctx;
    const now = ctx.currentTime;

    // A soft ceiling instead of hard clipping. Linear below 0.7, so normal
    // playing passes untouched; a WaveShaper adds no latency.
    this.master = ctx.createGain();
    this.master.gain.value = 1.2;   // +20% on v1's level (instrument.scd's `volume`)
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / 1024) - 1, ax = Math.abs(x);
      curve[i] = ax < 0.7 ? x : Math.sign(x) * (0.7 + 0.3 * Math.tanh((ax - 0.7) / 0.3));
    }
    shaper.curve = curve;
    this.master.connect(shaper).connect(destination);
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
    // Saw(f * [1, 1.006]).sum * 0.4 + Pulse(f/2, 0.3, 0.25) -> RLPF(rq 0.35) -> Pan2
    const lead = this.lead = {};
    const sawWave = waveFrom(ctx, saw);
    lead.sawA = ctx.createOscillator(); lead.sawA.setPeriodicWave(sawWave);
    lead.sawB = ctx.createOscillator(); lead.sawB.setPeriodicWave(sawWave);
    lead.sub = ctx.createOscillator(); lead.sub.setPeriodicWave(waveFrom(ctx, pulse(0.3)));
    const sawGain = ctx.createGain(); sawGain.gain.value = 0.4;
    const subGain = ctx.createGain(); subGain.gain.value = 0.25;
    lead.filter = ctx.createBiquadFilter();
    lead.filter.type = 'lowpass';
    lead.filter.Q.value = 20 * Math.log10(1 / 0.35);   // Web Audio's lowpass Q is in dB
    lead.filter.frequency.value = 250 * Math.pow(28, 0.5);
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
    // Four notes, each VarSaw(f * [0.997, 1, 1.004], 0, 0.35), Splay'd * 0.08,
    // LPF (Butterworth), amp.lag(0.6). Notes glide in pitch (notes.kr lag 0.6),
    // done here by holding each oscillator on C4 and gliding its detune.
    const pad = this.pad = { voices: [] };
    const wave = waveFrom(ctx, varsaw(0.35));
    pad.filter = ctx.createBiquadFilter();
    pad.filter.type = 'lowpass';
    pad.filter.Q.value = 20 * Math.log10(Math.SQRT1_2);
    pad.filter.frequency.value = 200 * Math.pow(17.5, 0.5);
    pad.amp = ctx.createGain(); pad.amp.gain.value = 0;
    pad.filter.connect(pad.amp);
    pad.amp.connect(this.master); pad.amp.connect(this.fxBus);
    const detunes = [0.997, 1, 1.004];
    const n = 12;
    const level = 0.08 / Math.sqrt(n);       // Splay's levelComp
    for (let v = 0; v < n; v++) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(wave);
      osc.frequency.value = midicps(60) * detunes[v % 3];
      const g = ctx.createGain(); g.gain.value = level;
      const p = ctx.createStereoPanner(); p.pan.value = -1 + 2 * v / (n - 1);
      osc.connect(g).connect(p).connect(pad.filter);
      osc.start(now);
      pad.voices.push({ osc, note: Math.floor(v / 3) });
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
    if (bright !== undefined) l.filter.frequency.setTargetAtTime(250 * Math.pow(28, bright), t, LAG(0.1));
    if (vib !== undefined) l.vib.gain.setTargetAtTime(vib * 1200 * Math.log2(1.025), t, LAG(0.2));
    if (pan !== undefined) l.pan.pan.setTargetAtTime(pan, t, LAG(0.1));
  }

  setPadNotes(notes, t = this.ctx.currentTime, immediate = false) {
    for (const v of this.pad.voices) {
      const cents = (notes[v.note] - 60) * 100;
      if (immediate) v.osc.detune.setValueAtTime(cents, t);
      else v.osc.detune.setTargetAtTime(cents, t, LAG(0.6));
    }
  }

  setPad({ notes, amp, cutoff }, t = this.ctx.currentTime) {
    if (notes !== undefined) this.setPadNotes(notes, t);
    if (amp !== undefined) this.pad.amp.gain.setTargetAtTime(amp, t, LAG(0.6));
    if (cutoff !== undefined) this.pad.filter.frequency.setTargetAtTime(200 * Math.pow(17.5, cutoff), t, LAG(0.2));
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
