declare module 'demucs-web' {
  export interface DemucsProgressInfo {
    progress: number;
    currentSegment: number;
    totalSegments: number;
  }

  export interface DemucsTrackData {
    left: Float32Array;
    right: Float32Array;
  }

  export interface DemucsSeparationResult {
    drums: DemucsTrackData;
    bass: DemucsTrackData;
    other: DemucsTrackData;
    vocals: DemucsTrackData;
  }

  export interface DemucsProcessorOptions {
    ort: unknown;
    modelPath?: string;
    sessionOptions?: Record<string, unknown>;
    onProgress?: (info: DemucsProgressInfo) => void;
    onLog?: (phase: string, message: string) => void;
    onDownloadProgress?: (loaded: number, total: number) => void;
  }

  export class DemucsProcessor {
    session: unknown;
    constructor(options: DemucsProcessorOptions);
    loadModel(modelPathOrBuffer?: string | ArrayBuffer): Promise<unknown>;
    separate(
      leftChannel: Float32Array,
      rightChannel: Float32Array
    ): Promise<DemucsSeparationResult>;
  }

  export function prepareModelInput(
    leftChannel: Float32Array,
    rightChannel: Float32Array
  ): {
    waveform: Float32Array;
    magSpec: Float32Array;
    numBins: number;
    numFrames: number;
    originalLength: number;
  };

  export function standaloneMask(freqOutput: Float32Array): Array<{
    leftReal: Float32Array;
    leftImag: Float32Array;
    rightReal: Float32Array;
    rightImag: Float32Array;
  }>;

  export function standaloneIspec(
    trackSpec: {
      leftReal: Float32Array;
      leftImag: Float32Array;
      rightReal: Float32Array;
      rightImag: Float32Array;
    },
    targetLength: number
  ): DemucsTrackData;

  export const CONSTANTS: {
    SAMPLE_RATE: number;
    FFT_SIZE: number;
    HOP_SIZE: number;
    TRAINING_SAMPLES: number;
    MODEL_SPEC_BINS: number;
    MODEL_SPEC_FRAMES: number;
    SEGMENT_OVERLAP: number;
    TRACKS: ['drums', 'bass', 'other', 'vocals'];
    DEFAULT_MODEL_URL: string;
  };
}
