import { runtime } from '../systems/runtime';

/**
 * AudioEngine — fully procedural. No audio files: everything is synthesized
 * with Web Audio so the analysis data driving the visuals is real.
 *
 * Layers:
 *  - deep drone (two detuned saws through a dark lowpass)
 *  - sub-bass sine that follows timeline depth
 *  - filtered-noise air texture
 *  - three spatialized "memory hums" placed along the corridor (PannerNode)
 *  - interaction blips + whoosh + failure impact + singularity riser
 *
 * The engine's AnalyserNode feeds runtime.bands (bass/mid/treble/rms/transient)
 * which particles, materials and fog consume every frame.
 */

interface SpatialSource {
  panner: PannerNode;
  z: number;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneGain: GainNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private spatials: SpatialSource[] = [];
  private lastRms = 0;
  private muted = true;
  private started = false;
  private micAnalyser: AnalyserNode | null = null;
  private micData: Uint8Array<ArrayBuffer> | null = null;
  private micStream: MediaStream | null = null;

  get running(): boolean {
    return this.started && !this.muted;
  }

  async start(): Promise<void> {
    if (this.started) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    await this.ctx.resume();
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.78;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

    this.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // ---- drone -------------------------------------------------------------
    const droneA = ctx.createOscillator();
    droneA.type = 'sawtooth';
    droneA.frequency.value = 41.2; // E1
    const droneB = ctx.createOscillator();
    droneB.type = 'sawtooth';
    droneB.frequency.value = 41.2 * 1.005;
    const droneC = ctx.createOscillator();
    droneC.type = 'sine';
    droneC.frequency.value = 82.4;

    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 140;
    this.droneFilter.Q.value = 0.8;

    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.16;

    droneA.connect(this.droneFilter);
    droneB.connect(this.droneFilter);
    droneC.connect(this.droneFilter);
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.master);
    droneA.start();
    droneB.start();
    droneC.start();

    // slow drone LFO
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 40;
    lfo.connect(lfoGain);
    lfoGain.connect(this.droneFilter.frequency);
    lfo.start();

    // ---- sub ------------------------------------------------------------------
    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.value = 30;
    this.subGain = ctx.createGain();
    this.subGain.gain.value = 0.0;
    this.subOsc.connect(this.subGain);
    this.subGain.connect(this.master);
    this.subOsc.start();

    // ---- air texture ------------------------------------------------------------
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * 0.5;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.value = 2400;
    this.noiseFilter.Q.value = 0.6;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.006;
    noise.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(this.master);
    noise.start();

    // ---- spatialized memory hums ---------------------------------------------
    const humSpecs = [
      { z: -80, freq: 220, type: 'sine' as OscillatorType, gain: 0.05 },
      { z: -230, freq: 164.8, type: 'triangle' as OscillatorType, gain: 0.06 },
      { z: -420, freq: 329.6, type: 'sine' as OscillatorType, gain: 0.07 },
    ];
    for (const spec of humSpecs) {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.value = spec.freq;
      const tremolo = ctx.createOscillator();
      tremolo.frequency.value = 0.6 + Math.random() * 1.2;
      const tremGain = ctx.createGain();
      tremGain.gain.value = 0.4;
      const oscGain = ctx.createGain();
      oscGain.gain.value = spec.gain;
      tremolo.connect(tremGain);
      tremGain.connect(oscGain.gain);
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'exponential';
      panner.refDistance = 8;
      panner.rolloffFactor = 1.6;
      panner.positionX.value = (Math.random() - 0.5) * 20;
      panner.positionY.value = (Math.random() - 0.5) * 8;
      panner.positionZ.value = spec.z;
      osc.connect(oscGain);
      oscGain.connect(panner);
      panner.connect(this.master);
      osc.start();
      tremolo.start();
      this.spatials.push({ panner, z: spec.z });
    }

    this.started = true;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(muted ? 0 : 0.9, t, 0.6);
    if (!muted) void this.ctx.resume();
  }

  /** short interaction blip — pitch varies with context */
  blip(pitch = 1): void {
    if (!this.ctx || !this.master || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 640 * pitch;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** gravity slam */
  impact(): void {
    if (!this.ctx || !this.master || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(24, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 1.5);

    // noise burst
    const nb = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (nd.length * 0.12));
    const src = ctx.createBufferSource();
    src.buffer = nb;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const ng = ctx.createGain();
    ng.gain.value = 0.4;
    src.connect(f);
    f.connect(ng);
    ng.connect(this.master);
    src.start(t);
  }

  /** singularity: riser then hard cut */
  async singularity(durationS: number): Promise<void> {
    if (!this.ctx || !this.master || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(50, t);
    osc.frequency.exponentialRampToValueAtTime(1600, t + durationS);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(9000, t + durationS);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + durationS);
    g.gain.setValueAtTime(0.0001, t + durationS + 0.02); // hard cut
    osc.connect(f);
    f.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + durationS + 0.1);
    // cut the whole mix at the peak
    this.master.gain.setValueAtTime(this.master.gain.value, t + durationS);
    this.master.gain.linearRampToValueAtTime(0, t + durationS + 0.03);
  }

  restoreAfterSingularity(): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(0.5, t, 2.5);
  }

  async enableMicrophone(): Promise<boolean> {
    if (!this.ctx) return false;
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const src = this.ctx.createMediaStreamSource(this.micStream);
      this.micAnalyser = this.ctx.createAnalyser();
      this.micAnalyser.fftSize = 512;
      this.micData = new Uint8Array(this.micAnalyser.frequencyBinCount);
      src.connect(this.micAnalyser); // analysis only, never routed to output
      return true;
    } catch {
      return false;
    }
  }

  disableMicrophone(): void {
    this.micStream?.getTracks().forEach((tr) => tr.stop());
    this.micStream = null;
    this.micAnalyser = null;
    this.micData = null;
  }

  /** per-frame: update listener position + fill runtime.bands */
  update(camX: number, camY: number, camZ: number, dirX: number, dirY: number, dirZ: number): void {
    if (!this.ctx || !this.analyser || !this.freqData) return;

    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(camX, t, 0.1);
      l.positionY.setTargetAtTime(camY, t, 0.1);
      l.positionZ.setTargetAtTime(camZ, t, 0.1);
      l.forwardX.setTargetAtTime(dirX, t, 0.1);
      l.forwardY.setTargetAtTime(dirY, t, 0.1);
      l.forwardZ.setTargetAtTime(dirZ, t, 0.1);
    }

    // depth-driven mix
    const depth = Math.min(1, -camZ / 560);
    if (this.subGain && this.droneFilter && this.subOsc && this.noiseFilter && this.noiseGain) {
      this.subGain.gain.setTargetAtTime(0.03 + depth * 0.1, t, 0.5);
      this.subOsc.frequency.setTargetAtTime(30 - depth * 8, t, 0.5);
      this.droneFilter.frequency.setTargetAtTime(140 + depth * 260 + runtime.anomaly * 400, t, 0.8);
      this.noiseGain.gain.setTargetAtTime(0.004 + depth * 0.012, t, 0.5);
      this.noiseFilter.frequency.setTargetAtTime(2400 - depth * 1400, t, 0.8);
    }

    // ---- analysis → runtime.bands ------------------------------------------
    this.analyser.getByteFrequencyData(this.freqData);
    const n = this.freqData.length; // 512 bins to ~24kHz
    let bass = 0;
    let mid = 0;
    let treble = 0;
    let sum = 0;
    const bassEnd = Math.floor(n * 0.02); // ~<500Hz
    const midEnd = Math.floor(n * 0.16); // ~<4kHz
    for (let i = 0; i < n; i++) {
      const v = this.freqData[i] / 255;
      sum += v * v;
      if (i < bassEnd) bass += v;
      else if (i < midEnd) mid += v;
      else treble += v;
    }
    bass /= Math.max(bassEnd, 1);
    mid /= Math.max(midEnd - bassEnd, 1);
    treble /= Math.max(n - midEnd, 1);
    let rms = Math.sqrt(sum / n);

    // microphone (analysis only) can add energy
    if (this.micAnalyser && this.micData) {
      this.micAnalyser.getByteFrequencyData(this.micData);
      let micSum = 0;
      for (let i = 0; i < this.micData.length; i++) micSum += this.micData[i];
      const micLevel = micSum / (this.micData.length * 255);
      rms = Math.min(1, rms + micLevel * 0.9);
      bass = Math.min(1, bass + micLevel * 0.5);
    }

    const transient = Math.max(0, rms - this.lastRms) * 8;
    this.lastRms = rms;

    const b = runtime.bands;
    b.bass = b.bass * 0.85 + bass * 0.15;
    b.mid = b.mid * 0.85 + mid * 0.15;
    b.treble = b.treble * 0.8 + treble * 0.2;
    b.rms = b.rms * 0.9 + rms * 0.1;
    b.transient = Math.max(b.transient * 0.82, Math.min(1, transient));
  }

  dispose(): void {
    this.disableMicrophone();
    void this.ctx?.close();
    this.ctx = null;
    this.started = false;
  }
}

export const audio = new AudioEngine();
