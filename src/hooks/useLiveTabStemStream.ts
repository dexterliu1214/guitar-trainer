import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  LiveStemChannelLevels,
  LiveStreamingDemucsPlayer,
} from '../audio/browserDemucs';
import type { StemChannelState, StemName } from './useStemPlayer';
import { STEM_ORDER } from './useStemPlayer';

interface ExtendedAudioConstraints extends MediaTrackConstraints {
  suppressLocalAudioPlayback?: boolean;
}

interface ExtendedDisplayMediaOptions extends DisplayMediaStreamOptions {
  selfBrowserSurface?: 'include' | 'exclude';
  surfaceSwitching?: 'include' | 'exclude';
  audio: boolean | ExtendedAudioConstraints;
}

const LIVE_PCM_WORKLET = `
class LiveStereoTapProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufSize = 4096;
    this.leftBuf = new Float32Array(this.bufSize);
    this.rightBuf = new Float32Array(this.bufSize);
    this.offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch0 = input[0];
    const ch1 = input[1] || ch0;
    for (let i = 0; i < ch0.length; i++) {
      this.leftBuf[this.offset] = ch0[i];
      this.rightBuf[this.offset] = ch1[i];
      this.offset++;
      if (this.offset >= this.bufSize) {
        this.port.postMessage(
          { left: this.leftBuf, right: this.rightBuf },
          [this.leftBuf.buffer, this.rightBuf.buffer]
        );
        this.leftBuf = new Float32Array(this.bufSize);
        this.rightBuf = new Float32Array(this.bufSize);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('live-stereo-tap', LiveStereoTapProcessor);
`;

export type LiveStreamPhase =
  | 'idle'
  | 'loading-model'
  | 'buffering'
  | 'playing'
  | 'rebuffering';

export interface UseLiveTabStemStreamReturn {
  isSupported: boolean;
  phase: LiveStreamPhase;
  statusText: string;
  statusPct: number;
  bufferedSec: number;
  segmentsPlayed: number;
  lastInferMs: number;
  sourceLabel: string | null;
  sourceSuppressed: boolean | null;
  previewStream: MediaStream | null;
  error: string | null;
  startLiveStream: () => Promise<void>;
  stopLiveStream: () => void;
}

function mixerToLevels(
  mixer: Record<StemName, StemChannelState>
): LiveStemChannelLevels {
  const anySolo = STEM_ORDER.some((s) => mixer[s].solo && !mixer[s].muted);
  const val = (name: StemName) => {
    const ch = mixer[name];
    const audible = !ch.muted && (!anySolo || ch.solo);
    return audible ? Math.max(0, Math.min(1, ch.volume)) : 0;
  };
  return {
    drums: val('drums'),
    bass: val('bass'),
    other: val('other'),
    vocals: val('vocals'),
  };
}

/**
 * Captures ANY other browser tab (YouTube, Spotify Web, etc.) while silencing
 * its original speaker output via suppressLocalAudioPlayback: true, buffers ~9s,
 * and plays continuous real-time 4-stem separated audio directly in RiffLab!
 */
export function useLiveTabStemStream(
  mixer: Record<StemName, StemChannelState>,
  onBeforeStart?: () => void
): UseLiveTabStemStreamReturn {
  const [phase, setPhase] = useState<LiveStreamPhase>('idle');
  const [statusText, setStatusText] = useState('');
  const [statusPct, setStatusPct] = useState(0);
  const [bufferedSec, setBufferedSec] = useState(0);
  const [segmentsPlayed, setSegmentsPlayed] = useState(0);
  const [lastInferMs, setLastInferMs] = useState(0);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [sourceSuppressed, setSourceSuppressed] = useState<boolean | null>(
    null
  );
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);
  const playerRef = useRef<LiveStreamingDemucsPlayer | null>(null);
  const mixerRef = useRef(mixer);
  mixerRef.current = mixer;

  const isSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getDisplayMedia) &&
    typeof AudioContext !== 'undefined';

  // Push real-time mixer slider / mute / solo changes straight to Web Audio GainNodes!
  useEffect(() => {
    playerRef.current?.setLevels(mixerToLevels(mixer));
  }, [mixer]);

  const stopLiveStream = useCallback(() => {
    playerRef.current?.stop();
    playerRef.current = null;

    if (workletRef.current) {
      workletRef.current.port.onmessage = null;
      try {
        workletRef.current.disconnect();
      } catch {
        // ignore
      }
      workletRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
    setPhase('idle');
    setBufferedSec(0);
    setSegmentsPlayed(0);
    setLastInferMs(0);
    setStatusText('');
    setStatusPct(0);
    setSourceLabel(null);
    setSourceSuppressed(null);
    setPreviewStream(null);
  }, []);

  useEffect(() => {
    return () => {
      stopLiveStream();
    };
  }, [stopLiveStream]);

  const startLiveStream = useCallback(async () => {
    setError(null);
    if (!isSupported) {
      setError(
        '目前瀏覽器不支援分頁音訊串流，請使用桌機版 Chrome / Edge / Arc 瀏覽器。'
      );
      return;
    }

    stopLiveStream();
    onBeforeStart?.();

    // Create & unlock AudioContext IMMEDIATELY inside user gesture!
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx({ sampleRate: 44100 });
    ctxRef.current = ctx;

    // 1. Call getDisplayMedia immediately inside click gesture, excluding RiffLab itself
    //    so suppressLocalAudioPlayback mutes ONLY the YouTube/Music tab, NOT RiffLab!
    let stream: MediaStream;
    try {
      const displayOpts: ExtendedDisplayMediaOptions = {
        video: true,
        audio: {
          suppressLocalAudioPlayback: true,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'include',
      };
      stream = await navigator.mediaDevices.getDisplayMedia(displayOpts);
    } catch (err) {
      void ctx.close();
      ctxRef.current = null;
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('NotAllowed') && !msg.includes('cancel')) {
        setError(`無法啟動即時串流分軌：${msg}`);
      }
      return;
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      ctxRef.current = null;
      setError(
        '未取得分頁音訊！請在彈窗切到「Chrome 分頁」，選取你的 YouTube 音樂分頁並確認開啟「分享分頁音訊」。'
      );
      return;
    }

    // Check whether Chrome actually silenced the captured tab (requires picking a Tab, not Window/Screen)
    const audioSettings = audioTracks[0].getSettings() as MediaTrackSettings & {
      suppressLocalAudioPlayback?: boolean;
    };
    const videoSettings = stream.getVideoTracks()[0]?.getSettings() as
      | (MediaTrackSettings & { displaySurface?: string })
      | undefined;
    const suppressed =
      audioSettings.suppressLocalAudioPlayback === true ||
      (audioSettings.suppressLocalAudioPlayback === undefined &&
        videoSettings?.displaySurface === 'browser');
    setSourceSuppressed(suppressed);

    streamRef.current = stream;
    const videoTracks = stream.getVideoTracks();
    // Video-only MediaStream for silent live preview inside RiffLab (never carries audio!)
    setPreviewStream(
      videoTracks.length > 0 ? new MediaStream(videoTracks) : null
    );
    const label =
      videoTracks[0]?.label || audioTracks[0]?.label || '外部音樂分頁';
    setSourceLabel(label);

    try {
      // 2. Load HTDemucs ONNX model (cached after first visit)
      setPhase('loading-model');
      setStatusPct(2);
      setStatusText('正在準備瀏覽器 AI 拆軌模型…');

      const { ensureDemucsLoaded, LiveStreamingDemucsPlayer: LivePlayerClass } =
        await import('../audio/browserDemucs');

      const { session, backend } = await ensureDemucsLoaded((_p, text, pct) => {
        setStatusText(text);
        setStatusPct(pct);
      });

      if (!streamRef.current || !ctxRef.current) return;

      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const blob = new Blob([LIVE_PCM_WORKLET], {
        type: 'application/javascript',
      });
      const workletUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(workletUrl);
      URL.revokeObjectURL(workletUrl);

      const source = ctx.createMediaStreamSource(new MediaStream(audioTracks));
      const tapNode = new AudioWorkletNode(ctx, 'live-stereo-tap', {
        numberOfInputs: 1,
        numberOfOutputs: 0,
      });
      workletRef.current = tapNode;

      setPhase('buffering');
      setStatusPct(10);
      setStatusText(
        `已靜音來源分頁原聲！正在緩衝前 8 秒進行首次 ${backend.toUpperCase()} AI 分離（請確保 YouTube 分頁正在播放）…`
      );

      const livePlayer = new LivePlayerClass(
        session,
        ctx,
        ctx.sampleRate,
        mixerToLevels(mixerRef.current),
        (st) => {
          setBufferedSec(st.bufferedSec);
          setSegmentsPlayed(st.segmentsPlayed);
          setLastInferMs(st.lastInferMs);

          if (st.state === 'buffering') {
            setPhase('buffering');
            const pct = Math.min(92, Math.round((st.bufferedSec / 7.8) * 90));
            setStatusPct(pct);
            setStatusText(
              `緩衝中 ${st.bufferedSec.toFixed(1)}s / 7.8s（完成第 1 段 AI 分離後立刻出聲，屆時可即時調整下方 4 軌！）`
            );
          } else if (st.state === 'playing') {
            setPhase('playing');
            setStatusPct(100);
            setStatusText(
              `即時串流分軌播放中（${backend.toUpperCase()} 每段運算 ${(st.lastInferMs / 1000).toFixed(1)}s / 5.8s · 下方 4 軌滑桿即時生效！）`
            );
          } else {
            setPhase('rebuffering');
            setStatusText(
              `AI 運算略慢於即時（${(st.lastInferMs / 1000).toFixed(1)}s），已自動補齊緩衝繼續播放…`
            );
          }
        }
      );
      playerRef.current = livePlayer;

      tapNode.port.onmessage = (
        ev: MessageEvent<{ left: Float32Array; right: Float32Array }>
      ) => {
        livePlayer.pushStereoPcm(ev.data.left, ev.data.right);
      };

      source.connect(tapNode);

      audioTracks[0].addEventListener('ended', () => {
        stopLiveStream();
      });
    } catch (err) {
      stopLiveStream();
      setError(
        err instanceof Error
          ? `啟動即時緩衝分軌失敗：${err.message}`
          : '啟動即時緩衝分軌失敗'
      );
    }
  }, [isSupported, stopLiveStream]);

  return {
    isSupported,
    phase,
    statusText,
    statusPct,
    bufferedSec,
    segmentsPlayed,
    lastInferMs,
    sourceLabel,
    sourceSuppressed,
    previewStream,
    error,
    startLiveStream,
    stopLiveStream,
  };
}
