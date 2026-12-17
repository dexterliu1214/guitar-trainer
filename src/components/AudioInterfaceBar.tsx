import { Mic, MicOff, RefreshCw, Volume2, SlidersHorizontal, Cable } from 'lucide-react';
import type { GuitarAudioInputState } from '../hooks/useGuitarAudioInput';
import type { AmpMonitorMode, AudioInputChannel } from '../audio/pitchDetector';

interface AudioInterfaceBarProps {
  audio: GuitarAudioInputState;
}

const CHANNEL_OPTIONS: Array<{ id: AudioInputChannel; label: string; hint: string }> = [
  { id: 'mix', label: '混合', hint: 'Ch1+2' },
  { id: 'ch1', label: 'Ch 1', hint: '左/Input 1' },
  { id: 'ch2', label: 'Ch 2', hint: '右/Hi-Z' },
];

const MONITOR_OPTIONS: Array<{ id: AmpMonitorMode; label: string }> = [
  { id: 'off', label: '不監聽' },
  { id: 'clean', label: 'Clean 清音' },
  { id: 'crunch', label: 'Crunch 破音' },
];

export function AudioInterfaceBar({ audio }: AudioInterfaceBarProps) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 shadow-lg">
      <div className="flex flex-wrap items-center gap-3">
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
        <div className="flex items-center gap-1.5 min-w-[200px] flex-1 max-w-xs">
          <select
            value={audio.selectedDeviceId}
            onChange={(e) => audio.setSelectedDeviceId(e.target.value)}
            aria-label="選擇音訊輸入裝置"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
          >
            <option value="default">系統預設輸入（連線後顯示完整介面清單）</option>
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

        {/* Channel selector (crucial for 2-in guitar audio interfaces!) */}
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

        {/* Optional Browser Amp Monitor */}
        <div
          className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
          title="若錄音介面已開啟硬體 Direct Monitor 或 DAW，請保持「不監聽」避免雙重回音"
        >
          <Volume2 className="ml-1.5 h-3.5 w-3.5 text-zinc-500" />
          {MONITOR_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => audio.setMonitorMode(opt.id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                audio.monitorMode === opt.id
                  ? opt.id === 'crunch'
                    ? 'bg-orange-500/25 text-orange-300'
                    : opt.id === 'clean'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'bg-zinc-800 text-zinc-200'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Input Level Meter + Gate */}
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
            title="調整雜訊門檻（Noise Gate），若空弦底噪誤觸請往右拉高"
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>門檻</span>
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
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs text-rose-300">
          <MicOff className="h-3.5 w-3.5 shrink-0" />
          <span>{audio.error}</span>
        </div>
      )}

      {!audio.isListening && !audio.error && (
        <p className="mt-2 text-[11px] text-zinc-400">
          支援 USB 錄音介面（Focusrite / Audient / Steinberg 等）：接好後點「連接錄音介面」，若插在 Input 2 (Hi-Z) 請切換到 <span className="text-amber-300 font-medium">Ch 2</span>；瀏覽器會自動關閉降噪與自動增益以保留完整吉他延音。
        </p>
      )}
    </div>
  );
}
