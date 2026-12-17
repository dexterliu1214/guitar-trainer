import { useCallback, useEffect, useRef, useState } from 'react';
import type { DetectedPitch } from '../types/guitar';
import {
  DEFAULT_PEDALBOARD_CONFIG,
  type CabSimMode,
  type PedalType,
  type PedalboardConfig,
  type PedalboardPreset,
} from '../types/pedalboard';
import {
  GuitarPitchEngine,
  listAudioDevices,
  type AudioDeviceOption,
  type AudioInputChannel,
} from '../audio/pitchDetector';
import { useLocalStorage } from './useLocalStorage';

export interface GuitarAudioInputState {
  isListening: boolean;
  error: string | null;
  devices: AudioDeviceOption[];
  outputDevices: AudioDeviceOption[];
  supportsOutputSelection: boolean;
  selectedDeviceId: string;
  selectedOutputId: string;
  latencyMs: number | null;
  channel: AudioInputChannel;
  noiseGate: number;
  pedalboard: PedalboardConfig;
  livePitch: DetectedPitch | null;
  lastPitch: DetectedPitch | null;
  inputLevel: number; // 0..100
  startListening: (overrideDeviceId?: string) => Promise<void>;
  stopListening: () => void;
  refreshDevices: () => Promise<void>;
  setSelectedDeviceId: (id: string) => void;
  setSelectedOutputId: (id: string) => void;
  setChannel: (ch: AudioInputChannel) => void;
  setNoiseGate: (gate: number) => void;
  setMonitorEnabled: (enabled: boolean) => void;
  setMasterVolume: (vol: number) => void;
  setCabSim: (cab: CabSimMode) => void;
  togglePedal: (id: PedalType) => void;
  updatePedalParam: (id: PedalType, key: string, value: number) => void;
  movePedal: (index: number, direction: -1 | 1) => void;
  reorderPedal: (fromIndex: number, toIndex: number) => void;
  applyPreset: (preset: PedalboardPreset) => void;
}

export function useGuitarAudioInput(): GuitarAudioInputState {
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [outputDevices, setOutputDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceIdState] = useState('default');
  const [selectedOutputId, setSelectedOutputIdState] = useState('default');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [channel, setChannelState] = useState<AudioInputChannel>('mix');
  const [noiseGate, setNoiseGateState] = useState(0.01);
  const [pedalboard, setPedalboard] = useLocalStorage<PedalboardConfig>(
    'rifflab.pedalboard',
    DEFAULT_PEDALBOARD_CONFIG
  );
  const [livePitch, setLivePitch] = useState<DetectedPitch | null>(null);
  const [lastPitch, setLastPitch] = useState<DetectedPitch | null>(null);
  const [inputLevel, setInputLevel] = useState(0);

  const engineRef = useRef<GuitarPitchEngine | null>(null);
  const configRef = useRef({
    deviceId: 'default',
    outputDeviceId: 'default',
    channel: 'mix' as AudioInputChannel,
    noiseGate: 0.01,
    pedalboard,
  });

  const supportsOutputSelection =
    typeof AudioContext !== 'undefined' &&
    'setSinkId' in AudioContext.prototype;

  useEffect(() => {
    configRef.current.pedalboard = pedalboard;
    engineRef.current?.applyLiveConfig({ pedalboard });
  }, [pedalboard]);

  const refreshDevices = useCallback(async () => {
    try {
      const { inputs, outputs } = await listAudioDevices();
      setDevices(inputs);
      setOutputDevices(outputs);
    } catch {
      // Ignore permission errors before first capture
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
    const handler = () => {
      void refreshDevices();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', handler);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', handler);
      engineRef.current?.stop();
    };
  }, [refreshDevices]);

  const stopListening = useCallback(() => {
    engineRef.current?.stop();
    setIsListening(false);
    setLivePitch(null);
    setInputLevel(0);
    setLatencyMs(null);
  }, []);

  const startListening = useCallback(
    async (overrideDeviceId?: string) => {
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('目前瀏覽器不支援音訊輸入 API，請改用 Chrome / Edge / Safari。');
        return;
      }

      if (!engineRef.current) {
        engineRef.current = new GuitarPitchEngine((pitch, rms) => {
          const normalized = Math.min(100, Math.round(rms * 420));
          setInputLevel(normalized);
          setLivePitch(pitch);
          if (pitch) {
            setLastPitch(pitch);
          }
        });
      }

      const targetDevice = overrideDeviceId ?? configRef.current.deviceId;
      configRef.current.deviceId = targetDevice;

      try {
        await engineRef.current.start({
          deviceId: targetDevice,
          outputDeviceId: configRef.current.outputDeviceId,
          channel: configRef.current.channel,
          noiseGate: configRef.current.noiseGate,
          pedalboard: configRef.current.pedalboard,
        });
        setIsListening(true);
        setLatencyMs(engineRef.current.getLatencyMs());
        // Refresh latency again after 500ms when outputLatency settles
        window.setTimeout(() => {
          setLatencyMs(engineRef.current?.getLatencyMs() ?? null);
        }, 500);
        await refreshDevices();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(
          msg.includes('NotAllowed') || msg.includes('Permission')
            ? '請允許瀏覽器存取麥克風／錄音介面權限。'
            : `無法開啟音訊輸入：${msg}`
        );
        setIsListening(false);
      }
    },
    [refreshDevices]
  );

  const setSelectedDeviceId = useCallback(
    (id: string) => {
      setSelectedDeviceIdState(id);
      configRef.current.deviceId = id;
      if (isListening) {
        void startListening(id);
      }
    },
    [isListening, startListening]
  );

  const setSelectedOutputId = useCallback((id: string) => {
    setSelectedOutputIdState(id);
    configRef.current.outputDeviceId = id;
    void engineRef.current?.setOutputDevice(id).then(() => {
      window.setTimeout(() => {
        setLatencyMs(engineRef.current?.getLatencyMs() ?? null);
      }, 300);
    });
  }, []);

  const setChannel = useCallback((ch: AudioInputChannel) => {
    setChannelState(ch);
    configRef.current.channel = ch;
    engineRef.current?.applyLiveConfig({ channel: ch });
  }, []);

  const setNoiseGate = useCallback((gate: number) => {
    setNoiseGateState(gate);
    configRef.current.noiseGate = gate;
    engineRef.current?.applyLiveConfig({ noiseGate: gate });
  }, []);

  const setMonitorEnabled = useCallback(
    (enabled: boolean) => {
      setPedalboard((prev) => ({ ...prev, monitorEnabled: enabled }));
    },
    [setPedalboard]
  );

  const setMasterVolume = useCallback(
    (vol: number) => {
      setPedalboard((prev) => ({ ...prev, masterVolume: vol }));
    },
    [setPedalboard]
  );

  const setCabSim = useCallback(
    (cab: CabSimMode) => {
      setPedalboard((prev) => ({ ...prev, cabSim: cab }));
    },
    [setPedalboard]
  );

  const togglePedal = useCallback(
    (id: PedalType) => {
      setPedalboard((prev) => ({
        ...prev,
        chain: prev.chain.map((p) =>
          p.id === id ? { ...p, enabled: !p.enabled } : p
        ),
      }));
    },
    [setPedalboard]
  );

  const updatePedalParam = useCallback(
    (id: PedalType, key: string, value: number) => {
      setPedalboard((prev) => ({
        ...prev,
        chain: prev.chain.map((p) =>
          p.id === id ? { ...p, params: { ...p.params, [key]: value } } : p
        ),
      }));
    },
    [setPedalboard]
  );

  const movePedal = useCallback(
    (index: number, direction: -1 | 1) => {
      setPedalboard((prev) => {
        const target = index + direction;
        if (target < 0 || target >= prev.chain.length) return prev;
        const nextChain = [...prev.chain];
        const [item] = nextChain.splice(index, 1);
        nextChain.splice(target, 0, item);
        return { ...prev, chain: nextChain };
      });
    },
    [setPedalboard]
  );

  const reorderPedal = useCallback(
    (fromIndex: number, toIndex: number) => {
      setPedalboard((prev) => {
        if (
          fromIndex === toIndex ||
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.chain.length ||
          toIndex >= prev.chain.length
        ) {
          return prev;
        }
        const nextChain = [...prev.chain];
        const [item] = nextChain.splice(fromIndex, 1);
        nextChain.splice(toIndex, 0, item);
        return { ...prev, chain: nextChain };
      });
    },
    [setPedalboard]
  );

  const applyPreset = useCallback(
    (preset: PedalboardPreset) => {
      setPedalboard((prev) => ({
        ...prev,
        monitorEnabled: true,
        cabSim: preset.cabSim,
        chain: preset.chain.map((p) => ({
          ...p,
          params: { ...p.params },
        })),
      }));
    },
    [setPedalboard]
  );

  return {
    isListening,
    error,
    devices,
    outputDevices,
    supportsOutputSelection,
    selectedDeviceId,
    selectedOutputId,
    latencyMs,
    channel,
    noiseGate,
    pedalboard,
    livePitch,
    lastPitch,
    inputLevel,
    startListening,
    stopListening,
    refreshDevices,
    setSelectedDeviceId,
    setSelectedOutputId,
    setChannel,
    setNoiseGate,
    setMonitorEnabled,
    setMasterVolume,
    setCabSim,
    togglePedal,
    updatePedalParam,
    movePedal,
    reorderPedal,
    applyPreset,
  };
}
