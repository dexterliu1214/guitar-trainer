import * as ort from 'onnxruntime-web';
import {
  CONSTANTS,
  DemucsProcessor,
  type DemucsSeparationResult,
} from 'demucs-web';

const MODEL_CACHE_NAME = 'rifflab-demucs-onnx-v1';
const ORT_WASM_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';

let cachedProcessor: DemucsProcessor | null = null;
let cachedBackend: 'webgpu' | 'wasm' = 'wasm';

export interface BrowserSeparationCallbacks {
  onStatus: (phase: 'model' | 'decode' | 'separate' | 'encode', text: string, pct: number) => void;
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
  view.setUint16(20, 1, true); // PCM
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

/**
 * Decodes any user-dropped audio file (MP3/WAV/M4A/FLAC) and resamples cleanly to 44.1kHz stereo.
 */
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

/**
 * Fetches the HTDemucs ONNX model (~172MB) with persistent Browser Cache API storage
 * so users only download it once!
 */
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
      // Cache API unavailable; fall through to direct fetch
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
 * Runs pure client-side HTDemucs 4-stem separation (drums, bass, other/guitar, vocals)
 * completely inside the browser via WebGPU / WASM — zero backend server required!
 */
export async function separateAudioInBrowser(
  file: File,
  callbacks: BrowserSeparationCallbacks
): Promise<{
  backend: 'webgpu' | 'wasm';
  duration: number;
  stems: {
    other: string;
    vocals: string;
    drums: string;
    bass: string;
  };
  rawResult: DemucsSeparationResult;
}> {
  // Configure ONNX Runtime Web to work cleanly on GitHub Pages without requiring COOP/COEP
  ort.env.wasm.wasmPaths = ORT_WASM_CDN;
  ort.env.wasm.numThreads = window.crossOriginIsolated
    ? Math.min(4, navigator.hardwareConcurrency || 4)
    : 1;

  if (!cachedProcessor) {
    cachedBackend = await detectBrowserAccelerator();
    callbacks.onStatus(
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
        callbacks.onStatus(
          'model',
          `正在下載 HTDemucs 模型到瀏覽器快取：${loadedMb} / ${totalMb} MB (${pct}%)`,
          pct
        );
      }
    );

    callbacks.onStatus(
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
    await processor.loadModel(modelBuffer);
    cachedProcessor = processor;
  }

  // Decode & resample audio file to 44.1kHz stereo
  callbacks.onStatus('decode', '正在解碼並重取樣音檔（44.1 kHz 立體聲）…', 10);
  const { left, right, duration } = await decodeAndResampleTo44100(file);

  // Hook live segment progress
  const processorWithProgress = cachedProcessor as unknown as {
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
      `純瀏覽器 ${cachedBackend.toUpperCase()} AI 分軌中：第 ${currentSegment}/${totalSegments} 段 (${pct}%)`,
      pct
    );
  };

  callbacks.onStatus(
    'separate',
    `開始純瀏覽器 ${cachedBackend.toUpperCase()} AI 分軌…`,
    1
  );
  const result = await cachedProcessor.separate(left, right);

  callbacks.onStatus('encode', '正在封裝 4 軌音檔到瀏覽器混音台…', 96);
  const otherUrl = URL.createObjectURL(
    encodeStereoWavBlob(result.other.left, result.other.right)
  );
  const vocalsUrl = URL.createObjectURL(
    encodeStereoWavBlob(result.vocals.left, result.vocals.right)
  );
  const drumsUrl = URL.createObjectURL(
    encodeStereoWavBlob(result.drums.left, result.drums.right)
  );
  const bassUrl = URL.createObjectURL(
    encodeStereoWavBlob(result.bass.left, result.bass.right)
  );

  return {
    backend: cachedBackend,
    duration,
    stems: {
      other: otherUrl,
      vocals: vocalsUrl,
      drums: drumsUrl,
      bass: bassUrl,
    },
    rawResult: result,
  };
}
