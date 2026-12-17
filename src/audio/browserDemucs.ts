import * as ort from 'onnxruntime-web';
import {
  CONSTANTS,
  DemucsProcessor,
  prepareModelInput,
  standaloneIspec,
  standaloneMask,
  type DemucsSeparationResult,
  type DemucsTrackData,
} from 'demucs-web';

const MODEL_CACHE_NAME = 'rifflab-demucs-onnx-v1';
const ORT_WASM_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';

let cachedProcessor: DemucsProcessor | null = null;
let cachedSession: ort.InferenceSession | null = null;
let cachedBackend: 'webgpu' | 'wasm' = 'wasm';

export interface BrowserSeparationCallbacks {
  onStatus: (
    phase: 'model' | 'decode' | 'separate' | 'encode',
    text: string,
    pct: number
  ) => void;
}

export interface BrowserSeparationOutput {
  backend: 'webgpu' | 'wasm';
  duration: number;
  stems: {
    other: string;
    vocals: string;
    drums: string;
    bass: string;
  };
  rawResult: DemucsSeparationResult;
}

/**
 * Encodes stereo Float32Array PCM buffers (44.1kHz) into a standard 16-bit WAV Blob.
 */
export function encodeStereoWavBlob(
  left: Float32Array,
  right: Float32Array,
  sampleRate = CONSTANTS.SAMPLE_RATE
): Blob {
  const numFrames = Math.min(left.length, right.length);
  const bytesPerSample = 2;
  const numChannels = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let pos = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(pos, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(pos + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    pos += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

async function decodeAndResampleTo44100(file: File): Promise<{
  left: Float32Array;
  right: Float32Array;
  duration: number;
}> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const tempCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await tempCtx.decodeAudioData(arrayBuffer);
  } finally {
    void tempCtx.close();
  }

  const targetRate = CONSTANTS.SAMPLE_RATE;
  const targetFrames = Math.ceil(decoded.duration * targetRate);
  const offline = new OfflineAudioContext(2, targetFrames, targetRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();
  const left = rendered.getChannelData(0);
  const right =
    rendered.numberOfChannels > 1
      ? rendered.getChannelData(1)
      : new Float32Array(left);

  return { left, right, duration: rendered.duration };
}

async function fetchModelWithCache(
  url: string,
  onProgress: (loaded: number, total: number) => void
): Promise<ArrayBuffer> {
  if ('caches' in window) {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        return await cached.arrayBuffer();
      }
    } catch {
      // Cache API unavailable
    }
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`下載 AI 模型失敗（HTTP ${response.status}）`);
  }

  const contentLength = response.headers.get('Content-Length');
  let buffer: ArrayBuffer;

  if (contentLength && response.body) {
    const total = parseInt(contentLength, 10);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      onProgress(loaded, total);
    }

    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    buffer = merged.buffer;
  } else {
    buffer = await response.arrayBuffer();
  }

  if ('caches' in window) {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      await cache.put(
        url,
        new Response(buffer.slice(0), {
          headers: { 'Content-Type': 'application/octet-stream' },
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  return buffer;
}

export async function detectBrowserAccelerator(): Promise<'webgpu' | 'wasm'> {
  if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
    try {
      const navGpu = (
        navigator as Navigator & {
          gpu?: { requestAdapter: () => Promise<unknown> };
        }
      ).gpu;
      const adapter = await navGpu?.requestAdapter();
      if (adapter) return 'webgpu';
    } catch {
      // Fallback to WASM
    }
  }
  return 'wasm';
}

/**
 * Ensures the HTDemucs ONNX session is loaded & cached in memory (singleton).
 */
export async function ensureDemucsLoaded(
  onStatus: BrowserSeparationCallbacks['onStatus']
): Promise<{
  processor: DemucsProcessor;
  session: ort.InferenceSession;
  backend: 'webgpu' | 'wasm';
}> {
  ort.env.wasm.wasmPaths = ORT_WASM_CDN;
  ort.env.wasm.numThreads = window.crossOriginIsolated
    ? Math.min(4, navigator.hardwareConcurrency || 4)
    : 1;

  if (cachedProcessor && cachedSession) {
    return {
      processor: cachedProcessor,
      session: cachedSession,
      backend: cachedBackend,
    };
  }

  cachedBackend = await detectBrowserAccelerator();
  onStatus(
    'model',
    `正在載入 HTDemucs AI 模型（首次約 172MB，之後本機快取秒開 · 引擎：${cachedBackend.toUpperCase()}）…`,
    2
  );

  const modelBuffer = await fetchModelWithCache(
    CONSTANTS.DEFAULT_MODEL_URL,
    (loaded, total) => {
      const pct = Math.min(99, Math.round((loaded / total) * 100));
      const loadedMb = (loaded / 1024 / 1024).toFixed(1);
      const totalMb = (total / 1024 / 1024).toFixed(1);
      onStatus(
        'model',
        `正在下載 HTDemucs 模型到瀏覽器快取：${loadedMb} / ${totalMb} MB (${pct}%)`,
        pct
      );
    }
  );

  onStatus(
    'model',
    `正在初始化 ${cachedBackend.toUpperCase()} 推論引擎…`,
    98
  );

  const processor = new DemucsProcessor({
    ort,
    sessionOptions: {
      executionProviders:
        cachedBackend === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'],
      enableCpuMemArena: false,
      enableMemPattern: false,
    },
  });

  const session = (await processor.loadModel(
    modelBuffer
  )) as ort.InferenceSession;
  cachedProcessor = processor;
  cachedSession = session;

  return { processor, session, backend: cachedBackend };
}

/**
 * Runs a single 7.8s HTDemucs segment (343980 samples at 44.1kHz).
 * Returns 4 stereo tracks: [drums, bass, other, vocals].
 */
async function inferSingleSegment(
  session: ort.InferenceSession,
  segLeft: Float32Array,
  segRight: Float32Array
): Promise<[DemucsTrackData, DemucsTrackData, DemucsTrackData, DemucsTrackData]> {
  const { TRAINING_SAMPLES, MODEL_SPEC_BINS, MODEL_SPEC_FRAMES } = CONSTANTS;
  const input = prepareModelInput(segLeft, segRight);

  const waveformTensor = new ort.Tensor('float32', input.waveform, [
    1,
    2,
    TRAINING_SAMPLES,
  ]);
  const magSpecTensor = new ort.Tensor('float32', input.magSpec, [
    1,
    4,
    MODEL_SPEC_BINS,
    MODEL_SPEC_FRAMES,
  ]);

  const feeds: Record<string, ort.Tensor> = {};
  feeds[session.inputNames[0]] = waveformTensor;
  if (session.inputNames.length > 1) {
    feeds[session.inputNames[1]] = magSpecTensor;
  }

  const inferResults = await session.run(feeds);

  let timeData: Float32Array | null = null;
  let timeShape: readonly number[] | null = null;
  let freqData: Float32Array | null = null;

  for (const name of session.outputNames) {
    const tensor = inferResults[name];
    if (tensor.dims.length === 4 && tensor.dims[2] === 2) {
      timeData = tensor.data as Float32Array;
      timeShape = tensor.dims;
    } else if (tensor.dims.length === 5 && tensor.dims[2] === 4) {
      freqData = tensor.data as Float32Array;
    }
  }

  if (!timeData || !timeShape) {
    throw new Error('找不到 Demucs 時域輸出張量');
  }

  const numChannels = timeShape[2];
  const samples = timeShape[3];
  const trackSpecs = freqData ? standaloneMask(freqData) : null;
  const outTracks: DemucsTrackData[] = [];

  for (let t = 0; t < 4; t++) {
    const freqOut = trackSpecs
      ? standaloneIspec(trackSpecs[t], TRAINING_SAMPLES)
      : null;
    const left = new Float32Array(samples);
    const right = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const tl = timeData[t * numChannels * samples + 0 * samples + i];
      const tr = timeData[t * numChannels * samples + 1 * samples + i];
      left[i] = freqOut ? tl + (freqOut.left[i] || 0) : tl;
      right[i] = freqOut ? tr + (freqOut.right[i] || 0) : tr;
    }
    outTracks.push({ left, right });
  }

  return outTracks as [
    DemucsTrackData,
    DemucsTrackData,
    DemucsTrackData,
    DemucsTrackData,
  ];
}

function packageResultToBlobs(
  result: DemucsSeparationResult,
  duration: number,
  backend: 'webgpu' | 'wasm',
  sampleRate = CONSTANTS.SAMPLE_RATE
): BrowserSeparationOutput {
  return {
    backend,
    duration,
    stems: {
      other: URL.createObjectURL(
        encodeStereoWavBlob(result.other.left, result.other.right, sampleRate)
      ),
      vocals: URL.createObjectURL(
        encodeStereoWavBlob(result.vocals.left, result.vocals.right, sampleRate)
      ),
      drums: URL.createObjectURL(
        encodeStereoWavBlob(result.drums.left, result.drums.right, sampleRate)
      ),
      bass: URL.createObjectURL(
        encodeStereoWavBlob(result.bass.left, result.bass.right, sampleRate)
      ),
    },
    rawResult: result,
  };
}

/**
 * Standard file-based pure-browser separation (for dropped MP3 / WAV / M4A files).
 */
export async function separateAudioInBrowser(
  file: File,
  callbacks: BrowserSeparationCallbacks
): Promise<BrowserSeparationOutput> {
  const { processor, backend } = await ensureDemucsLoaded(callbacks.onStatus);

  callbacks.onStatus('decode', '正在解碼並重取樣音檔（44.1 kHz 立體聲）…', 10);
  const { left, right, duration } = await decodeAndResampleTo44100(file);

  const processorWithProgress = processor as unknown as {
    onProgress: (info: {
      progress: number;
      currentSegment: number;
      totalSegments: number;
    }) => void;
  };
  processorWithProgress.onProgress = ({
    progress,
    currentSegment,
    totalSegments,
  }) => {
    const pct = Math.max(1, Math.min(99, Math.round(progress * 100)));
    callbacks.onStatus(
      'separate',
      `純瀏覽器 ${backend.toUpperCase()} AI 分軌中：第 ${currentSegment}/${totalSegments} 段 (${pct}%)`,
      pct
    );
  };

  callbacks.onStatus(
    'separate',
    `開始純瀏覽器 ${backend.toUpperCase()} AI 分軌…`,
    1
  );
  const result = await processor.separate(left, right);

  callbacks.onStatus('encode', '正在封裝 4 軌音檔到瀏覽器混音台…', 96);
  return packageResultToBlobs(result, duration, backend);
}

interface CompletedSegment {
  start: number;
  length: number;
  tracks: [DemucsTrackData, DemucsTrackData, DemucsTrackData, DemucsTrackData];
}

/**
 * Streaming Chunked Demucs Session ("邊播邊拆" engine!):
 * Accepts live stereo PCM chunks while YouTube is playing and separates each
 * 7.8s window in the background via WebGPU/WASM so finalizing takes ~1-2s!
 */
export class StreamingDemucsSession {
  private session: ort.InferenceSession;
  private backend: 'webgpu' | 'wasm';
  private sampleRate: number;
  private onSegmentDone: (segmentsDone: number, separatedSec: number) => void;

  private rawLeftChunks: Float32Array[] = [];
  private rawRightChunks: Float32Array[] = [];
  private capturedSamples = 0;

  private nextSegmentStart = 0;
  private inferBusy = false;
  private activeInferPromise: Promise<void> | null = null;
  private completedSegments: CompletedSegment[] = [];
  private aborted = false;

  private readonly trainingSamples = CONSTANTS.TRAINING_SAMPLES;
  private readonly stride = Math.floor(
    CONSTANTS.TRAINING_SAMPLES * (1 - CONSTANTS.SEGMENT_OVERLAP)
  );

  constructor(
    session: ort.InferenceSession,
    backend: 'webgpu' | 'wasm',
    sampleRate: number,
    onSegmentDone: (segmentsDone: number, separatedSec: number) => void
  ) {
    this.session = session;
    this.backend = backend;
    this.sampleRate = sampleRate;
    this.onSegmentDone = onSegmentDone;
  }

  pushStereoPcm(left: Float32Array, right: Float32Array): void {
    if (this.aborted) return;
    this.rawLeftChunks.push(left);
    this.rawRightChunks.push(right);
    this.capturedSamples += left.length;

    // Trigger background separation the instant a full 7.8s segment is ready!
    if (
      !this.inferBusy &&
      this.nextSegmentStart + this.trainingSamples <= this.capturedSamples
    ) {
      this.drainReadySegments();
    }
  }

  private extractSlice(start: number, length: number): {
    left: Float32Array;
    right: Float32Array;
  } {
    const left = new Float32Array(this.trainingSamples);
    const right = new Float32Array(this.trainingSamples);

    const end = Math.min(start + length, this.capturedSamples);
    let cursor = 0;
    for (let c = 0; c < this.rawLeftChunks.length; c++) {
      const chunkL = this.rawLeftChunks[c];
      const chunkR = this.rawRightChunks[c];
      const chunkEnd = cursor + chunkL.length;

      if (chunkEnd > start && cursor < end) {
        const srcStart = Math.max(0, start - cursor);
        const srcEnd = Math.min(chunkL.length, end - cursor);
        const dstOffset = cursor + srcStart - start;
        left.set(chunkL.subarray(srcStart, srcEnd), dstOffset);
        right.set(chunkR.subarray(srcStart, srcEnd), dstOffset);
      }

      cursor = chunkEnd;
      if (cursor >= end) break;
    }

    return { left, right };
  }

  private drainReadySegments(): void {
    if (this.inferBusy || this.aborted) return;
    this.inferBusy = true;

    this.activeInferPromise = (async () => {
      try {
        while (
          !this.aborted &&
          this.nextSegmentStart + this.trainingSamples <= this.capturedSamples
        ) {
          const segStart = this.nextSegmentStart;
          const { left, right } = this.extractSlice(
            segStart,
            this.trainingSamples
          );
          const tracks = await inferSingleSegment(this.session, left, right);
          if (this.aborted) break;

          this.completedSegments.push({
            start: segStart,
            length: this.trainingSamples,
            tracks,
          });
          this.nextSegmentStart += this.stride;
          const separatedSec = Math.min(
            this.capturedSamples / this.sampleRate,
            (segStart + this.trainingSamples) / this.sampleRate
          );
          this.onSegmentDone(this.completedSegments.length, separatedSec);
        }
      } finally {
        this.inferBusy = false;
      }
    })();
  }

  abort(): void {
    this.aborted = true;
    this.rawLeftChunks = [];
    this.rawRightChunks = [];
    this.completedSegments = [];
  }

  /**
   * Stops accepting audio, finishes only the remaining tail segment(s),
   * overlap-adds all segments smoothly, and returns ready-to-play WAV stem URLs.
   */
  async finalize(
    onStatus: BrowserSeparationCallbacks['onStatus']
  ): Promise<BrowserSeparationOutput> {
    if (this.activeInferPromise) {
      onStatus('separate', '正在等待最後一段背景 AI 運算完成…', 75);
      await this.activeInferPromise;
    }

    const totalSamples = this.capturedSamples;
    if (totalSamples < this.sampleRate * 0.5) {
      throw new Error('錄製時間太短（需至少 1 秒以上），請再試一次。');
    }

    // Separate any remaining tail segment(s)
    const remainingStarts: number[] = [];
    let s = this.nextSegmentStart;
    while (s < totalSamples) {
      remainingStarts.push(s);
      if (s + this.trainingSamples >= totalSamples) break;
      s += this.stride;
    }

    for (let idx = 0; idx < remainingStarts.length; idx++) {
      const segStart = remainingStarts[idx];
      const segLen = Math.min(this.trainingSamples, totalSamples - segStart);
      const pct = Math.round(
        75 + ((idx + 1) / Math.max(1, remainingStarts.length)) * 20
      );
      onStatus(
        'separate',
        `收尾處理最後第 ${idx + 1}/${remainingStarts.length} 段（前面皆已在播放時拆完！）…`,
        pct
      );

      const { left, right } = this.extractSlice(segStart, segLen);
      const tracks = await inferSingleSegment(this.session, left, right);
      this.completedSegments.push({
        start: segStart,
        length: segLen,
        tracks,
      });
    }

    // Overlap-add stitch across all segments
    onStatus('encode', '正在無縫拼接 4 軌音檔…', 97);
    const outputs: [
      DemucsTrackData,
      DemucsTrackData,
      DemucsTrackData,
      DemucsTrackData,
    ] = [
      { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) },
      { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) },
      { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) },
      { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) },
    ];
    const weights = new Float32Array(totalSamples);

    for (const seg of this.completedSegments) {
      const segLen = seg.length;
      const win = new Float32Array(segLen);
      for (let i = 0; i < segLen; i++) {
        const fadeIn = Math.min(i / (this.stride * 0.5), 1);
        const fadeOut = Math.min((segLen - i) / (this.stride * 0.5), 1);
        win[i] = Math.min(fadeIn, fadeOut);
      }

      for (let t = 0; t < 4; t++) {
        const dstL = outputs[t].left;
        const dstR = outputs[t].right;
        const srcL = seg.tracks[t].left;
        const srcR = seg.tracks[t].right;
        for (let i = 0; i < segLen && seg.start + i < totalSamples; i++) {
          const w = win[i];
          dstL[seg.start + i] += srcL[i] * w;
          dstR[seg.start + i] += srcR[i] * w;
        }
      }

      for (let i = 0; i < segLen && seg.start + i < totalSamples; i++) {
        weights[seg.start + i] += win[i];
      }
    }

    for (let t = 0; t < 4; t++) {
      const dstL = outputs[t].left;
      const dstR = outputs[t].right;
      for (let i = 0; i < totalSamples; i++) {
        if (weights[i] > 0) {
          dstL[i] /= weights[i];
          dstR[i] /= weights[i];
        }
      }
    }

    const result: DemucsSeparationResult = {
      drums: outputs[0],
      bass: outputs[1],
      other: outputs[2],
      vocals: outputs[3],
    };

    const duration = totalSamples / this.sampleRate;
    return packageResultToBlobs(result, duration, this.backend, this.sampleRate);
  }
}

export interface LiveStemChannelLevels {
  drums: number;
  bass: number;
  other: number;
  vocals: number;
}

export interface LiveStreamStatusUpdate {
  state: 'buffering' | 'playing' | 'rebuffering';
  bufferedSec: number;
  segmentsPlayed: number;
  lastInferMs: number;
}

/**
 * Real-Time Buffered Streaming Demucs Player:
 * Captures live audio from another tab (e.g. YouTube with suppressLocalAudioPlayback: true),
 * buffers the first ~7.8s + ~1.5s inference (~9-10s total), and then plays continuous,
 * gapless, crossfaded 4-stem audio through 4 live Web Audio GainNodes so the user can
 * mute/adjust Guitar, Vocals, Drums, and Bass in REAL TIME while playing guitar!
 */
export class LiveStreamingDemucsPlayer {
  private session: ort.InferenceSession;
  private playCtx: AudioContext;
  private sampleRate: number;
  private onStatus: (status: LiveStreamStatusUpdate) => void;

  private gainNodes: [GainNode, GainNode, GainNode, GainNode]; // [drums, bass, other, vocals]
  private activeSources = new Set<AudioBufferSourceNode>();

  private rawLeftChunks: Float32Array[] = [];
  private rawRightChunks: Float32Array[] = [];
  private capturedSamples = 0;
  private nextSegmentStart = 0;
  private inferBusy = false;
  private stopped = false;

  private readonly trainingSamples = CONSTANTS.TRAINING_SAMPLES; // 343980 (~7.80s)
  private readonly stride = Math.floor(
    CONSTANTS.TRAINING_SAMPLES * (1 - CONSTANTS.SEGMENT_OVERLAP)
  ); // 257985 (~5.85s)
  private readonly overlap =
    CONSTANTS.TRAINING_SAMPLES -
    Math.floor(CONSTANTS.TRAINING_SAMPLES * (1 - CONSTANTS.SEGMENT_OVERLAP)); // 85995 (~1.95s)

  private prevTail: [
    DemucsTrackData,
    DemucsTrackData,
    DemucsTrackData,
    DemucsTrackData,
  ] | null = null;

  private nextScheduleTime: number | null = null;
  private segmentsPlayed = 0;

  constructor(
    session: ort.InferenceSession,
    playCtx: AudioContext,
    sampleRate: number,
    initialLevels: LiveStemChannelLevels,
    onStatus: (status: LiveStreamStatusUpdate) => void
  ) {
    this.session = session;
    this.playCtx = playCtx;
    this.sampleRate = sampleRate;
    this.onStatus = onStatus;

    this.gainNodes = [
      playCtx.createGain(), // 0: drums
      playCtx.createGain(), // 1: bass
      playCtx.createGain(), // 2: other (guitar)
      playCtx.createGain(), // 3: vocals
    ];
    this.gainNodes[0].gain.value = initialLevels.drums;
    this.gainNodes[1].gain.value = initialLevels.bass;
    this.gainNodes[2].gain.value = initialLevels.other;
    this.gainNodes[3].gain.value = initialLevels.vocals;
    this.gainNodes.forEach((g) => g.connect(playCtx.destination));
  }

  setLevels(levels: LiveStemChannelLevels): void {
    const now = this.playCtx.currentTime;
    const targets = [levels.drums, levels.bass, levels.other, levels.vocals];
    targets.forEach((target, idx) => {
      const param = this.gainNodes[idx].gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(target, now + 0.015);
    });
  }

  pushStereoPcm(left: Float32Array, right: Float32Array): void {
    if (this.stopped) return;
    this.rawLeftChunks.push(left);
    this.rawRightChunks.push(right);
    this.capturedSamples += left.length;

    if (this.segmentsPlayed === 0 && !this.inferBusy) {
      this.onStatus({
        state: 'buffering',
        bufferedSec: Math.min(
          this.trainingSamples / this.sampleRate,
          this.capturedSamples / this.sampleRate
        ),
        segmentsPlayed: 0,
        lastInferMs: 0,
      });
    }

    if (
      !this.inferBusy &&
      this.nextSegmentStart + this.trainingSamples <= this.capturedSamples
    ) {
      this.drainQueue();
    }
  }

  private extractWindow(start: number): {
    left: Float32Array;
    right: Float32Array;
  } {
    const left = new Float32Array(this.trainingSamples);
    const right = new Float32Array(this.trainingSamples);
    const end = Math.min(start + this.trainingSamples, this.capturedSamples);

    let cursor = 0;
    for (let c = 0; c < this.rawLeftChunks.length; c++) {
      const chunkL = this.rawLeftChunks[c];
      const chunkR = this.rawRightChunks[c];
      const chunkEnd = cursor + chunkL.length;

      if (chunkEnd > start && cursor < end) {
        const srcStart = Math.max(0, start - cursor);
        const srcEnd = Math.min(chunkL.length, end - cursor);
        const dstOffset = cursor + srcStart - start;
        left.set(chunkL.subarray(srcStart, srcEnd), dstOffset);
        right.set(chunkR.subarray(srcStart, srcEnd), dstOffset);
      }

      cursor = chunkEnd;
      if (cursor >= end) break;
    }

    return { left, right };
  }

  /**
   * Free already-processed raw PCM chunks from memory so hours-long jamming stays light on RAM.
   */
  private trimConsumedChunks(): void {
    let droppedSamples = 0;
    while (this.rawLeftChunks.length > 0) {
      const len = this.rawLeftChunks[0].length;
      if (droppedSamples + len <= this.nextSegmentStart) {
        droppedSamples += len;
        this.rawLeftChunks.shift();
        this.rawRightChunks.shift();
      } else {
        break;
      }
    }
    if (droppedSamples > 0) {
      this.nextSegmentStart -= droppedSamples;
      this.capturedSamples -= droppedSamples;
    }
  }

  private scheduleCrossfadedChunk(
    tracks: [DemucsTrackData, DemucsTrackData, DemucsTrackData, DemucsTrackData],
    inferMs: number
  ): void {
    const outLen = this.stride;
    const now = this.playCtx.currentTime;
    let rebuffered = false;

    if (this.nextScheduleTime === null || this.nextScheduleTime < now + 0.04) {
      if (this.nextScheduleTime !== null) rebuffered = true;
      this.nextScheduleTime = now + 0.12;
    }

    const startTime = this.nextScheduleTime;
    const nextTail: DemucsTrackData[] = [];

    for (let t = 0; t < 4; t++) {
      const audioBuf = this.playCtx.createBuffer(2, outLen, this.sampleRate);
      const dstL = audioBuf.getChannelData(0);
      const dstR = audioBuf.getChannelData(1);
      const srcL = tracks[t].left;
      const srcR = tracks[t].right;

      if (this.prevTail) {
        const tailL = this.prevTail[t].left;
        const tailR = this.prevTail[t].right;
        const ov = Math.min(this.overlap, outLen);
        for (let i = 0; i < ov; i++) {
          const alpha = i / ov;
          const inv = 1 - alpha;
          dstL[i] = tailL[i] * inv + srcL[i] * alpha;
          dstR[i] = tailR[i] * inv + srcR[i] * alpha;
        }
        for (let i = ov; i < outLen; i++) {
          dstL[i] = srcL[i];
          dstR[i] = srcR[i];
        }
      } else {
        // First segment: short 15ms fade-in for click-free start
        const fadeLen = Math.min(660, outLen);
        for (let i = 0; i < fadeLen; i++) {
          const g = i / fadeLen;
          dstL[i] = srcL[i] * g;
          dstR[i] = srcR[i] * g;
        }
        for (let i = fadeLen; i < outLen; i++) {
          dstL[i] = srcL[i];
          dstR[i] = srcR[i];
        }
      }

      // Save tail [stride .. trainingSamples) for seamless crossfade with next chunk
      nextTail.push({
        left: srcL.slice(outLen, outLen + this.overlap),
        right: srcR.slice(outLen, outLen + this.overlap),
      });

      const srcNode = this.playCtx.createBufferSource();
      srcNode.buffer = audioBuf;
      srcNode.connect(this.gainNodes[t]);
      srcNode.onended = () => {
        this.activeSources.delete(srcNode);
      };
      this.activeSources.add(srcNode);
      srcNode.start(startTime);
    }

    this.prevTail = nextTail as [
      DemucsTrackData,
      DemucsTrackData,
      DemucsTrackData,
      DemucsTrackData,
    ];
    this.nextScheduleTime = startTime + outLen / this.sampleRate;
    this.segmentsPlayed++;

    this.onStatus({
      state: rebuffered ? 'rebuffering' : 'playing',
      bufferedSec: Math.max(0, this.nextScheduleTime - this.playCtx.currentTime),
      segmentsPlayed: this.segmentsPlayed,
      lastInferMs: Math.round(inferMs),
    });
  }

  private drainQueue(): void {
    if (this.inferBusy || this.stopped) return;
    this.inferBusy = true;

    void (async () => {
      try {
        while (
          !this.stopped &&
          this.nextSegmentStart + this.trainingSamples <= this.capturedSamples
        ) {
          const { left, right } = this.extractWindow(this.nextSegmentStart);
          const t0 = performance.now();
          const tracks = await inferSingleSegment(this.session, left, right);
          const inferMs = performance.now() - t0;

          if (this.stopped) break;
          this.nextSegmentStart += this.stride;
          this.trimConsumedChunks();
          this.scheduleCrossfadedChunk(tracks, inferMs);
        }
      } finally {
        this.inferBusy = false;
      }
    })();
  }

  stop(): void {
    this.stopped = true;
    this.activeSources.forEach((s) => {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // ignore
      }
    });
    this.activeSources.clear();
    this.gainNodes.forEach((g) => {
      try {
        g.disconnect();
      } catch {
        // ignore
      }
    });
    this.rawLeftChunks = [];
    this.rawRightChunks = [];
    this.prevTail = null;
  }
}
