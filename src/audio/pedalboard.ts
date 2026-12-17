import type {
  CabSimMode,
  PedalState,
  PedalType,
  PedalboardConfig,
} from '../types/pedalboard';

function makeOverdriveCurve(amount = 42): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    const shifted = x + 0.05 * x * x;
    curve[i] =
      ((3 + amount) * shifted * 20 * deg) /
      (Math.PI + amount * Math.abs(shifted));
  }
  return curve;
}

function makeDistortionCurve(amount = 115): Float32Array<ArrayBuffer> {
  const samples = 4096;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = amount * 0.14;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] =
      x >= 0 ? Math.tanh(x * k) : Math.tanh(x * k * 1.15) * 0.96;
  }
  return curve;
}

/**
 * Zero-latency smooth analog soft limiter (replaces DynamicsCompressorNode's 6ms lookahead!).
 */
function makeSoftLimiterCurve(): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * 1.35) / Math.tanh(1.35);
  }
  return curve;
}

function createReverbImpulse(
  ctx: AudioContext,
  durationSec: number
): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * durationSec));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.6) * Math.min(1, i / (rate * 0.008));
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return impulse;
}

/**
 * Inline AudioWorklet processor for sample-accurate (<1ms attack) Noise Gate
 * running directly on the real-time audio render thread.
 */
const NOISE_GATE_WORKLET_CODE = `
class FastNoiseGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'enabled', defaultValue: 1, minValue: 0, maxValue: 1 },
      { name: 'threshold', defaultValue: 0.008, minValue: 0.001, maxValue: 0.1 },
      { name: 'releaseMs', defaultValue: 160, minValue: 20, maxValue: 600 },
    ];
  }
  constructor() {
    super();
    this.gain = 0;
    this.holdSamples = 0;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input[0] || !output || !output[0]) return true;

    const inCh = input[0];
    const outCh = output[0];
    const enabled = parameters.enabled[0] > 0.5;
    if (!enabled) {
      for (let i = 0; i < inCh.length; i++) outCh[i] = inCh[i];
      this.gain = 1;
      return true;
    }

    const threshold = parameters.threshold[0];
    const releaseSamples = Math.max(1, (parameters.releaseMs[0] / 1000) * sampleRate);
    // Attack in ~0.8ms so pick transients pass immediately without feeling delayed!
    const attackCoeff = 1 / Math.max(1, sampleRate * 0.0008);
    const releaseCoeff = 1 / Math.max(1, sampleRate * 0.04);

    // Check peak of current 128-sample block (~2.6ms)
    let peak = 0;
    for (let i = 0; i < inCh.length; i++) {
      const a = Math.abs(inCh[i]);
      if (a > peak) peak = a;
    }

    const isOpen = peak >= threshold;
    if (isOpen) {
      this.holdSamples = releaseSamples;
    }

    for (let i = 0; i < inCh.length; i++) {
      if (this.holdSamples > 0) {
        this.holdSamples--;
        this.gain = Math.min(1, this.gain + attackCoeff);
      } else {
        this.gain = Math.max(0, this.gain - releaseCoeff);
      }
      outCh[i] = inCh[i] * this.gain;
    }
    return true;
  }
}
registerProcessor('fast-noise-gate', FastNoiseGateProcessor);
`;

async function registerFastNoiseGateWorklet(ctx: AudioContext): Promise<boolean> {
  if (!ctx.audioWorklet) return false;
  try {
    const blob = new Blob([NOISE_GATE_WORKLET_CODE], {
      type: 'application/javascript',
    });
    const url = URL.createObjectURL(blob);
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

interface PedalNodeUnit {
  id: PedalType;
  input: GainNode;
  output: GainNode;
  update: (state: PedalState, now: number) => void;
  tickPeak?: (peak: number, now: number) => void;
  dispose?: () => void;
}

function createBypassWrapper(ctx: AudioContext) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dryBypass = ctx.createGain();
  const wetEnable = ctx.createGain();
  input.connect(dryBypass).connect(output);
  wetEnable.connect(output);

  const setEnabled = (enabled: boolean, now: number) => {
    dryBypass.gain.setTargetAtTime(enabled ? 0 : 1, now, 0.008);
    wetEnable.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.008);
  };

  return { input, output, wetEnable, setEnabled };
}

function createGatePedal(
  ctx: AudioContext,
  useWorklet: boolean
): PedalNodeUnit {
  const input = ctx.createGain();
  const output = ctx.createGain();

  if (useWorklet) {
    const gateNode = new AudioWorkletNode(ctx, 'fast-noise-gate', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    input.connect(gateNode).connect(output);

    return {
      id: 'gate',
      input,
      output,
      update: (state, now) => {
        gateNode.parameters
          .get('enabled')
          ?.setValueAtTime(state.enabled ? 1 : 0, now);
        gateNode.parameters
          .get('threshold')
          ?.setValueAtTime(state.params.threshold ?? 0.008, now);
        gateNode.parameters
          .get('releaseMs')
          ?.setValueAtTime(state.params.release ?? 160, now);
      },
    };
  }

  // Fallback fast peak gate (uses recent 256-sample peak, never 85ms RMS average)
  const gateGain = ctx.createGain();
  input.connect(gateGain).connect(output);
  let enabled = true;
  let threshold = 0.008;
  let releaseMs = 160;
  let holdUntil = 0;

  return {
    id: 'gate',
    input,
    output,
    update: (state, now) => {
      enabled = state.enabled;
      threshold = state.params.threshold ?? 0.008;
      releaseMs = state.params.release ?? 160;
      if (!enabled) gateGain.gain.setTargetAtTime(1, now, 0.005);
    },
    tickPeak: (peak, now) => {
      if (!enabled) return;
      const nowMs = performance.now();
      if (peak >= threshold) {
        holdUntil = nowMs + releaseMs;
        gateGain.gain.setTargetAtTime(1, now, 0.001);
      } else if (nowMs > holdUntil) {
        gateGain.gain.setTargetAtTime(0.0001, now, 0.025);
      }
    },
  };
}

function createCompressorPedal(ctx: AudioContext): PedalNodeUnit {
  const { input, output, wetEnable, setEnabled } = createBypassWrapper(ctx);
  const comp = ctx.createDynamicsCompressor();
  comp.knee.value = 18;
  comp.attack.value = 0.003;
  comp.release.value = 0.14;
  const makeup = ctx.createGain();

  input.connect(comp).connect(makeup).connect(wetEnable);

  return {
    id: 'compressor',
    input,
    output,
    update: (state, now) => {
      setEnabled(state.enabled, now);
      const sustain = state.params.sustain ?? 0.45;
      const level = state.params.level ?? 1.1;
      comp.threshold.setTargetAtTime(-12 - sustain * 28, now, 0.015);
      comp.ratio.setTargetAtTime(2.5 + sustain * 7.5, now, 0.015);
      makeup.gain.setTargetAtTime(level, now, 0.015);
    },
  };
}

function createOverdrivePedal(ctx: AudioContext): PedalNodeUnit {
  const { input, output, wetEnable, setEnabled } = createBypassWrapper(ctx);
  const tightHp = ctx.createBiquadFilter();
  tightHp.type = 'highpass';
  tightHp.frequency.value = 100;

  const midBoost = ctx.createBiquadFilter();
  midBoost.type = 'peaking';
  midBoost.frequency.value = 850;
  midBoost.Q.value = 1.0;
  midBoost.gain.value = 4.5;

  const preDrive = ctx.createGain();
  const shaper = ctx.createWaveShaper();
  shaper.curve = makeOverdriveCurve(42);
  // Zero FIR oversampling group delay; cab LPF handles high-frequency rolloff cleanly
  shaper.oversample = 'none';

  const toneLp = ctx.createBiquadFilter();
  toneLp.type = 'lowpass';
  toneLp.Q.value = 1.0;

  const outLevel = ctx.createGain();

  input
    .connect(tightHp)
    .connect(midBoost)
    .connect(preDrive)
    .connect(shaper)
    .connect(toneLp)
    .connect(outLevel)
    .connect(wetEnable);

  return {
    id: 'overdrive',
    input,
    output,
    update: (state, now) => {
      setEnabled(state.enabled, now);
      const drive = state.params.drive ?? 0.55;
      const tone = state.params.tone ?? 0.55;
      const level = state.params.level ?? 0.85;
      preDrive.gain.setTargetAtTime(1.5 + drive * 6.5, now, 0.015);
      toneLp.frequency.setTargetAtTime(1800 + tone * 4200, now, 0.015);
      outLevel.gain.setTargetAtTime(level * 0.65, now, 0.015);
    },
  };
}

function createDistortionPedal(ctx: AudioContext): PedalNodeUnit {
  const { input, output, wetEnable, setEnabled } = createBypassWrapper(ctx);

  const tightHp = ctx.createBiquadFilter();
  tightHp.type = 'highpass';
  tightHp.frequency.value = 120;

  const preMid = ctx.createBiquadFilter();
  preMid.type = 'peaking';
  preMid.frequency.value = 950;
  preMid.Q.value = 1.0;
  preMid.gain.value = 5.5;

  const preGain = ctx.createGain();

  const stage1 = ctx.createWaveShaper();
  stage1.curve = makeOverdriveCurve(55);
  stage1.oversample = 'none';

  const stage2 = ctx.createWaveShaper();
  stage2.curve = makeDistortionCurve(115);
  stage2.oversample = 'none';

  const contour = ctx.createBiquadFilter();
  contour.type = 'peaking';
  contour.frequency.value = 550;
  contour.Q.value = 0.9;
  contour.gain.value = -2.5;

  const toneLp = ctx.createBiquadFilter();
  toneLp.type = 'lowpass';
  toneLp.Q.value = 1.2;

  const outLevel = ctx.createGain();

  input
    .connect(tightHp)
    .connect(preMid)
    .connect(preGain)
    .connect(stage1)
    .connect(stage2)
    .connect(contour)
    .connect(toneLp)
    .connect(outLevel)
    .connect(wetEnable);

  return {
    id: 'distortion',
    input,
    output,
    update: (state, now) => {
      setEnabled(state.enabled, now);
      const gain = state.params.gain ?? 0.65;
      const tone = state.params.tone ?? 0.58;
      const level = state.params.level ?? 0.65;
      preGain.gain.setTargetAtTime(3.0 + gain * 12.0, now, 0.015);
      toneLp.frequency.setTargetAtTime(2200 + tone * 3800, now, 0.015);
      outLevel.gain.setTargetAtTime(level * 0.55, now, 0.015);
    },
  };
}

function createChorusPedal(ctx: AudioContext): PedalNodeUnit {
  const { input, output, wetEnable, setEnabled } = createBypassWrapper(ctx);

  const dryMix = ctx.createGain();
  const wetMix = ctx.createGain();
  const delay = ctx.createDelay(0.08);
  delay.delayTime.value = 0.016;

  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 1.4;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.003;

  lfo.connect(lfoDepth).connect(delay.delayTime);
  lfo.start();

  input.connect(dryMix).connect(wetEnable);
  input.connect(delay).connect(wetMix).connect(wetEnable);

  return {
    id: 'chorus',
    input,
    output,
    update: (state, now) => {
      setEnabled(state.enabled, now);
      const rate = state.params.rate ?? 1.4;
      const depth = state.params.depth ?? 0.45;
      const mix = state.params.mix ?? 0.4;
      lfo.frequency.setTargetAtTime(rate, now, 0.02);
      lfoDepth.gain.setTargetAtTime(depth * 0.006, now, 0.02);
      dryMix.gain.setTargetAtTime(1 - mix * 0.45, now, 0.015);
      wetMix.gain.setTargetAtTime(mix, now, 0.015);
    },
    dispose: () => {
      try {
        lfo.stop();
      } catch {
        // already stopped
      }
    },
  };
}

function createDelayPedal(ctx: AudioContext): PedalNodeUnit {
  const { input, output, wetEnable, setEnabled } = createBypassWrapper(ctx);

  const dryMix = ctx.createGain();
  const wetMix = ctx.createGain();
  const delay = ctx.createDelay(1.2);
  const feedback = ctx.createGain();
  const analogTone = ctx.createBiquadFilter();
  analogTone.type = 'lowpass';
  analogTone.frequency.value = 2600;

  input.connect(dryMix).connect(wetEnable);
  input.connect(delay);
  delay.connect(analogTone);
  analogTone.connect(feedback).connect(delay);
  analogTone.connect(wetMix).connect(wetEnable);

  return {
    id: 'delay',
    input,
    output,
    update: (state, now) => {
      setEnabled(state.enabled, now);
      const time = state.params.time ?? 0.34;
      const fb = state.params.feedback ?? 0.35;
      const mix = state.params.mix ?? 0.28;
      delay.delayTime.setTargetAtTime(time, now, 0.03);
      feedback.gain.setTargetAtTime(fb, now, 0.02);
      dryMix.gain.setTargetAtTime(1, now, 0.015);
      wetMix.gain.setTargetAtTime(mix, now, 0.015);
    },
  };
}

function createReverbPedal(ctx: AudioContext): PedalNodeUnit {
  const { input, output, wetEnable, setEnabled } = createBypassWrapper(ctx);

  const dryMix = ctx.createGain();
  const wetMix = ctx.createGain();
  const convolver = ctx.createConvolver();
  const dampingLp = ctx.createBiquadFilter();
  dampingLp.type = 'lowpass';

  let currentDecay = 1.75;
  convolver.buffer = createReverbImpulse(ctx, currentDecay);

  input.connect(dryMix).connect(wetEnable);
  input.connect(convolver).connect(dampingLp).connect(wetMix).connect(wetEnable);

  return {
    id: 'reverb',
    input,
    output,
    update: (state, now) => {
      setEnabled(state.enabled, now);
      const decay = state.params.decay ?? 1.75;
      const tone = state.params.tone ?? 0.6;
      const mix = state.params.mix ?? 0.22;

      if (Math.abs(decay - currentDecay) >= 0.2) {
        currentDecay = decay;
        convolver.buffer = createReverbImpulse(ctx, currentDecay);
      }

      dampingLp.frequency.setTargetAtTime(1200 + tone * 5500, now, 0.02);
      dryMix.gain.setTargetAtTime(1 - mix * 0.3, now, 0.015);
      wetMix.gain.setTargetAtTime(mix * 1.15, now, 0.015);
    },
  };
}

/**
 * Ultra-low-latency modular Web Audio Pedalboard:
 * - Sample-accurate AudioWorklet Noise Gate (<1ms pick attack, zero 85ms RMS lag)
 * - Zero-latency tanh soft output limiter (removes DynamicsCompressorNode 6ms lookahead)
 * - Zero-FIR-delay WaveShapers + 24dB/oct 4x12 Cabinet Simulation
 */
export class PedalboardGraph {
  private ctx: AudioContext;
  readonly input: GainNode;
  readonly output: GainNode;

  private pedals: Record<PedalType, PedalNodeUnit>;
  private currentOrder: PedalType[] = [];

  private cabInput: GainNode;
  private cabDryBypass: GainNode;
  private cabWetEnable: GainNode;
  private cabLowThump: BiquadFilterNode;
  private cabLp1: BiquadFilterNode;
  private cabLp2: BiquadFilterNode;
  private masterGain: GainNode;

  private constructor(ctx: AudioContext, useGateWorklet: boolean) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();

    this.pedals = {
      gate: createGatePedal(ctx, useGateWorklet),
      compressor: createCompressorPedal(ctx),
      overdrive: createOverdrivePedal(ctx),
      distortion: createDistortionPedal(ctx),
      chorus: createChorusPedal(ctx),
      delay: createDelayPedal(ctx),
      reverb: createReverbPedal(ctx),
    };

    this.cabInput = ctx.createGain();
    this.cabDryBypass = ctx.createGain();
    this.cabWetEnable = ctx.createGain();

    this.cabLowThump = ctx.createBiquadFilter();
    this.cabLowThump.type = 'peaking';
    this.cabLowThump.frequency.value = 135;
    this.cabLowThump.Q.value = 1.2;
    this.cabLowThump.gain.value = 2.8;

    this.cabLp1 = ctx.createBiquadFilter();
    this.cabLp1.type = 'lowpass';
    this.cabLp1.Q.value = 1.3;

    this.cabLp2 = ctx.createBiquadFilter();
    this.cabLp2.type = 'lowpass';
    this.cabLp2.Q.value = 0.7;

    // Zero-latency analog soft limiter (0ms lookahead!)
    const softLimiter = ctx.createWaveShaper();
    softLimiter.curve = makeSoftLimiterCurve();
    softLimiter.oversample = 'none';

    this.masterGain = ctx.createGain();

    this.cabInput.connect(this.cabDryBypass).connect(softLimiter);
    this.cabInput
      .connect(this.cabLowThump)
      .connect(this.cabLp1)
      .connect(this.cabLp2)
      .connect(this.cabWetEnable)
      .connect(softLimiter);

    softLimiter.connect(this.masterGain).connect(this.output);
  }

  static async create(ctx: AudioContext): Promise<PedalboardGraph> {
    const workletOk = await registerFastNoiseGateWorklet(ctx);
    return new PedalboardGraph(ctx, workletOk);
  }

  private rewireChain(order: PedalType[]): void {
    const sameOrder =
      order.length === this.currentOrder.length &&
      order.every((id, i) => id === this.currentOrder[i]);
    if (sameOrder) return;

    this.input.disconnect();
    Object.values(this.pedals).forEach((p) => {
      try {
        p.output.disconnect();
      } catch {
        // ignore
      }
    });

    let prev: AudioNode = this.input;
    for (const id of order) {
      const unit = this.pedals[id];
      if (!unit) continue;
      prev.connect(unit.input);
      prev = unit.output;
    }
    prev.connect(this.cabInput);
    this.currentOrder = [...order];
  }

  private applyCabSim(mode: CabSimMode, now: number): void {
    if (mode === 'off') {
      this.cabDryBypass.gain.setTargetAtTime(1, now, 0.01);
      this.cabWetEnable.gain.setTargetAtTime(0, now, 0.01);
    } else if (mode === 'modern') {
      this.cabDryBypass.gain.setTargetAtTime(0, now, 0.01);
      this.cabWetEnable.gain.setTargetAtTime(1, now, 0.01);
      this.cabLowThump.gain.setTargetAtTime(3.2, now, 0.015);
      this.cabLp1.frequency.setTargetAtTime(4200, now, 0.015);
      this.cabLp2.frequency.setTargetAtTime(4800, now, 0.015);
    } else {
      this.cabDryBypass.gain.setTargetAtTime(0, now, 0.01);
      this.cabWetEnable.gain.setTargetAtTime(1, now, 0.01);
      this.cabLowThump.gain.setTargetAtTime(1.8, now, 0.015);
      this.cabLp1.frequency.setTargetAtTime(3200, now, 0.015);
      this.cabLp2.frequency.setTargetAtTime(3700, now, 0.015);
    }
  }

  applyConfig(config: PedalboardConfig): void {
    const now = this.ctx.currentTime;
    const order = config.chain.map((p) => p.id);
    this.rewireChain(order);

    for (const state of config.chain) {
      this.pedals[state.id]?.update(state, now);
    }

    this.applyCabSim(config.cabSim, now);
    this.masterGain.gain.setTargetAtTime(
      config.monitorEnabled ? config.masterVolume : 0,
      now,
      0.01
    );
  }

  tickPeak(peak: number): void {
    this.pedals.gate.tickPeak?.(peak, this.ctx.currentTime);
  }

  dispose(): void {
    Object.values(this.pedals).forEach((p) => p.dispose?.());
  }
}
