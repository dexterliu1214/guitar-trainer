import type { DetectedPitch } from '../types/guitar';
import {
  frequencyToMidiFloat,
  midiToNoteName,
  midiToOctave,
} from '../utils/musicTheory';

export type AudioInputChannel = 'mix' | 'ch1' | 'ch2';
export type AmpMonitorMode = 'off' | 'clean' | 'crunch';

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
 * Creates a smooth asymmetric tube-like overdrive waveshaper curve for optional browser monitoring.
 */
function makeOverdriveCurve(amount = 28): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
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
 * per-channel routing (Ch 1 / Ch 2 Hi-Z / Mix), YIN pitch detection, and optional
 * low-latency Clean / Crunch monitoring.
 */
export class GuitarPitchEngine {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private ch1Gain: GainNode | null = null;
  private ch2Gain: GainNode | null = null;
  private cleanMonitorGain: GainNode | null = null;
  private crunchMonitorGain: GainNode | null = null;
  private masterMonitorGain: GainNode | null = null;
  private rafId: number | null = null;
  private buffer: Float32Array<ArrayBuffer> = new Float32Array(
    new ArrayBuffer(4096 * 4)
  );
  private recentMidis: number[] = [];
  private config: PitchEngineConfig = {
    channel: 'mix',
    noiseGate: 0.01,
    monitorMode: 'off',
    monitorVolume: 0.55,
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
    // Request interactive low-latency audio buffer for audio interfaces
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

    // Branch 1: Clean filtered signal into YIN Pitch Analyser (always receives dry signal!)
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

    // Branch 2: Optional low-latency Browser Amp Monitor (Clean / Crunch)
    this.masterMonitorGain = this.ctx.createGain();
    this.cleanMonitorGain = this.ctx.createGain();
    this.crunchMonitorGain = this.ctx.createGain();

    // Clean path with gentle cabinet warmth
    const cleanCab = this.ctx.createBiquadFilter();
    cleanCab.type = 'lowpass';
    cleanCab.frequency.value = 4200;
    monoBus.connect(cleanCab).connect(this.cleanMonitorGain);

    // Crunch overdrive path (pre-gain -> waveshaper -> guitar cab EQ)
    const preDrive = this.ctx.createGain();
    preDrive.gain.value = 3.2;
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = makeOverdriveCurve(34);
    shaper.oversample = '2x';
    const crunchCab = this.ctx.createBiquadFilter();
    crunchCab.type = 'lowpass';
    crunchCab.frequency.value = 3200;
    crunchCab.Q.value = 1.2;

    monoBus
      .connect(preDrive)
      .connect(shaper)
      .connect(crunchCab)
      .connect(this.crunchMonitorGain);

    this.cleanMonitorGain.connect(this.masterMonitorGain);
    this.crunchMonitorGain.connect(this.masterMonitorGain);
    this.masterMonitorGain.connect(this.ctx.destination);

    this.applyLiveConfig(this.config);
    this.tick();
  }

  applyLiveConfig(partial: Partial<PitchEngineConfig>): void {
    this.config = { ...this.config, ...partial };

    if (this.ch1Gain && this.ch2Gain && this.ctx) {
      const now = this.ctx.currentTime;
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

    if (
      this.cleanMonitorGain &&
      this.crunchMonitorGain &&
      this.masterMonitorGain &&
      this.ctx
    ) {
      const now = this.ctx.currentTime;
      const isClean = this.config.monitorMode === 'clean';
      const isCrunch = this.config.monitorMode === 'crunch';
      this.cleanMonitorGain.gain.setTargetAtTime(isClean ? 1 : 0, now, 0.015);
      this.crunchMonitorGain.gain.setTargetAtTime(
        isCrunch ? 0.55 : 0,
        now,
        0.015
      );
      this.masterMonitorGain.gain.setTargetAtTime(
        this.config.monitorMode === 'off' ? 0 : this.config.monitorVolume,
        now,
        0.015
      );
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
    this.cleanMonitorGain = null;
    this.crunchMonitorGain = null;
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
