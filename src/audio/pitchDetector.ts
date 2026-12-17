import type { DetectedPitch } from '../types/guitar';
import type { PedalboardConfig } from '../types/pedalboard';
import { DEFAULT_PEDALBOARD_CONFIG } from '../types/pedalboard';
import {
  frequencyToMidiFloat,
  midiToNoteName,
  midiToOctave,
} from '../utils/musicTheory';
import { PedalboardGraph } from './pedalboard';

export type AudioInputChannel = 'mix' | 'ch1' | 'ch2';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export interface PitchEngineConfig {
  deviceId?: string;
  outputDeviceId?: string;
  channel: AudioInputChannel;
  noiseGate: number;
  pedalboard: PedalboardConfig;
}

interface ExtendedAudioContext extends AudioContext {
  setSinkId?: (sinkId: string) => Promise<void>;
}

interface LowLatencyAudioTrackConstraints extends MediaTrackConstraints {
  latency?: number | ConstrainDoubleRange;
}

/**
 * Enumerates available audio input and output devices (including USB Audio Interfaces).
 */
export async function listAudioDevices(): Promise<{
  inputs: AudioDeviceOption[];
  outputs: AudioDeviceOption[];
}> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return { inputs: [], outputs: [] };
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  const inputs = devices
    .filter((d) => d.kind === 'audioinput')
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `音訊輸入裝置 ${idx + 1}`,
    }));
  const outputs = devices
    .filter((d) => d.kind === 'audiooutput')
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `音訊輸出裝置 ${idx + 1}`,
    }));
  return { inputs, outputs };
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
 * Low-latency Web Audio engine supporting USB Guitar Audio Interfaces,
 * per-channel routing, DRY YIN pitch detection, AudioWorklet Noise Gate,
 * and dynamic output sink routing (setSinkId).
 */
export class GuitarPitchEngine {
  private stream: MediaStream | null = null;
  private ctx: ExtendedAudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private ch1Gain: GainNode | null = null;
  private ch2Gain: GainNode | null = null;
  private pedalboardGraph: PedalboardGraph | null = null;

  private rafId: number | null = null;
  private buffer: Float32Array<ArrayBuffer> = new Float32Array(
    new ArrayBuffer(4096 * 4)
  );
  private recentMidis: number[] = [];
  private lastYinRunMs = 0;

  private config: PitchEngineConfig = {
    channel: 'mix',
    noiseGate: 0.01,
    pedalboard: DEFAULT_PEDALBOARD_CONFIG,
  };
  private onUpdate: (pitch: DetectedPitch | null, rms: number) => void;

  constructor(onUpdate: (pitch: DetectedPitch | null, rms: number) => void) {
    this.onUpdate = onUpdate;
  }

  getLatencyMs(): number | null {
    if (!this.ctx) return null;
    const base = typeof this.ctx.baseLatency === 'number' ? this.ctx.baseLatency : 0;
    const out =
      typeof this.ctx.outputLatency === 'number' ? this.ctx.outputLatency : 0;
    const totalMs = Math.round((base + out) * 1000);
    return Number.isFinite(totalMs) && totalMs > 0 ? totalMs : null;
  }

  supportsOutputSelection(): boolean {
    return (
      typeof AudioContext !== 'undefined' &&
      'setSinkId' in AudioContext.prototype
    );
  }

  async setOutputDevice(outputDeviceId: string): Promise<void> {
    this.config.outputDeviceId = outputDeviceId;
    if (this.ctx?.setSinkId) {
      try {
        await this.ctx.setSinkId(outputDeviceId === 'default' ? '' : outputDeviceId);
      } catch {
        // Some browsers reject invalid sinkId; keep current output
      }
    }
  }

  async start(config: PitchEngineConfig): Promise<void> {
    this.stop();
    this.config = { ...config };

    const audioConstraints: LowLatencyAudioTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      latency: { ideal: 0.002 },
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

    // Request lowest possible hardware buffer (~2-3ms / 128 samples at 48kHz)
    try {
      this.ctx = new AudioCtx({
        latencyHint: 0.002,
      }) as ExtendedAudioContext;
    } catch {
      this.ctx = new AudioCtx({
        latencyHint: 'interactive',
      }) as ExtendedAudioContext;
    }

    if (
      config.outputDeviceId &&
      config.outputDeviceId !== 'default' &&
      this.ctx.setSinkId
    ) {
      try {
        await this.ctx.setSinkId(config.outputDeviceId);
      } catch {
        // Fallback to system default output
      }
    }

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

    // Branch 2: Ultra-Low-Latency Modular Pedalboard Graph -> Output
    this.pedalboardGraph = await PedalboardGraph.create(this.ctx);
    monoBus.connect(this.pedalboardGraph.input);
    this.pedalboardGraph.output.connect(this.ctx.destination);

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
      this.ch1Gain.gain.setTargetAtTime(g1, now, 0.008);
      this.ch2Gain.gain.setTargetAtTime(g2, now, 0.008);
    }

    if (this.pedalboardGraph) {
      this.pedalboardGraph.applyConfig(this.config.pedalboard);
    }
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.pedalboardGraph?.dispose();
    this.pedalboardGraph = null;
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
    this.recentMidis = [];
    this.onUpdate(null, 0);
  }

  private tick = (): void => {
    if (!this.analyser || !this.ctx) return;

    this.analyser.getFloatTimeDomainData(this.buffer);

    // Compute fast peak + RMS over ONLY the most recent 512 samples (~10ms) for snappy metering & fallback gate
    const len = this.buffer.length;
    const recentStart = Math.max(0, len - 512);
    let sumSq = 0;
    let peak = 0;
    for (let i = recentStart; i < len; i++) {
      const v = this.buffer[i];
      sumSq += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    const rms = Math.sqrt(sumSq / (len - recentStart));

    // Only triggers if browser lacked AudioWorklet fallback
    this.pedalboardGraph?.tickPeak(peak);

    const nowMs = performance.now();
    // Run heavy YIN pitch detection at ~30Hz (every 32ms) so main thread stays silky smooth
    if (nowMs - this.lastYinRunMs >= 32) {
      this.lastYinRunMs = nowMs;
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
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
