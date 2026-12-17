import { useCallback, useEffect, useRef, useState } from 'react';
import type { DemucsSeparationResult } from 'demucs-web';
import type { BrowserSeparationOutput } from '../audio/browserDemucs';

export type StemName = 'other' | 'vocals' | 'drums' | 'bass';

export const STEM_ORDER: StemName[] = ['other', 'vocals', 'drums', 'bass'];

export const STEM_LABELS: Record<
  StemName,
  { zh: string; en: string; emoji: string; accent: string; note?: string }
> = {
  other: {
    zh: '吉他 / 和聲',
    en: 'Guitar & Other',
    emoji: '🎸',
    accent: 'text-amber-300',
    note: '電吉他與和弦樂器主軌',
  },
  vocals: { zh: '人聲', en: 'Vocals', emoji: '🎤', accent: 'text-cyan-300' },
  drums: { zh: '鼓組', en: 'Drums', emoji: '🥁', accent: 'text-rose-300' },
  bass: { zh: '貝斯', en: 'Bass', emoji: '🔊', accent: 'text-indigo-300' },
};

export interface StemChannelState {
  volume: number; // 0..1
  muted: boolean;
  solo: boolean;
}

export type StemJobStatus =
  | 'idle'
  | 'loading-model'
  | 'separating'
  | 'ready'
  | 'error';

function makeDefaultMixer(): Record<StemName, StemChannelState> {
  return {
    // Mute Guitar/Other by default once AI separation finishes!
    other: { volume: 1, muted: true, solo: false },
    vocals: { volume: 1, muted: false, solo: false },
    drums: { volume: 1, muted: false, solo: false },
    bass: { volume: 1, muted: false, solo: false },
  };
}

export interface UseStemPlayerReturn {
  accelerator: 'webgpu' | 'wasm';
  loadedFileName: string | null;
  jobStatus: StemJobStatus;
  progressPct: number;
  progressText: string;
  jobError: string | null;
  availableStems: StemName[];
  stemModeActive: boolean;
  setStemModeActive: (active: boolean) => void;
  separateLocalFile: (file: File) => Promise<void>;
  loadSeparatedOutput: (output: BrowserSeparationOutput, label: string) => void;
  exportBackingTrackWav: () => void;
  clearStems: () => void;
  mixer: Record<StemName, StemChannelState>;
  setStemVolume: (stem: StemName, volume: number) => void;
  toggleStemMute: (stem: StemName) => void;
  toggleStemSolo: (stem: StemName) => void;
  setGuitarQuickLevel: (mode: 'mute' | 'quiet' | 'full') => void;
  toggleMuteAll: () => void;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  setRate: (rate: number) => void;
}

export function useStemPlayer(
  onTimeTick?: (currentTime: number, isPlaying: boolean) => void
): UseStemPlayerReturn {
  const [accelerator, setAccelerator] = useState<'webgpu' | 'wasm'>('wasm');
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<StemJobStatus>('idle');
  const [progressPct, setProgressPct] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [jobError, setJobError] = useState<string | null>(null);
  const [availableStems, setAvailableStems] = useState<StemName[]>([]);
  const [stemModeActive, setStemModeActive] = useState(false);
  const [mixer, setMixer] = useState<Record<StemName, StemChannelState>>(
    makeDefaultMixer
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  const audioMapRef = useRef<Partial<Record<StemName, HTMLAudioElement>>>({});
  const blobUrlsRef = useRef<string[]>([]);
  const rawResultRef = useRef<DemucsSeparationResult | null>(null);
  const masterStemRef = useRef<StemName | null>(null);
  const onTimeTickRef = useRef(onTimeTick);
  onTimeTickRef.current = onTimeTick;

  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
      const navGpu = (
        navigator as Navigator & {
          gpu?: { requestAdapter: () => Promise<unknown> };
        }
      ).gpu;
      void navGpu
        ?.requestAdapter()
        .then((adapter) => setAccelerator(adapter ? 'webgpu' : 'wasm'))
        .catch(() => setAccelerator('wasm'));
    }
  }, []);

  const cleanupAudioElements = useCallback(() => {
    Object.values(audioMapRef.current).forEach((el) => {
      if (!el) return;
      el.pause();
      el.src = '';
    });
    blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    blobUrlsRef.current = [];
    audioMapRef.current = {};
    rawResultRef.current = null;
    masterStemRef.current = null;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudioElements();
    };
  }, [cleanupAudioElements]);

  const applyMixerVolumes = useCallback(
    (nextMixer: Record<StemName, StemChannelState>) => {
      const anySolo = STEM_ORDER.some(
        (s) => nextMixer[s].solo && !nextMixer[s].muted
      );
      for (const name of STEM_ORDER) {
        const el = audioMapRef.current[name];
        if (!el) continue;
        const ch = nextMixer[name];
        const audible = !ch.muted && (!anySolo || ch.solo);
        el.muted = !audible;
        el.volume = audible ? Math.max(0, Math.min(1, ch.volume)) : 0;
      }
    },
    []
  );

  useEffect(() => {
    applyMixerVolumes(mixer);
  }, [mixer, applyMixerVolumes]);

  const mountStemUrls = useCallback(
    (stems: Record<StemName, string>, knownDuration: number) => {
      const loadedNames: StemName[] = [];

      for (const name of STEM_ORDER) {
        const url = stems[name];
        if (!url) continue;
        blobUrlsRef.current.push(url);
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = url;
        const pitchAudio = audio as HTMLAudioElement & {
          preservesPitch?: boolean;
          webkitPreservesPitch?: boolean;
        };
        if ('preservesPitch' in pitchAudio) pitchAudio.preservesPitch = true;
        if ('webkitPreservesPitch' in pitchAudio) {
          pitchAudio.webkitPreservesPitch = true;
        }
        audio.playbackRate = playbackRate;
        audioMapRef.current[name] = audio;
        loadedNames.push(name);
      }

      const master: StemName | null = loadedNames.includes('drums')
        ? 'drums'
        : loadedNames[0] ?? null;
      masterStemRef.current = master;
      setDuration(knownDuration);

      if (master && audioMapRef.current[master]) {
        const masterEl = audioMapRef.current[master]!;
        masterEl.addEventListener('loadedmetadata', () => {
          if (Number.isFinite(masterEl.duration)) {
            setDuration(masterEl.duration);
          }
        });
        masterEl.addEventListener('ended', () => {
          setIsPlaying(false);
        });
      }

      setAvailableStems(loadedNames);
      const freshMixer = makeDefaultMixer();
      setMixer(freshMixer);
      applyMixerVolumes(freshMixer);
      setStemModeActive(true);
    },
    [playbackRate, applyMixerVolumes]
  );

  const separateLocalFile = useCallback(
    async (file: File) => {
      cleanupAudioElements();
      setAvailableStems([]);
      setStemModeActive(false);
      setLoadedFileName(file.name);
      setJobError(null);
      setJobStatus('loading-model');
      setProgressPct(2);
      setProgressText('正在準備瀏覽器 AI 拆軌引擎…');

      try {
        const { separateAudioInBrowser } = await import(
          '../audio/browserDemucs'
        );
        const res = await separateAudioInBrowser(file, {
          onStatus: (phase, text, pct) => {
            setJobStatus(phase === 'model' ? 'loading-model' : 'separating');
            setProgressText(text);
            setProgressPct(pct);
          },
        });
        setAccelerator(res.backend);
        rawResultRef.current = res.rawResult;
        mountStemUrls(res.stems, res.duration);
        setJobStatus('ready');
        setProgressPct(100);
        setProgressText(
          `純瀏覽器 ${res.backend.toUpperCase()} 拆軌完成！已預設靜音「吉他 / 和聲」軌。`
        );
      } catch (err) {
        setJobStatus('error');
        setJobError(
          err instanceof Error
            ? `瀏覽器 AI 拆軌失敗：${err.message}`
            : '瀏覽器 AI 拆軌失敗，請確認檔案為有效 MP3 / WAV / M4A。'
        );
      }
    },
    [cleanupAudioElements, mountStemUrls]
  );

  const loadSeparatedOutput = useCallback(
    (output: BrowserSeparationOutput, label: string) => {
      cleanupAudioElements();
      setLoadedFileName(label);
      setJobError(null);
      setAccelerator(output.backend);
      rawResultRef.current = output.rawResult;
      mountStemUrls(output.stems, output.duration);
      setJobStatus('ready');
      setProgressPct(100);
      setProgressText(
        `純瀏覽器 ${output.backend.toUpperCase()} 邊播邊拆完成！已預設靜音「吉他 / 和聲」軌。`
      );
    },
    [cleanupAudioElements, mountStemUrls]
  );

  const exportBackingTrackWav = useCallback(() => {
    const raw = rawResultRef.current;
    if (!raw) return;

    void import('../audio/browserDemucs').then(({ encodeStereoWavBlob }) => {
      const len = raw.drums.left.length;
      const mixL = new Float32Array(len);
      const mixR = new Float32Array(len);
      const anySolo = STEM_ORDER.some((s) => mixer[s].solo);

      for (const name of STEM_ORDER) {
        const ch = mixer[name];
        const audible = anySolo ? ch.solo : !ch.muted;
        if (!audible || ch.volume <= 0) continue;
        const track = raw[name];
        const v = ch.volume;
        for (let i = 0; i < len; i++) {
          mixL[i] += track.left[i] * v;
          mixR[i] += track.right[i] * v;
        }
      }

      const blob = encodeStereoWavBlob(mixL, mixR);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const baseName = (loadedFileName || 'track').replace(/\.[^.]+$/, '');
      a.href = url;
      a.download = `${baseName}-guitarless-mix.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
  }, [mixer, loadedFileName]);

  const clearStems = useCallback(() => {
    cleanupAudioElements();
    setAvailableStems([]);
    setStemModeActive(false);
    setLoadedFileName(null);
    setJobStatus('idle');
    setProgressPct(0);
    setProgressText('');
    setJobError(null);
  }, [cleanupAudioElements]);

  const play = useCallback(() => {
    const masterName = masterStemRef.current;
    if (!masterName) return;
    const master = audioMapRef.current[masterName];
    if (!master) return;
    const t = master.currentTime;

    Object.values(audioMapRef.current).forEach((el) => {
      if (!el) return;
      if (Math.abs(el.currentTime - t) > 0.04) {
        el.currentTime = t;
      }
      void el.play().catch(() => {});
    });
    setIsPlaying(true);
  }, []);

  const pause = useCallback(() => {
    Object.values(audioMapRef.current).forEach((el) => {
      el?.pause();
    });
    setIsPlaying(false);
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      pause();
    } else {
      play();
    }
  }, [isPlaying, play, pause]);

  const seekTo = useCallback((seconds: number) => {
    const safe = Math.max(0, seconds);
    Object.values(audioMapRef.current).forEach((el) => {
      if (el) el.currentTime = safe;
    });
    setCurrentTime(safe);
  }, []);

  const setRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(1.5, Math.round(rate * 20) / 20));
    Object.values(audioMapRef.current).forEach((el) => {
      if (el) el.playbackRate = clamped;
    });
    setPlaybackRate(clamped);
  }, []);

  useEffect(() => {
    if (!stemModeActive) return;
    let tickCount = 0;
    const id = window.setInterval(() => {
      const masterName = masterStemRef.current;
      if (!masterName) return;
      const master = audioMapRef.current[masterName];
      if (!master) return;

      const t = master.currentTime;
      const playing = !master.paused && !master.ended;
      setCurrentTime(t);
      setIsPlaying(playing);
      onTimeTickRef.current?.(t, playing);

      tickCount++;
      if (playing && tickCount % 5 === 0) {
        Object.entries(audioMapRef.current).forEach(([name, el]) => {
          if (!el || name === masterName) return;
          if (Math.abs(el.currentTime - t) > 0.045) {
            el.currentTime = t;
          }
        });
      }
    }, 50);

    return () => window.clearInterval(id);
  }, [stemModeActive]);

  const setStemVolume = useCallback((stem: StemName, volume: number) => {
    setMixer((prev) => ({
      ...prev,
      [stem]: { ...prev[stem], volume, muted: volume === 0 },
    }));
  }, []);

  const toggleStemMute = useCallback((stem: StemName) => {
    setMixer((prev) => {
      const nextMuted = !prev[stem].muted;
      return {
        ...prev,
        [stem]: {
          ...prev[stem],
          muted: nextMuted,
          solo: nextMuted ? false : prev[stem].solo,
        },
      };
    });
  }, []);

  const toggleStemSolo = useCallback((stem: StemName) => {
    setMixer((prev) => {
      const nextSolo = !prev[stem].solo;
      return {
        ...prev,
        [stem]: {
          ...prev[stem],
          solo: nextSolo,
          muted: nextSolo ? false : prev[stem].muted,
        },
      };
    });
  }, []);

  const toggleMuteAll = useCallback(() => {
    setMixer((prev) => {
      const allMuted = STEM_ORDER.every((s) => prev[s].muted);
      const next = { ...prev };
      for (const s of STEM_ORDER) {
        next[s] = {
          ...prev[s],
          muted: !allMuted,
          solo: false,
        };
      }
      return next;
    });
  }, []);

  const setGuitarQuickLevel = useCallback(
    (mode: 'mute' | 'quiet' | 'full') => {
      setMixer((prev) => ({
        ...prev,
        other:
          mode === 'mute'
            ? { ...prev.other, muted: true, solo: false }
            : mode === 'quiet'
              ? { volume: 0.3, muted: false, solo: false }
              : { volume: 1, muted: false, solo: false },
      }));
    },
    []
  );

  return {
    accelerator,
    loadedFileName,
    jobStatus,
    progressPct,
    progressText,
    jobError,
    availableStems,
    stemModeActive,
    setStemModeActive,
    separateLocalFile,
    loadSeparatedOutput,
    exportBackingTrackWav,
    clearStems,
    mixer,
    setStemVolume,
    toggleStemMute,
    toggleStemSolo,
    setGuitarQuickLevel,
    toggleMuteAll,
    isPlaying,
    currentTime,
    duration,
    playbackRate,
    play,
    pause,
    togglePlay,
    seekTo,
    setRate,
  };
}
