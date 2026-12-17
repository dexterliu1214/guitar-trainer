export type PedalType =
  | 'gate'
  | 'compressor'
  | 'overdrive'
  | 'distortion'
  | 'chorus'
  | 'delay'
  | 'reverb';

export type CabSimMode = 'modern' | 'vintage' | 'off';

export interface PedalState {
  id: PedalType;
  enabled: boolean;
  params: Record<string, number>;
}

export interface PedalParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  format?: (val: number) => string;
}

export interface PedalMeta {
  id: PedalType;
  name: string;
  zhName: string;
  subtitle: string;
  accentClass: string;
  borderClass: string;
  ledColor: string;
  params: PedalParamSpec[];
}

export interface PedalboardConfig {
  monitorEnabled: boolean;
  masterVolume: number; // 0..1
  cabSim: CabSimMode;
  chain: PedalState[];
}

export interface PedalboardPreset {
  id: string;
  name: string;
  desc: string;
  cabSim: CabSimMode;
  chain: PedalState[];
}

export const PEDAL_META: Record<PedalType, PedalMeta> = {
  gate: {
    id: 'gate',
    name: 'Noise Gate',
    zhName: '雜訊門',
    subtitle: '高增益靜音',
    accentClass: 'from-zinc-800 to-zinc-900',
    borderClass: 'border-zinc-600/70',
    ledColor: 'bg-emerald-400 shadow-[0_0_8px_#34d399]',
    params: [
      {
        key: 'threshold',
        label: '門檻',
        min: 0.003,
        max: 0.04,
        step: 0.001,
        format: (v) => `${Math.round((v / 0.04) * 100)}%`,
      },
      {
        key: 'release',
        label: '釋放',
        min: 40,
        max: 400,
        step: 10,
        format: (v) => `${Math.round(v)}ms`,
      },
    ],
  },
  compressor: {
    id: 'compressor',
    name: 'Compressor',
    zhName: '壓縮器',
    subtitle: '動態延音',
    accentClass: 'from-sky-950/90 to-zinc-950',
    borderClass: 'border-sky-500/50',
    ledColor: 'bg-sky-400 shadow-[0_0_8px_#38bdf8]',
    params: [
      {
        key: 'sustain',
        label: '延音壓縮',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
      {
        key: 'level',
        label: '補償音量',
        min: 0.5,
        max: 2.2,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
    ],
  },
  overdrive: {
    id: 'overdrive',
    name: 'Overdrive',
    zhName: '真空管過載',
    subtitle: 'TS 風格暖破音',
    accentClass: 'from-emerald-950/90 to-zinc-950',
    borderClass: 'border-emerald-500/50',
    ledColor: 'bg-emerald-400 shadow-[0_0_8px_#34d399]',
    params: [
      {
        key: 'drive',
        label: 'Drive',
        min: 0.1,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
      {
        key: 'tone',
        label: 'Tone',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
      {
        key: 'level',
        label: 'Level',
        min: 0.2,
        max: 1.5,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
    ],
  },
  distortion: {
    id: 'distortion',
    name: 'Distortion',
    zhName: '重破音',
    subtitle: 'High-Gain 搖滾',
    accentClass: 'from-rose-950/90 to-zinc-950',
    borderClass: 'border-rose-500/60',
    ledColor: 'bg-rose-500 shadow-[0_0_8px_#f43f5e]',
    params: [
      {
        key: 'gain',
        label: 'Gain',
        min: 0.1,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
      {
        key: 'tone',
        label: 'Tone',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
      {
        key: 'level',
        label: 'Level',
        min: 0.15,
        max: 1.2,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
    ],
  },
  chorus: {
    id: 'chorus',
    name: 'Chorus',
    zhName: '合唱調變',
    subtitle: '80s 空間厚度',
    accentClass: 'from-violet-950/90 to-zinc-950',
    borderClass: 'border-violet-500/50',
    ledColor: 'bg-violet-400 shadow-[0_0_8px_#a78bfa]',
    params: [
      {
        key: 'rate',
        label: 'Rate',
        min: 0.2,
        max: 5,
        step: 0.1,
        format: (v) => `${v.toFixed(1)}Hz`,
      },
      {
        key: 'depth',
        label: 'Depth',
        min: 0.1,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
      {
        key: 'mix',
        label: 'Mix',
        min: 0,
        max: 0.85,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
    ],
  },
  delay: {
    id: 'delay',
    name: 'Analog Delay',
    zhName: '類比延遲',
    subtitle: '溫暖回音',
    accentClass: 'from-blue-950/90 to-zinc-950',
    borderClass: 'border-blue-500/50',
    ledColor: 'bg-blue-400 shadow-[0_0_8px_#60a5fa]',
    params: [
      {
        key: 'time',
        label: 'Time',
        min: 0.08,
        max: 0.75,
        step: 0.01,
        format: (v) => `${Math.round(v * 1000)}ms`,
      },
      {
        key: 'feedback',
        label: 'Feedback',
        min: 0.05,
        max: 0.78,
        step: 0.03,
        format: (v) => `${Math.round(v * 100)}%`,
      },
      {
        key: 'mix',
        label: 'Mix',
        min: 0,
        max: 0.75,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
    ],
  },
  reverb: {
    id: 'reverb',
    name: 'Reverb',
    zhName: '空間殘響',
    subtitle: 'Hall 空間感',
    accentClass: 'from-teal-950/90 to-zinc-950',
    borderClass: 'border-teal-500/50',
    ledColor: 'bg-teal-400 shadow-[0_0_8px_#2dd4bf]',
    params: [
      {
        key: 'decay',
        label: 'Decay',
        min: 0.5,
        max: 4.0,
        step: 0.25,
        format: (v) => `${v.toFixed(1)}s`,
      },
      {
        key: 'tone',
        label: 'Tone',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
      {
        key: 'mix',
        label: 'Mix',
        min: 0,
        max: 0.7,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
      },
    ],
  },
};

export function createDefaultChain(): PedalState[] {
  return [
    { id: 'gate', enabled: true, params: { threshold: 0.008, release: 160 } },
    { id: 'compressor', enabled: false, params: { sustain: 0.45, level: 1.1 } },
    {
      id: 'overdrive',
      enabled: false,
      params: { drive: 0.55, tone: 0.55, level: 0.85 },
    },
    {
      id: 'distortion',
      enabled: true,
      params: { gain: 0.65, tone: 0.58, level: 0.65 },
    },
    {
      id: 'chorus',
      enabled: false,
      params: { rate: 1.4, depth: 0.45, mix: 0.4 },
    },
    {
      id: 'delay',
      enabled: false,
      params: { time: 0.34, feedback: 0.35, mix: 0.28 },
    },
    {
      id: 'reverb',
      enabled: true,
      params: { decay: 1.75, tone: 0.6, mix: 0.22 },
    },
  ];
}

export const PEDALBOARD_PRESETS: PedalboardPreset[] = [
  {
    id: 'clean-sparkle',
    name: 'Clean 清音',
    desc: '壓縮 + 微微合唱 + 空間殘響',
    cabSim: 'vintage',
    chain: [
      { id: 'gate', enabled: false, params: { threshold: 0.008, release: 160 } },
      { id: 'compressor', enabled: true, params: { sustain: 0.5, level: 1.15 } },
      { id: 'overdrive', enabled: false, params: { drive: 0.4, tone: 0.55, level: 0.85 } },
      { id: 'distortion', enabled: false, params: { gain: 0.6, tone: 0.55, level: 0.65 } },
      { id: 'chorus', enabled: true, params: { rate: 1.1, depth: 0.35, mix: 0.3 } },
      { id: 'delay', enabled: false, params: { time: 0.36, feedback: 0.3, mix: 0.22 } },
      { id: 'reverb', enabled: true, params: { decay: 2.0, tone: 0.7, mix: 0.28 } },
    ],
  },
  {
    id: 'blues-crunch',
    name: 'Blues 暖破音',
    desc: 'TS 過載推微破 + 溫暖殘響',
    cabSim: 'vintage',
    chain: [
      { id: 'gate', enabled: true, params: { threshold: 0.007, release: 200 } },
      { id: 'compressor', enabled: false, params: { sustain: 0.4, level: 1.1 } },
      { id: 'overdrive', enabled: true, params: { drive: 0.62, tone: 0.55, level: 0.95 } },
      { id: 'distortion', enabled: false, params: { gain: 0.6, tone: 0.55, level: 0.65 } },
      { id: 'chorus', enabled: false, params: { rate: 1.3, depth: 0.4, mix: 0.35 } },
      { id: 'delay', enabled: false, params: { time: 0.32, feedback: 0.28, mix: 0.2 } },
      { id: 'reverb', enabled: true, params: { decay: 1.5, tone: 0.55, mix: 0.24 } },
    ],
  },
  {
    id: 'classic-rock',
    name: 'Classic Rock',
    desc: 'Noise Gate + 高增益搖滾 + 短延遲',
    cabSim: 'modern',
    chain: [
      { id: 'gate', enabled: true, params: { threshold: 0.009, release: 150 } },
      { id: 'compressor', enabled: false, params: { sustain: 0.45, level: 1.1 } },
      { id: 'overdrive', enabled: false, params: { drive: 0.45, tone: 0.6, level: 0.85 } },
      { id: 'distortion', enabled: true, params: { gain: 0.68, tone: 0.6, level: 0.68 } },
      { id: 'chorus', enabled: false, params: { rate: 1.4, depth: 0.4, mix: 0.3 } },
      { id: 'delay', enabled: true, params: { time: 0.34, feedback: 0.32, mix: 0.22 } },
      { id: 'reverb', enabled: true, params: { decay: 1.5, tone: 0.55, mix: 0.18 } },
    ],
  },
  {
    id: 'metal-lead',
    name: 'High-Gain Lead',
    desc: 'TS 推重破音 + Solo 延遲',
    cabSim: 'modern',
    chain: [
      { id: 'gate', enabled: true, params: { threshold: 0.012, release: 110 } },
      { id: 'compressor', enabled: false, params: { sustain: 0.45, level: 1.1 } },
      { id: 'overdrive', enabled: true, params: { drive: 0.3, tone: 0.72, level: 1.1 } },
      { id: 'distortion', enabled: true, params: { gain: 0.88, tone: 0.65, level: 0.58 } },
      { id: 'chorus', enabled: false, params: { rate: 1.4, depth: 0.4, mix: 0.3 } },
      { id: 'delay', enabled: true, params: { time: 0.38, feedback: 0.38, mix: 0.26 } },
      { id: 'reverb', enabled: true, params: { decay: 1.75, tone: 0.5, mix: 0.16 } },
    ],
  },
  {
    id: 'ambient-solo',
    name: '迷幻空間 Solo',
    desc: '過載 + 合唱 + 長回音 + 大空間殘響',
    cabSim: 'vintage',
    chain: [
      { id: 'gate', enabled: true, params: { threshold: 0.007, release: 240 } },
      { id: 'compressor', enabled: true, params: { sustain: 0.55, level: 1.1 } },
      { id: 'overdrive', enabled: true, params: { drive: 0.5, tone: 0.52, level: 0.85 } },
      { id: 'distortion', enabled: false, params: { gain: 0.6, tone: 0.55, level: 0.65 } },
      { id: 'chorus', enabled: true, params: { rate: 0.8, depth: 0.6, mix: 0.45 } },
      { id: 'delay', enabled: true, params: { time: 0.45, feedback: 0.52, mix: 0.4 } },
      { id: 'reverb', enabled: true, params: { decay: 3.5, tone: 0.62, mix: 0.42 } },
    ],
  },
];

export const DEFAULT_PEDALBOARD_CONFIG: PedalboardConfig = {
  monitorEnabled: false,
  masterVolume: 0.6,
  cabSim: 'modern',
  chain: createDefaultChain(),
};
