import { useCallback, useEffect, useRef, useState } from 'react';
import type { DetectedPitch } from '../types/guitar';
import {
  GuitarPitchEngine,
  listAudioInputDevices,
  type AmpMonitorMode,
  type AudioInputChannel,
  type AudioInputDevice,
} from '../audio/pitchDetector';

export interface GuitarAudioInputState {
  isListening: boolean;
  error: string | null;
  devices: AudioInputDevice[];
  selectedDeviceId: string;
  channel: AudioInputChannel;
  noiseGate: number;
  monitorMode: AmpMonitorMode;
  monitorVolume: number;
  drive: number;
  tone: number;
  ampGateEnabled: boolean;
  livePitch: DetectedPitch | null;
  lastPitch: DetectedPitch | null;
  inputLevel: number; // 0..100
  startListening: (overrideDeviceId?: string) => Promise<void>;
  stopListening: () => void;
  refreshDevices: () => Promise<void>;
  setSelectedDeviceId: (id: string) => void;
  setChannel: (ch: AudioInputChannel) => void;
  setNoiseGate: (gate: number) => void;
  setMonitorMode: (mode: AmpMonitorMode) => void;
  setMonitorVolume: (vol: number) => void;
  setDrive: (drive: number) => void;
  setTone: (tone: number) => void;
  setAmpGateEnabled: (enabled: boolean) => void;
}

export function useGuitarAudioInput(): GuitarAudioInputState {
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<AudioInputDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceIdState] = useState('default');
  const [channel, setChannelState] = useState<AudioInputChannel>('mix');
  const [noiseGate, setNoiseGateState] = useState(0.01);
  const [monitorMode, setMonitorModeState] = useState<AmpMonitorMode>('off');
  const [monitorVolume, setMonitorVolumeState] = useState(0.55);
  const [drive, setDriveState] = useState(0.68);
  const [tone, setToneState] = useState(0.55);
  const [ampGateEnabled, setAmpGateEnabledState] = useState(true);
  const [livePitch, setLivePitch] = useState<DetectedPitch | null>(null);
  const [lastPitch, setLastPitch] = useState<DetectedPitch | null>(null);
  const [inputLevel, setInputLevel] = useState(0);

  const engineRef = useRef<GuitarPitchEngine | null>(null);
  const configRef = useRef({
    deviceId: 'default',
    channel: 'mix' as AudioInputChannel,
    noiseGate: 0.01,
    monitorMode: 'off' as AmpMonitorMode,
    monitorVolume: 0.55,
    drive: 0.68,
    tone: 0.55,
    ampGateEnabled: true,
  });

  const refreshDevices = useCallback(async () => {
    try {
      const list = await listAudioInputDevices();
      setDevices(list);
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
          channel: configRef.current.channel,
          noiseGate: configRef.current.noiseGate,
          monitorMode: configRef.current.monitorMode,
          monitorVolume: configRef.current.monitorVolume,
          drive: configRef.current.drive,
          tone: configRef.current.tone,
          ampGateEnabled: configRef.current.ampGateEnabled,
        });
        setIsListening(true);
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

  const setMonitorMode = useCallback((mode: AmpMonitorMode) => {
    setMonitorModeState(mode);
    configRef.current.monitorMode = mode;
    engineRef.current?.applyLiveConfig({ monitorMode: mode });
  }, []);

  const setMonitorVolume = useCallback((vol: number) => {
    setMonitorVolumeState(vol);
    configRef.current.monitorVolume = vol;
    engineRef.current?.applyLiveConfig({ monitorVolume: vol });
  }, []);

  const setDrive = useCallback((val: number) => {
    setDriveState(val);
    configRef.current.drive = val;
    engineRef.current?.applyLiveConfig({ drive: val });
  }, []);

  const setTone = useCallback((val: number) => {
    setToneState(val);
    configRef.current.tone = val;
    engineRef.current?.applyLiveConfig({ tone: val });
  }, []);

  const setAmpGateEnabled = useCallback((enabled: boolean) => {
    setAmpGateEnabledState(enabled);
    configRef.current.ampGateEnabled = enabled;
    engineRef.current?.applyLiveConfig({ ampGateEnabled: enabled });
  }, []);

  return {
    isListening,
    error,
    devices,
    selectedDeviceId,
    channel,
    noiseGate,
    monitorMode,
    monitorVolume,
    drive,
    tone,
    ampGateEnabled,
    livePitch,
    lastPitch,
    inputLevel,
    startListening,
    stopListening,
    refreshDevices,
    setSelectedDeviceId,
    setChannel,
    setNoiseGate,
    setMonitorMode,
    setMonitorVolume,
    setDrive,
    setTone,
    setAmpGateEnabled,
  };
}
