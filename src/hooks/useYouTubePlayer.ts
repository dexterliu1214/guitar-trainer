import { useCallback, useEffect, useRef, useState } from 'react';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  loadVideoById: (videoId: string) => void;
  setPlaybackRate: (rate: number) => void;
  getPlaybackRate: () => number;
  getAvailablePlaybackRates: () => number[];
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData: () => { title?: string; video_id?: string };
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId?: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onPlaybackRateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoadPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeAPI(): Promise<YTNamespace> {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<YTNamespace>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT) resolve(window.YT);
    };

    const existing = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
  });

  return apiLoadPromise;
}

export interface UseYouTubePlayerReturn {
  containerRef: React.RefObject<HTMLDivElement | null>;
  isReady: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  availableRates: number[];
  videoTitle: string;
  playerError: string | null;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  setRate: (rate: number) => void;
  setMuted: (muted: boolean) => void;
}

export function useYouTubePlayer(
  videoId: string | null,
  onTimeTick?: (currentTime: number, isPlaying: boolean) => void
): UseYouTubePlayerReturn {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const onTimeTickRef = useRef(onTimeTick);
  onTimeTickRef.current = onTimeTick;

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [availableRates, setAvailableRates] = useState<number[]>([
    0.5, 0.75, 1, 1.25,
  ]);
  const [videoTitle, setVideoTitle] = useState('');
  const [playerError, setPlayerError] = useState<string | null>(null);

  useEffect(() => {
    if (!videoId) {
      playerRef.current?.destroy();
      playerRef.current = null;
      setIsReady(false);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setVideoTitle('');
      setPlayerError(null);
      return;
    }

    let cancelled = false;
    setPlayerError(null);

    const mountPlayer = async () => {
      const YT = await loadYouTubeIframeAPI();
      if (cancelled || !containerRef.current) return;

      if (playerRef.current) {
        playerRef.current.loadVideoById(videoId);
        return;
      }

      // Create fresh child node so React doesn't lose track of containerRef
      containerRef.current.innerHTML = '';
      const mountEl = document.createElement('div');
      mountEl.className = 'w-full h-full';
      containerRef.current.appendChild(mountEl);

      playerRef.current = new YT.Player(mountEl, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            setIsReady(true);
            setDuration(e.target.getDuration() || 0);
            const rates = e.target.getAvailablePlaybackRates();
            if (rates && rates.length > 0) setAvailableRates(rates);
            const data = e.target.getVideoData?.();
            if (data?.title) setVideoTitle(data.title);
          },
          onStateChange: (e) => {
            if (cancelled) return;
            // 1 = PLAYING, 2 = PAUSED, 0 = ENDED, 3 = BUFFERING
            const playing = e.data === 1;
            setIsPlaying(playing);
            const dur = e.target.getDuration?.() || 0;
            if (dur > 0) setDuration(dur);
            const data = e.target.getVideoData?.();
            if (data?.title) setVideoTitle(data.title);
          },
          onPlaybackRateChange: (e) => {
            if (cancelled) return;
            setPlaybackRate(e.data);
          },
          onError: (e) => {
            if (cancelled) return;
            const code = e.data;
            if (code === 101 || code === 150) {
              setPlayerError(
                '這支影片的作者禁止外部網站嵌入播放，請換另一支伴奏或 Live 影片連結。'
              );
            } else if (code === 100) {
              setPlayerError('找不到這支 YouTube 影片，請確認連結是否正確。');
            } else {
              setPlayerError(`YouTube 播放器載入失敗（錯誤碼 ${code}）。`);
            }
          },
        },
      });
    };

    void mountPlayer();

    return () => {
      cancelled = true;
    };
  }, [videoId]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, []);

  // 50ms high-precision polling for tight A-B looping
  useEffect(() => {
    if (!isReady) return;
    const id = window.setInterval(() => {
      const p = playerRef.current;
      if (!p || typeof p.getCurrentTime !== 'function') return;
      const t = p.getCurrentTime();
      const playing = p.getPlayerState?.() === 1;
      setCurrentTime(t);
      onTimeTickRef.current?.(t, playing);
    }, 50);
    return () => window.clearInterval(id);
  }, [isReady]);

  const play = useCallback(() => {
    playerRef.current?.playVideo();
  }, []);

  const pause = useCallback(() => {
    playerRef.current?.pauseVideo();
  }, []);

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (p.getPlayerState?.() === 1) {
      p.pauseVideo();
    } else {
      p.playVideo();
    }
  }, []);

  const seekTo = useCallback((seconds: number) => {
    const safe = Math.max(0, seconds);
    playerRef.current?.seekTo(safe, true);
    setCurrentTime(safe);
  }, []);

  const setRate = useCallback((rate: number) => {
    const clamped = Math.max(0.25, Math.min(2, Math.round(rate * 20) / 20));
    playerRef.current?.setPlaybackRate(clamped);
    setPlaybackRate(clamped);
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    if (muted) {
      playerRef.current?.mute?.();
    } else {
      playerRef.current?.unMute?.();
    }
  }, []);

  return {
    containerRef,
    isReady,
    isPlaying,
    currentTime,
    duration,
    playbackRate,
    availableRates,
    videoTitle,
    playerError,
    play,
    pause,
    togglePlay,
    seekTo,
    setRate,
    setMuted,
  };
}
