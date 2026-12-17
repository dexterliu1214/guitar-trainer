import { useCallback, useEffect, useRef, useState } from 'react';

export type StemName =
  | 'guitar'
  | 'vocals'
  | 'drums'
  | 'bass'
  | 'piano'
  | 'other';

export const STEM_ORDER: StemName[] = [
  'guitar',
  'vocals',
  'drums',
  'bass',
  'piano',
  'other',
];

export const STEM_LABELS: Record<
  StemName,
  { zh: string; en: string; emoji: string; accent: string }
> = {
  guitar: { zh: '吉他', en: 'Guitar', emoji: '🎸', accent: 'text-amber-300' },
  vocals: { zh: '人聲', en: 'Vocals', emoji: '🎤', accent: 'text-cyan-300' },
  drums: { zh: '鼓組', en: 'Drums', emoji: '🥁', accent: 'text-rose-300' },
  bass: { zh: '貝斯', en: 'Bass', emoji: '🔊', accent: 'text-indigo-300' },
  piano: { zh: '鋼琴', en: 'Piano', emoji: '🎹', accent: 'text-emerald-300' },
  other: { zh: '其他', en: 'Other', emoji: '✨', accent: 'text-zinc-300' },
};

export interface StemChannelState {
  volume: number; // 0..1
  muted: boolean;
  solo: boolean;
}

export type StemJobStatus =
  | 'idle'
  | 'downloading'
  | 'separating'
  | 'ready'
  | 'error';

export interface StemServerHealth {
  online: boolean;
  model?: string;
  device?: string;
  cachedCount?: number;
}

function getInitialServerUrl(): string {
  if (typeof window !== 'undefined') {
    const { hostname, port, origin } = window.location;
    if ((hostname === 'localhost' || hostname === '127.0.0.1') && port === '8765') {
      return origin;
    }
  }
  return 'http://localhost:8765';
}

function makeDefaultMixer(): Record<StemName, StemChannelState> {
  return {
    // Guitar starts muted so the user can immediately play over a guitarless backing track!
    guitar: { volume: 1, muted: true, solo: false },
    vocals: { volume: 1, muted: false, solo: false },
    drums: { volume: 1, muted: false, solo: false },
    bass: { volume: 1, muted: false, solo: false },
    piano: { volume: 1, muted: false, solo: false },
    other: { volume: 1, muted: false, solo: false },
  };
}

export interface UseStemPlayerReturn {
  serverUrl: string;
  serverHealth: StemServerHealth;
  checkServerHealth: () => Promise<void>;
  jobStatus: StemJobStatus;
  progressText: string;
  jobError: string | null;
  availableStems: StemName[];
  stemModeActive: boolean;
  setStemModeActive: (active: boolean) => void;
  startSeparation: (videoId: string, title?: string) => Promise<void>;
  mixer: Record<StemName, StemChannelState>;
  setStemVolume: (stem: StemName, volume: number) => void;
  toggleStemMute: (stem: StemName) => void;
  toggleStemSolo: (stem: StemName) => void;
  setGuitarQuickLevel: (mode: 'mute' | 'quiet' | 'full') => void;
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
  videoId: string | null,
  onTimeTick?: (currentTime: number, isPlaying: boolean) => void
): UseStemPlayerReturn {
  const [serverUrl, setServerUrl] = useState<string>(getInitialServerUrl);
  const [serverHealth, setServerHealth] = useState<StemServerHealth>({
    online: false,
  });
  const [jobStatus, setJobStatus] = useState<StemJobStatus>('idle');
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
  const masterStemRef = useRef<StemName | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const onTimeTickRef = useRef(onTimeTick);
  onTimeTickRef.current = onTimeTick;

  const cleanupAudioElements = useCallback(() => {
    Object.values(audioMapRef.current).forEach((el) => {
      if (!el) return;
      el.pause();
      el.src = '';
    });
    audioMapRef.current = {};
    masterStemRef.current = null;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  const applyMixerVolumes = useCallback(
    (nextMixer: Record<StemName, StemChannelState>) => {
      const anySolo = STEM_ORDER.some((s) => nextMixer[s].solo);
      for (const name of STEM_ORDER) {
        const el = audioMapRef.current[name];
        if (!el) continue;
        const ch = nextMixer[name];
        const audible = anySolo ? ch.solo : !ch.muted;
        el.volume = audible ? Math.max(0, Math.min(1, ch.volume)) : 0;
      }
    },
    []
  );

  useEffect(() => {
    applyMixerVolumes(mixer);
  }, [mixer, applyMixerVolumes]);

  const loadStemUrls = useCallback(
    (stems: Record<string, string>, autoActivate = true) => {
      cleanupAudioElements();
      const loadedNames: StemName[] = [];

      for (const name of STEM_ORDER) {
        const url = stems[name];
        if (!url) continue;
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.preload = 'auto';
        audio.src = url;
        // Preserve pitch when slowing down for guitar practice!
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
      if (autoActivate && loadedNames.length > 0) {
        setStemModeActive(true);
      }
    },
    [cleanupAudioElements, playbackRate, applyMixerVolumes]
  );

  const checkServerHealth = useCallback(async () => {
    const candidates = Array.from(
      new Set([
        getInitialServerUrl(),
        'http://localhost:8765',
        'http://127.0.0.1:8765',
      ])
    );

    for (const candidate of candidates) {
      try {
        const res = await fetch(`${candidate}/health`, {
          signal: AbortSignal.timeout(2000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          ok: boolean;
          model?: string;
          device?: string;
          cachedCount?: number;
        };
        if (data.ok) {
          setServerUrl(candidate);
          setServerHealth({
            online: true,
            model: data.model,
            device: data.device,
            cachedCount: data.cachedCount,
          });
          return;
        }
      } catch {
        // Try next candidate
      }
    }

    setServerHealth({ online: false });
  }, []);

  useEffect(() => {
    void checkServerHealth();
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
      cleanupAudioElements();
    };
  }, [checkServerHealth, cleanupAudioElements]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  // When videoId changes, reset audio elements and auto-check if cached stems already exist!
  useEffect(() => {
    stopPolling();
    cleanupAudioElements();
    setStemModeActive(false);
    setAvailableStems([]);
    setJobStatus('idle');
    setProgressText('');
    setJobError(null);

    if (!videoId || !serverHealth.online) return;

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`${serverUrl}/api/status/${videoId}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          status: StemJobStatus;
          progressText?: string;
          error?: string;
          stems?: Record<string, string>;
        };
        if (cancelled) return;
        if (data.status === 'ready' && data.stems) {
          setJobStatus('ready');
          setProgressText('已找到本機快取的 6 軌分離音檔！');
          loadStemUrls(data.stems, false);
        }
      } catch {
        // ignore
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [videoId, serverHealth.online]); // eslint-disable-line react-hooks/exhaustive-deps

  const startSeparation = useCallback(
    async (targetVideoId: string, title = '') => {
      stopPolling();
      setJobError(null);
      setJobStatus('downloading');
      setProgressText('正在連線至本機 AI 分軌服務…');

      try {
        const res = await fetch(`${serverUrl}/api/separate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoId: targetVideoId, title }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          status: StemJobStatus;
          progressText?: string;
          error?: string;
          stems?: Record<string, string>;
        };

        setJobStatus(data.status);
        setProgressText(data.progressText ?? '');

        if (data.status === 'ready' && data.stems) {
          loadStemUrls(data.stems, true);
          return;
        }

        // Poll every 1.5s until ready or error
        pollTimerRef.current = window.setInterval(async () => {
          try {
            const stRes = await fetch(
              `${serverUrl}/api/status/${targetVideoId}`
            );
            if (!stRes.ok) return;
            const st = (await stRes.json()) as {
              status: StemJobStatus;
              progressText?: string;
              error?: string;
              stems?: Record<string, string>;
            };
            setJobStatus(st.status);
            setProgressText(st.progressText ?? '');
            if (st.status === 'ready' && st.stems) {
              stopPolling();
              loadStemUrls(st.stems, true);
              void checkServerHealth();
            } else if (st.status === 'error') {
              stopPolling();
              setJobError(st.error || 'AI 分軌過程發生錯誤');
            }
          } catch {
            // Keep polling briefly in case of transient hiccup
          }
        }, 1500);
      } catch (err) {
        setJobStatus('error');
        setJobError(
          err instanceof Error
            ? `無法連線本機 AI 分軌服務（請確認已執行 ./server/start.sh）：${err.message}`
            : '無法連線本機 AI 分軌服務'
        );
      }
    },
    [serverUrl, stopPolling, loadStemUrls, checkServerHealth]
  );

  // Synchronized transport controls across all 6 stems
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

  // 50ms clock + phase-drift sync across all 6 stems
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

      // Re-align any slightly drifted stem every ~250ms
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
      [stem]: { ...prev[stem], volume, muted: volume === 0 ? true : false },
    }));
  }, []);

  const toggleStemMute = useCallback((stem: StemName) => {
    setMixer((prev) => ({
      ...prev,
      [stem]: { ...prev[stem], muted: !prev[stem].muted },
    }));
  }, []);

  const toggleStemSolo = useCallback((stem: StemName) => {
    setMixer((prev) => ({
      ...prev,
      [stem]: { ...prev[stem], solo: !prev[stem].solo },
    }));
  }, []);

  const setGuitarQuickLevel = useCallback(
    (mode: 'mute' | 'quiet' | 'full') => {
      setMixer((prev) => ({
        ...prev,
        guitar:
          mode === 'mute'
            ? { ...prev.guitar, muted: true, solo: false }
            : mode === 'quiet'
              ? { volume: 0.3, muted: false, solo: false }
              : { volume: 1, muted: false, solo: false },
      }));
    },
    []
  );

  return {
    serverUrl,
    serverHealth,
    checkServerHealth,
    jobStatus,
    progressText,
    jobError,
    availableStems,
    stemModeActive,
    setStemModeActive,
    startSeparation,
    mixer,
    setStemVolume,
    toggleStemMute,
    toggleStemSolo,
    setGuitarQuickLevel,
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
