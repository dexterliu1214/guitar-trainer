import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BrowserSeparationOutput,
  StreamingDemucsSession,
} from '../audio/browserDemucs';

interface ExtendedDisplayMediaOptions extends DisplayMediaStreamOptions {
  preferCurrentTab?: boolean;
  selfBrowserSurface?: 'include' | 'exclude';
  surfaceSwitching?: 'include' | 'exclude';
}

const PCM_CAPTURE_WORKLET = `
class StereoPcmTapProcessor extends AudioWorkletProcessor {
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
    const len = ch0.length;

    for (let i = 0; i < len; i++) {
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
registerProcessor('stereo-pcm-tap', StereoPcmTapProcessor);
`;

export type TabCapturePhase =
  | 'idle'
  | 'loading-model'
  | 'capturing'
  | 'finalizing';

export interface StartStreamingCaptureOptions {
  label: string;
  onReadyToPlayYouTube: () => void;
  onFinalized: (output: BrowserSeparationOutput, label: string) => void;
  onStoppedOrCancelled: () => void;
}

export interface UseTabAudioCaptureReturn {
  isSupported: boolean;
  phase: TabCapturePhase;
  elapsedSec: number;
  segmentsDone: number;
  separatedSec: number;
  statusText: string;
  statusPct: number;
  captureError: string | null;
  startStreamingCapture: (opts: StartStreamingCaptureOptions) => Promise<void>;
  stopAndFinalize: () => Promise<void>;
  cancelCapture: () => void;
}

/**
 * Captures uncompressed 44.1kHz stereo PCM directly from the current browser tab
 * while YouTube plays, feeding 7.8s windows live into WebGPU/WASM Demucs in the background!
 */
export function useTabAudioCapture(): UseTabAudioCaptureReturn {
  const [phase, setPhase] = useState<TabCapturePhase>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [segmentsDone, setSegmentsDone] = useState(0);
  const [separatedSec, setSeparatedSec] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [statusPct, setStatusPct] = useState(0);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const sessionRef = useRef<StreamingDemucsSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef(0);
  const optsRef = useRef<StartStreamingCaptureOptions | null>(null);
  const finalizingRef = useRef(false);

  const isSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getDisplayMedia) &&
    typeof AudioContext !== 'undefined';

  const stopHardwareCapture = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      try {
        workletNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      workletNodeRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      sessionRef.current?.abort();
      stopHardwareCapture();
    };
  }, [stopHardwareCapture]);

  const stopAndFinalize = useCallback(async () => {
    if (finalizingRef.current || !sessionRef.current) return;
    finalizingRef.current = true;
    const activeSession = sessionRef.current;
    const opts = optsRef.current;

    stopHardwareCapture();
    opts?.onStoppedOrCancelled();
    setPhase('finalizing');
    setStatusText('正在收尾最後一小段並無縫拼接 4 軌音檔…');
    setStatusPct(80);

    try {
      const output = await activeSession.finalize((_p, text, pct) => {
        setStatusText(text);
        setStatusPct(pct);
      });
      sessionRef.current = null;
      setPhase('idle');
      setStatusText('');
      setStatusPct(0);
      opts?.onFinalized(
        output,
        opts.label || `YouTube 邊播邊拆 (${Math.round(output.duration)}s)`
      );
    } catch (err) {
      sessionRef.current = null;
      setPhase('idle');
      setCaptureError(
        err instanceof Error ? err.message : '收尾拆軌時發生錯誤，請再試一次。'
      );
    } finally {
      finalizingRef.current = false;
    }
  }, [stopHardwareCapture]);

  const cancelCapture = useCallback(() => {
    sessionRef.current?.abort();
    sessionRef.current = null;
    stopHardwareCapture();
    optsRef.current?.onStoppedOrCancelled();
    setPhase('idle');
    setElapsedSec(0);
    setSegmentsDone(0);
    setSeparatedSec(0);
    setStatusText('');
    setStatusPct(0);
    finalizingRef.current = false;
  }, [stopHardwareCapture]);

  const startStreamingCapture = useCallback(
    async (opts: StartStreamingCaptureOptions) => {
      setCaptureError(null);
      if (!isSupported) {
        setCaptureError(
          '目前瀏覽器不支援分頁音訊擷取，請使用桌機版 Chrome / Edge / Arc 瀏覽器。'
        );
        return;
      }

      optsRef.current = opts;
      finalizingRef.current = false;

      // 1. Call getDisplayMedia IMMEDIATELY inside user click gesture!
      let stream: MediaStream;
      try {
        const displayOpts: ExtendedDisplayMediaOptions = {
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          preferCurrentTab: true,
          selfBrowserSurface: 'include',
          surfaceSwitching: 'exclude',
        };
        stream = await navigator.mediaDevices.getDisplayMedia(displayOpts);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes('NotAllowed') && !msg.includes('cancel')) {
          setCaptureError(`無法啟動分頁內錄：${msg}`);
        }
        return;
      }

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        setCaptureError(
          '未取得分頁音訊！請在彈窗中選「目前分頁」並確認開啟「分享分頁音訊」。'
        );
        return;
      }

      streamRef.current = stream;

      try {
        // 2. Ensure HTDemucs ONNX model is loaded & ready BEFORE starting playback
        setPhase('loading-model');
        setStatusPct(2);
        setStatusText('正在準備瀏覽器 AI 拆軌模型…');

        const { ensureDemucsLoaded, StreamingDemucsSession: SessionClass } =
          await import('../audio/browserDemucs');

        const { session, backend } = await ensureDemucsLoaded(
          (_p, text, pct) => {
            setStatusText(text);
            setStatusPct(pct);
          }
        );

        // If user cancelled while model was loading
        if (!streamRef.current) return;

        // 3. Create 44.1kHz AudioContext + inline AudioWorklet PCM Tap
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx({ sampleRate: 44100 });
        ctxRef.current = ctx;

        const blob = new Blob([PCM_CAPTURE_WORKLET], {
          type: 'application/javascript',
        });
        const workletUrl = URL.createObjectURL(blob);
        await ctx.audioWorklet.addModule(workletUrl);
        URL.revokeObjectURL(workletUrl);

        const source = ctx.createMediaStreamSource(
          new MediaStream(audioTracks)
        );
        const tapNode = new AudioWorkletNode(ctx, 'stereo-pcm-tap', {
          numberOfInputs: 1,
          numberOfOutputs: 0,
        });
        workletNodeRef.current = tapNode;

        setSegmentsDone(0);
        setSeparatedSec(0);

        const streamingSession = new SessionClass(
          session,
          backend,
          ctx.sampleRate,
          (doneCount, doneSec) => {
            setSegmentsDone(doneCount);
            setSeparatedSec(Math.round(doneSec));
          }
        );
        sessionRef.current = streamingSession;

        tapNode.port.onmessage = (
          ev: MessageEvent<{ left: Float32Array; right: Float32Array }>
        ) => {
          streamingSession.pushStereoPcm(ev.data.left, ev.data.right);
        };

        source.connect(tapNode);

        // Handle user clicking Chrome's floating "Stop sharing" button
        audioTracks[0].addEventListener('ended', () => {
          if (sessionRef.current && !finalizingRef.current) {
            void stopAndFinalize();
          }
        });

        // 4. Start capturing + automatically start YouTube playback!
        startTimeRef.current = Date.now();
        setElapsedSec(0);
        setPhase('capturing');
        setStatusText(`邊播邊拆中（${backend.toUpperCase()} 背景每 6 秒自動拆完一段）`);

        timerRef.current = window.setInterval(() => {
          setElapsedSec(Math.floor((Date.now() - startTimeRef.current) / 1000));
        }, 250);

        opts.onReadyToPlayYouTube();
      } catch (err) {
        stopHardwareCapture();
        sessionRef.current?.abort();
        sessionRef.current = null;
        setPhase('idle');
        setCaptureError(
          err instanceof Error
            ? `啟動邊播邊拆失敗：${err.message}`
            : '啟動邊播邊拆失敗'
        );
      }
    },
    [isSupported, stopHardwareCapture, stopAndFinalize]
  );

  return {
    isSupported,
    phase,
    elapsedSec,
    segmentsDone,
    separatedSec,
    statusText,
    statusPct,
    captureError,
    startStreamingCapture,
    stopAndFinalize,
    cancelCapture,
  };
}
