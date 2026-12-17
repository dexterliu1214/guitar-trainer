import type { DetectedPitch } from '../types/guitar';
import {
  frequencyToMidiFloat,
  midiToNoteName,
  midiToOctave,
} from '../utils/musicTheory';

export type AudioInputChannel = 'mix' | 'ch1' | 'ch2';
export type AmpMonitorMode = 'off' | 'clean' | 'crunch' | 'distortion';

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export interface PitchEngineConfig {
  deviceId?: string;
  channel: AudioInputChannel;
  noiseGate: number; // RMS threshold, e.g. 0.008 .. 0.05
  monitorMode: AmpMonitorMode;
  monitorVolume: number; // 0 .. 1
  drive: number; // 0 .. 1
  tone: number; // 0 .. 1
  ampGateEnabled: boolean;
}

/**
 * Enumerates available audio input devices (including USB Guitar Audio Interfaces).
 */
export async function listAudioInputDevices(): Promise<AudioInputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'audioinput')
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `音訊輸入裝置 ${idx + 1}`,
    }));
}

/**
 * Smooth asymmetric tube overdrive curve (warm crunch).
 */
function makeOverdriveCurve(amount = 34): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    // Slight asymmetry adds even-order tube harmonics
    const shifted = x + 0.05 * x * x;
    curve[i] =
      ((3 + amount) * shifted * 20 * deg) /
      (Math.PI + amount * Math.abs(shifted));
  }
  return curve;
}

/**
 * High-gain hard/diode distortion clipping curve (tight rock & metal).
 */
function makeDistortionCurve(amount = 110): Float32Array<ArrayBuffer> {
  const samples = 4096;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    // Asymmetric tanh clipping for rich sustain + tight low-end palm mutes
    const k = amount * 0.14;
    const asym = x >= 0 ? Math.tanh(x * k) : Math.tanh(x * k * 1.15) * 0.96;
    curve[i] = asym;
  }
  return curve;
}

/**
 * YIN fundamental frequency estimator tuned for electric guitar (65 Hz .. 1400 Hz).
 */
function detectPitchYIN(
  buffer: Float32Array,
  sampleRate: number,
  threshold = 0.14
): { frequency: number; probability: number } | null {
  const halfLen = Math.floor(buffer.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / 1400));
  const maxTau = Math.min(halfLen - 1, Math.floor(sampleRate / 65));

  const yinBuffer = new Float32Array(maxTau + 1);

  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < halfLen; i++) {
      const delta = buffer[i] - buffer[i + tau];
      sum += delta * delta;
    }
    yinBuffer[tau] = sum;
  }

  yinBuffer[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += yinBuffer[tau];
    yinBuffer[tau] = runningSum === 0 ? 1 : (yinBuffer[tau] * tau) / runningSum;
  }

  let tauEstimate = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (yinBuffer[tau] < threshold) {
      while (tau + 1 <= maxTau && yinBuffer[tau + 1] < yinBuffer[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  if (tauEstimate === -1) return null;

  let betterTau = tauEstimate;
  if (tauEstimate > 1 && tauEstimate < maxTau) {
    const s0 = yinBuffer[tauEstimate - 1];
    const s1 = yinBuffer[tauEstimate];
    const s2 = yinBuffer[tauEstimate + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-6) {
      betterTau = tauEstimate + (s2 - s0) / denom;
    }
  }

  const frequency = sampleRate / betterTau;
  const probability = 1 - yinBuffer[tauEstimate];
  if (frequency < 65 || frequency > 1400 || probability < 0.78) {
    return null;
  }

  return { frequency, probability };
}

/**
 * Full Web Audio engine supporting USB Guitar Audio Interfaces (2-in/multi-in),
 * per-channel routing (Ch 1 / Ch 2 Hi-Z / Mix), DRY YIN pitch detection, and optional
 * low-latency Clean / Crunch / High-Gain Distortion + 4x12 Cab Sim monitoring.
 */
export class GuitarPitchEngine {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private ch1Gain: GainNode | null = null;
  private ch2Gain: GainNode | null = null;

  // Amp monitoring nodes
  private ampGateGain: GainNode | null = null;
  private cleanMonitorGain: GainNode | null = null;
  private crunchMonitorGain: GainNode | null = null;
  private crunchDriveGain: GainNode | null = null;
  private crunchToneFilter: BiquadFilterNode | null = null;
  private distMonitorGain: GainNode | null = null;
  private distPreDrive: GainNode | null = null;
  private distToneFilter1: BiquadFilterNode | null = null;
  private distToneFilter2: BiquadFilterNode | null = null;
  private masterMonitorGain: GainNode | null = null;

  private rafId: number | null = null;
  private buffer: Float32Array<ArrayBuffer> = new Float32Array(
    new ArrayBuffer(4096 * 4)
  );
  private recentMidis: number[] = [];
  private gateHoldUntil = 0;

  private config: PitchEngineConfig = {
    channel: 'mix',
    noiseGate: 0.01,
    monitorMode: 'off',
    monitorVolume: 0.55,
    drive: 0.65,
    tone: 0.55,
    ampGateEnabled: true,
  };
  private onUpdate: (pitch: DetectedPitch | null, rms: number) => void;

  constructor(onUpdate: (pitch: DetectedPitch | null, rms: number) => void) {
    this.onUpdate = onUpdate;
  }

  async start(config: PitchEngineConfig): Promise<void> {
    this.stop();
    this.config = { ...config };

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
      ...(config.deviceId && config.deviceId !== 'default'
        ? { deviceId: { exact: config.deviceId } }
        : {}),
    };

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    this.ctx = new AudioCtx({ latencyHint: 'interactive' });

    const source = this.ctx.createMediaStreamSource(this.stream);
    const splitter = this.ctx.createChannelSplitter(2);
    const monoBus = this.ctx.createGain();
    monoBus.gain.value = 1;

    this.ch1Gain = this.ctx.createGain();
    this.ch2Gain = this.ctx.createGain();

    source.connect(splitter);
    splitter.connect(this.ch1Gain, 0);
    splitter.connect(this.ch2Gain, 1);
    this.ch1Gain.connect(monoBus);
    this.ch2Gain.connect(monoBus);

    // Branch 1: Clean DRY filtered signal into YIN Pitch Analyser
    // (Distortion NEVER affects pitch detection accuracy!)
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 60;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.buffer = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

    monoBus.connect(hp).connect(lp).connect(this.analyser);

    // Branch 2: Low-latency Browser Amp Monitor (Clean / Crunch / High-Gain Distortion)
    this.ampGateGain = this.ctx.createGain();
    this.ampGateGain.gain.value = 1;
    monoBus.connect(this.ampGateGain);

    this.masterMonitorGain = this.ctx.createGain();
    const outputLimiter = this.ctx.createDynamicsCompressor();
    outputLimiter.threshold.value = -8;
    outputLimiter.knee.value = 12;
    outputLimiter.ratio.value = 6;
    outputLimiter.attack.value = 0.003;
    outputLimiter.release.value = 0.12;

    // 2A: Clean Amp Path (bright cabinet warmth)
    this.cleanMonitorGain = this.ctx.createGain();
    const cleanCab = this.ctx.createBiquadFilter();
    cleanCab.type = 'lowpass';
    cleanCab.frequency.value = 4600;
    this.ampGateGain.connect(cleanCab).connect(this.cleanMonitorGain);

    // 2B: Crunch Overdrive Path (Tube Screamer style)
    this.crunchMonitorGain = this.ctx.createGain();
    const crunchTightHP = this.ctx.createBiquadFilter();
    crunchTightHP.type = 'highpass';
    crunchTightHP.frequency.value = 95;
    this.crunchDriveGain = this.ctx.createGain();
    const crunchShaper = this.ctx.createWaveShaper();
    crunchShaper.curve = makeOverdriveCurve(38);
    crunchShaper.oversample = '4x';
    this.crunchToneFilter = this.ctx.createBiquadFilter();
    this.crunchToneFilter.type = 'lowpass';
    this.crunchToneFilter.Q.value = 1.1;

    this.ampGateGain
      .connect(crunchTightHP)
      .connect(this.crunchDriveGain)
      .connect(crunchShaper)
      .connect(this.crunchToneFilter)
      .connect(this.crunchMonitorGain);

    // 2C: High-Gain Distortion Path (Pre-EQ -> Dual-Stage Clipping -> 4x12 Cab Sim)
    this.distMonitorGain = this.ctx.createGain();

    // Tight high-pass before clipping keeps palm-muted chugs tight instead of muddy
    const distTightHP = this.ctx.createBiquadFilter();
    distTightHP.type = 'highpass';
    distTightHP.frequency.value = 115;

    // Classic guitar mid-focus boost before distortion (gives singing sustain)
    const distPreMid = this.ctx.createBiquadFilter();
    distPreMid.type = 'peaking';
    distPreMid.frequency.value = 920;
    distPreMid.Q.value = 1.0;
    distPreMid.gain.value = 5.5;

    this.distPreDrive = this.ctx.createGain();

    // Stage 1: Warm tube saturation
    const distStage1 = this.ctx.createWaveShaper();
    distStage1.curve = makeOverdriveCurve(55);
    distStage1.oversample = '4x';

    // Stage 2: Tight high-gain diode clipping
    const distStage2 = this.ctx.createWaveShaper();
    distStage2.curve = makeDistortionCurve(115);
    distStage2.oversample = '4x';

    // 4x12 Guitar Cabinet EQ: thump at 135Hz + cascaded steep lowpass kills digital fizz!
    const cabLowThump = this.ctx.createBiquadFilter();
    cabLowThump.type = 'peaking';
    cabLowThump.frequency.value = 135;
    cabLowThump.Q.value = 1.2;
    cabLowThump.gain.value = 3;

    const cabMidDip = this.ctx.createBiquadFilter();
    cabMidDip.type = 'peaking';
    cabMidDip.frequency.value = 550;
    cabMidDip.Q.value = 0.9;
    cabMidDip.gain.value = -2.5;

    this.distToneFilter1 = this.ctx.createBiquadFilter();
    this.distToneFilter1.type = 'lowpass';
    this.distToneFilter1.Q.value = 1.4;

    this.distToneFilter2 = this.ctx.createBiquadFilter();
    this.distToneFilter2.type = 'lowpass';
    this.distToneFilter2.Q.value = 0.7;

    this.ampGateGain
      .connect(distTightHP)
      .connect(distPreMid)
      .connect(this.distPreDrive)
      .connect(distStage1)
      .connect(distStage2)
      .connect(cabLowThump)
      .connect(cabMidDip)
      .connect(this.distToneFilter1)
      .connect(this.distToneFilter2)
      .connect(this.distMonitorGain);

    this.cleanMonitorGain.connect(outputLimiter);
    this.crunchMonitorGain.connect(outputLimiter);
    this.distMonitorGain.connect(outputLimiter);
    outputLimiter.connect(this.masterMonitorGain);
    this.masterMonitorGain.connect(this.ctx.destination);

    this.applyLiveConfig(this.config);
    this.tick();
  }

  applyLiveConfig(partial: Partial<PitchEngineConfig>): void {
    this.config = { ...this.config, ...partial };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.ch1Gain && this.ch2Gain) {
      const g1 =
        this.config.channel === 'ch1'
          ? 1
          : this.config.channel === 'mix'
            ? 0.75
            : 0;
      const g2 =
        this.config.channel === 'ch2'
          ? 1
          : this.config.channel === 'mix'
            ? 0.75
            : 0;
      this.ch1Gain.gain.setTargetAtTime(g1, now, 0.01);
      this.ch2Gain.gain.setTargetAtTime(g2, now, 0.01);
    }

    // Drive & Tone mapping
    const drive = Math.max(0.05, Math.min(1, this.config.drive));
    const tone = Math.max(0, Math.min(1, this.config.tone));
    const cabCutoff = 2100 + tone * 3100; // 2100 Hz (dark warm) .. 5200 Hz (bright)

    if (this.crunchDriveGain && this.crunchToneFilter) {
      this.crunchDriveGain.gain.setTargetAtTime(1.5 + drive * 4.5, now, 0.015);
      this.crunchToneFilter.frequency.setTargetAtTime(cabCutoff, now, 0.015);
    }

    if (this.distPreDrive && this.distToneFilter1 && this.distToneFilter2) {
      // Scale pre-gain smoothly for classic rock to heavy metal sustain
      this.distPreDrive.gain.setTargetAtTime(3.0 + drive * 11.0, now, 0.015);
      this.distToneFilter1.frequency.setTargetAtTime(cabCutoff, now, 0.015);
      this.distToneFilter2.frequency.setTargetAtTime(
        Math.min(5600, cabCutoff * 1.12),
        now,
        0.015
      );
    }

    if (
      this.cleanMonitorGain &&
      this.crunchMonitorGain &&
      this.distMonitorGain &&
      this.masterMonitorGain
    ) {
      const mode = this.config.monitorMode;
      this.cleanMonitorGain.gain.setTargetAtTime(
        mode === 'clean' ? 1.0 : 0,
        now,
        0.015
      );
      this.crunchMonitorGain.gain.setTargetAtTime(
        mode === 'crunch' ? 0.52 : 0,
        now,
        0.015
      );
      this.distMonitorGain.gain.setTargetAtTime(
        mode === 'distortion' ? 0.42 : 0,
        now,
        0.015
      );
      this.masterMonitorGain.gain.setTargetAtTime(
        mode === 'off' ? 0 : this.config.monitorVolume,
        now,
        0.015
      );
    }

    if (this.ampGateGain && !this.config.ampGateEnabled) {
      this.ampGateGain.gain.setTargetAtTime(1, now, 0.015);
    }
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.ch1Gain = null;
    this.ch2Gain = null;
    this.ampGateGain = null;
    this.cleanMonitorGain = null;
    this.crunchMonitorGain = null;
    this.crunchDriveGain = null;
    this.crunchToneFilter = null;
    this.distMonitorGain = null;
    this.distPreDrive = null;
    this.distToneFilter1 = null;
    this.distToneFilter2 = null;
    this.masterMonitorGain = null;
    this.recentMidis = [];
    this.onUpdate(null, 0);
  }

  private tick = (): void => {
    if (!this.analyser || !this.ctx) return;

    this.analyser.getFloatTimeDomainData(this.buffer);

    let sumSq = 0;
    for (let i = 0; i < this.buffer.length; i++) {
      sumSq += this.buffer[i] * this.buffer[i];
    }
    const rms = Math.sqrt(sumSq / this.buffer.length);

    // Smooth Noise Gate on High-Gain Amp Monitor to eliminate idle pickup hum
    if (
      this.ampGateGain &&
      this.config.ampGateEnabled &&
      (this.config.monitorMode === 'distortion' ||
        this.config.monitorMode === 'crunch')
    ) {
      const nowMs = performance.now();
      const openThreshold = this.config.noiseGate * 0.72;
      if (rms >= openThreshold) {
        this.gateHoldUntil = nowMs + 180; // 180ms hold so note tails don't chop off
        this.ampGateGain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.004);
      } else if (nowMs > this.gateHoldUntil) {
        this.ampGateGain.gain.setTargetAtTime(
          0.0001,
          this.ctx.currentTime,
          0.035
        );
      }
    }

    if (rms < this.config.noiseGate) {
      this.recentMidis = [];
      this.onUpdate(null, rms);
    } else {
      const result = detectPitchYIN(this.buffer, this.ctx.sampleRate);
      if (result) {
        const midiFloat = frequencyToMidiFloat(result.frequency);
        const midi = Math.round(midiFloat);
        const cents = Math.round((midiFloat - midi) * 100);

        this.recentMidis.push(midi);
        if (this.recentMidis.length > 3) this.recentMidis.shift();
        const isStable =
          this.recentMidis.length >= 2 &&
          this.recentMidis.every((m) => Math.abs(m - midi) <= 1);

        if (isStable) {
          this.onUpdate(
            {
              frequency: result.frequency,
              midi,
              noteName: midiToNoteName(midi),
              octave: midiToOctave(midi),
              cents,
              rms,
              timestamp: Date.now(),
            },
            rms
          );
        }
      }
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
