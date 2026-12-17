import {
  Mic,
  MicOff,
  RefreshCw,
  Volume2,
  VolumeX,
  SlidersHorizontal,
  Cable,
  Sliders,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { GuitarAudioInputState } from '../hooks/useGuitarAudioInput';
import type { AudioInputChannel } from '../audio/pitchDetector';
import { PEDAL_META } from '../types/pedalboard';

interface AudioInterfaceBarProps {
  audio: GuitarAudioInputState;
  pedalboardOpen: boolean;
  onTogglePedalboard: () => void;
}

const CHANNEL_OPTIONS: Array<{ id: AudioInputChannel; label: string }> = [
  { id: 'mix', label: '混合' },
  { id: 'ch1', label: 'Ch 1' },
  { id: 'ch2', label: 'Ch 2' },
];

export function AudioInterfaceBar({
  audio,
  pedalboardOpen,
  onTogglePedalboard,
}: AudioInterfaceBarProps) {
  const activePedals = audio.pedalboard.chain.filter((p) => p.enabled);

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 shadow-lg space-y-2">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Main Connect / Stop button */}
        <button
          type="button"
          onClick={() =>
            audio.isListening ? audio.stopListening() : void audio.startListening()
          }
          className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition cursor-pointer ${
            audio.isListening
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 hover:bg-emerald-500/30'
              : 'bg-amber-500 text-zinc-950 hover:bg-amber-400 shadow-md shadow-amber-500/20'
          }`}
        >
          {audio.isListening ? (
            <>
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
              </span>
              <Mic className="h-4 w-4" />
              <span>錄音介面偵測中</span>
            </>
          ) : (
            <>
              <Cable className="h-4 w-4" />
              <span>連接錄音介面 / 麥克風</span>
            </>
          )}
        </button>

        {/* Device selector */}
        <div className="flex items-center gap-1.5 min-w-[180px] flex-1 max-w-xs">
          <select
            value={audio.selectedDeviceId}
            onChange={(e) => audio.setSelectedDeviceId(e.target.value)}
            aria-label="選擇音訊輸入裝置"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
          >
            <option value="default">系統預設輸入（連線後顯示介面清單）</option>
            {audio.devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void audio.refreshDevices()}
            title="重新掃描錄音介面"
            className="rounded-lg border border-zinc-700 bg-zinc-950 p-1.5 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Channel selector */}
        <div
          className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
          title="雙軌錄音介面（如 Scarlett 2i2 / Audient）請依吉他插孔切換 Ch 1 或 Ch 2"
        >
          {CHANNEL_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => audio.setChannel(opt.id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                audio.channel === opt.id
                  ? 'bg-zinc-800 text-amber-300 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Quick Monitor Toggle + Modular Pedalboard Expander */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              audio.setMonitorEnabled(!audio.pedalboard.monitorEnabled)
            }
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              audio.pedalboard.monitorEnabled
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
            }`}
            title="快速開關效果器監聽輸出"
          >
            {audio.pedalboard.monitorEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span>{audio.pedalboard.monitorEnabled ? '監聽開' : '監聽關'}</span>
          </button>

          <button
            type="button"
            onClick={onTogglePedalboard}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              pedalboardOpen
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-amber-500/60 hover:text-amber-300'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>效果器盤</span>
            {activePedals.length > 0 && (
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                {activePedals
                  .slice(0, 3)
                  .map((p) => PEDAL_META[p.id].name.slice(0, 4).toUpperCase())
                  .join('·')}
                {activePedals.length > 3 ? `+${activePedals.length - 3}` : ''}
              </span>
            )}
            {pedalboardOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Input Level Meter + Pitch Gate */}
        <div className="flex items-center gap-2 ml-auto">
          <div className="flex flex-col gap-0.5 w-24">
            <div className="flex justify-between text-[10px] text-zinc-400">
              <span>訊號電平</span>
              <span className="font-mono">
                {audio.isListening ? `${audio.inputLevel}%` : '--'}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-950 border border-zinc-800">
              <div
                className={`h-full transition-all duration-75 ${
                  audio.inputLevel > 82
                    ? 'bg-rose-500'
                    : audio.inputLevel > 18
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                }`}
                style={{ width: `${audio.inputLevel}%` }}
              />
            </div>
          </div>

          <label
            className="hidden xl:flex items-center gap-1.5 text-[11px] text-zinc-400"
            title="調整音高偵測靈敏度門檻（若空弦底噪誤觸請往右拉高）"
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>辨識門檻</span>
            <input
              type="range"
              min={0.004}
              max={0.045}
              step={0.002}
              value={audio.noiseGate}
              onChange={(e) => audio.setNoiseGate(parseFloat(e.target.value))}
              className="studio-slider w-16"
            />
          </label>
        </div>
      </div>

      {audio.error && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs text-rose-300">
          <MicOff className="h-3.5 w-3.5 shrink-0" />
          <span>{audio.error}</span>
        </div>
      )}

      {!audio.isListening && !audio.error && (
        <p className="text-[11px] text-zinc-400">
          支援 USB 錄音介面：點「連接錄音介面」，若插在 Input 2 (Hi-Z) 請切到 <span className="text-amber-300 font-medium">Ch 2</span>；點「效果器盤」可自由串接 7 顆單顆效果器與 4×12 箱體模擬。
        </p>
      )}
    </div>
  );
}
