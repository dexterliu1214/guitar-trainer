import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  GripVertical,
  Power,
  Speaker,
  Sparkles,
  Volume2,
  Clock,
  Headphones,
  Zap,
} from 'lucide-react';
import type { GuitarAudioInputState } from '../hooks/useGuitarAudioInput';
import {
  PEDALBOARD_PRESETS,
  PEDAL_META,
  type CabSimMode,
} from '../types/pedalboard';

interface PedalboardPanelProps {
  audio: GuitarAudioInputState;
  songBpm: number;
}

const CAB_OPTIONS: Array<{ id: CabSimMode; label: string }> = [
  { id: 'modern', label: 'Modern 4×12' },
  { id: 'vintage', label: 'Vintage 暖箱' },
  { id: 'off', label: '關閉箱體' },
];

export function PedalboardPanel({ audio, songBpm }: PedalboardPanelProps) {
  const { pedalboard } = audio;
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragArmedIndex, setDragArmedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const handleSyncDelayToBpm = (multiplier: 1 | 0.75) => {
    const sec = Math.max(0.08, Math.min(0.75, (60 / songBpm) * multiplier));
    audio.updatePedalParam('delay', 'time', Math.round(sec * 100) / 100);
  };

  return (
    <div className="rounded-xl border border-zinc-800 bg-gradient-to-b from-zinc-900/95 to-zinc-950 p-4 shadow-xl space-y-4">
      {/* Top Toolbar: Monitor Master, Presets, Cab Sim */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Master Pedalboard Output Switch */}
          <button
            type="button"
            onClick={() => audio.setMonitorEnabled(!pedalboard.monitorEnabled)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              pedalboard.monitorEnabled
                ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            <span>
              {pedalboard.monitorEnabled ? '效果器輸出：開啟' : '效果器輸出：靜音'}
            </span>
          </button>

          {/* Master Volume */}
          <label className="flex items-center gap-1.5 text-xs text-zinc-300">
            <Volume2 className="h-3.5 w-3.5 text-zinc-400" />
            <span>總音量</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={pedalboard.masterVolume}
              onChange={(e) => audio.setMasterVolume(parseFloat(e.target.value))}
              className="studio-slider w-20"
            />
            <span className="font-mono text-[11px] text-zinc-400 w-8">
              {Math.round(pedalboard.masterVolume * 100)}%
            </span>
          </label>

          {/* Cab Sim Selector */}
          <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
            <Speaker className="ml-1.5 h-3.5 w-3.5 text-zinc-500" />
            {CAB_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => audio.setCabSim(c.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  pedalboard.cabSim === c.id
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {/* Output Sink Selector (route straight back to USB Audio Interface headphones for lowest latency!) */}
          {audio.supportsOutputSelection && audio.outputDevices.length > 0 && (
            <div
              className="flex items-center gap-1.5"
              title="強烈建議將監聽輸出設為「錄音介面耳機輸出」或有線耳機，避免藍牙耳機造成延遲"
            >
              <Headphones className="h-3.5 w-3.5 text-zinc-400" />
              <select
                value={audio.selectedOutputId}
                onChange={(e) => audio.setSelectedOutputId(e.target.value)}
                className="max-w-[180px] rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="default">系統預設輸出</option>
                {audio.outputDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Live Web Audio Latency Badge */}
          {audio.isListening && audio.latencyMs !== null && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                audio.latencyMs <= 16
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : audio.latencyMs <= 35
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
              }`}
              title="瀏覽器回報的 Web Audio 緩衝延遲（不含藍牙無線傳輸延遲）"
            >
              <Zap className="h-3 w-3" />
              緩衝 ~{audio.latencyMs}ms
            </span>
          )}
        </div>

        {/* One-Click Tone Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1 text-[11px] text-zinc-400 mr-0.5">
            <Sparkles className="h-3 w-3 text-amber-400" />
            音色預設：
          </span>
          {PEDALBOARD_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => audio.applyPreset(preset)}
              title={preset.desc}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-amber-500/60 hover:text-amber-300 transition cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      {/* Signal Flow Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-zinc-200">
            🎸 錄音介面輸入
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-zinc-600" />
          {pedalboard.chain.map((p, idx) => (
            <span key={p.id} className="inline-flex items-center gap-1">
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                  p.enabled
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold'
                    : 'bg-zinc-900 text-zinc-600 line-through'
                }`}
              >
                {PEDAL_META[p.id].name}
              </span>
              {idx < pedalboard.chain.length - 1 && (
                <ChevronRight className="h-3 w-3 text-zinc-700" />
              )}
            </span>
          ))}
          <ChevronRight className="h-3.5 w-3.5 text-zinc-600" />
          <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-zinc-200">
            🔊 {CAB_OPTIONS.find((c) => c.id === pedalboard.cabSim)?.label}
          </span>
        </div>
        <span className="text-[10px] text-zinc-500">
          拖曳單顆或點 ← → 即時改變串接順序（音高辨識吃破音前乾聲，不受影響）
        </span>
      </div>

      {/* STOMPBOX CHAIN RACK */}
      <div className="overflow-x-auto pb-1">
        <div className="flex items-stretch gap-2.5 min-w-[1060px]">
          {pedalboard.chain.map((pedal, index) => {
            const meta = PEDAL_META[pedal.id];
            const isDragging = dragIndex === index;
            const isDragOver = dragOverIndex === index && dragIndex !== index;

            return (
              <div key={pedal.id} className="flex items-center gap-2 flex-1 min-w-[144px]">
                <div
                  draggable={dragArmedIndex === index}
                  onDragStart={(e) => {
                    if (dragArmedIndex !== index) {
                      e.preventDefault();
                      return;
                    }
                    setDragIndex(index);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIndex(index);
                  }}
                  onDragLeave={() => setDragOverIndex(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIndex !== null && dragIndex !== index) {
                      audio.reorderPedal(dragIndex, index);
                    }
                    setDragIndex(null);
                    setDragArmedIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragArmedIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`flex flex-col justify-between w-full h-full rounded-xl border-2 bg-gradient-to-b p-2.5 transition-all ${
                    meta.accentClass
                  } ${
                    pedal.enabled
                      ? `${meta.borderClass} shadow-lg`
                      : 'border-zinc-800/80 opacity-65'
                  } ${isDragging ? 'opacity-40 scale-95' : ''} ${
                    isDragOver ? 'ring-2 ring-amber-400 scale-[1.02]' : ''
                  }`}
                >
                  {/* Pedal Header: Reorder + LED */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <div
                        onPointerDown={() => setDragArmedIndex(index)}
                        onPointerUp={() => setDragArmedIndex(null)}
                        onMouseLeave={() => {
                          if (dragIndex === null) setDragArmedIndex(null);
                        }}
                        title="按住這裡拖曳調整單顆串接順序"
                        className="flex items-center gap-1 rounded px-1 py-0.5 text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-200 cursor-grab active:cursor-grabbing select-none"
                      >
                        <GripVertical className="h-3.5 w-3.5" />
                        <span className="font-mono text-[10px]">
                          #{index + 1}
                        </span>
                      </div>

                      {/* Stompbox Status LED */}
                      <span
                        className={`h-2.5 w-2.5 rounded-full transition-all ${
                          pedal.enabled
                            ? meta.ledColor
                            : 'bg-zinc-800 border border-zinc-700'
                        }`}
                      />

                      {/* Left / Right reorder buttons (touch-friendly) */}
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => audio.movePedal(index, -1)}
                          className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                          title="往前移一格"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={index === pedalboard.chain.length - 1}
                          onClick={() => audio.movePedal(index, 1)}
                          className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                          title="往後移一格"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="text-center border-b border-white/10 pb-1.5">
                      <div className="text-xs font-bold tracking-wide text-zinc-100">
                        {meta.name}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        {meta.zhName}
                      </div>
                    </div>
                  </div>

                  {/* Knobs / Sliders */}
                  <div className="my-2.5 space-y-2 flex-1">
                    {meta.params.map((spec) => {
                      const val = pedal.params[spec.key] ?? spec.min;
                      return (
                        <div key={spec.key} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-zinc-300 font-medium">
                              {spec.label}
                            </span>
                            <span className="font-mono text-amber-300/90">
                              {spec.format ? spec.format(val) : val}
                            </span>
                          </div>
                          <input
                            type="range"
                            draggable={false}
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onDragStart={(e) => e.preventDefault()}
                            min={spec.min}
                            max={spec.max}
                            step={spec.step}
                            value={val}
                            onChange={(e) =>
                              audio.updatePedalParam(
                                pedal.id,
                                spec.key,
                                parseFloat(e.target.value)
                              )
                            }
                            className="studio-slider w-full"
                          />
                        </div>
                      );
                    })}

                    {/* Bonus BPM Sync Shortcut on Delay Pedal */}
                    {pedal.id === 'delay' && (
                      <div className="flex items-center gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleSyncDelayToBpm(1)}
                          className="flex-1 flex items-center justify-center gap-0.5 rounded bg-zinc-900/90 border border-zinc-700 py-0.5 text-[9px] text-blue-300 hover:border-blue-400 cursor-pointer"
                          title={`同步目前歌曲 ${songBpm} BPM 四分音符延遲`}
                        >
                          <Clock className="h-2.5 w-2.5" /> 1/4拍
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSyncDelayToBpm(0.75)}
                          className="flex-1 rounded bg-zinc-900/90 border border-zinc-700 py-0.5 text-[9px] text-blue-300 hover:border-blue-400 cursor-pointer"
                          title={`同步目前歌曲 ${songBpm} BPM 附點八分音符（搖滾/流行經典）`}
                        >
                          附點1/8
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Footswitch Bypass Button */}
                  <button
                    type="button"
                    onClick={() => {
                      audio.togglePedal(pedal.id);
                      if (!pedal.enabled && !pedalboard.monitorEnabled) {
                        audio.setMonitorEnabled(true);
                      }
                    }}
                    className={`w-full rounded-lg border py-1.5 font-mono text-[11px] font-bold tracking-wider transition cursor-pointer ${
                      pedal.enabled
                        ? 'border-zinc-500 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 shadow-inner'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {pedal.enabled ? 'ON' : 'BYPASS'}
                  </button>
                </div>

                {/* Patch Cable Connector Arrow between pedals */}
                {index < pedalboard.chain.length - 1 && (
                  <ChevronRight className="h-4 w-4 text-zinc-600 shrink-0 -mx-1" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {audio.isListening && audio.pedalboard.monitorEnabled && (
        <p className="text-[11px] text-zinc-400">
          ⚡ <strong className="text-zinc-300">低延遲小提醒：</strong>
          若仍感覺延遲，請確認耳機是<span className="text-amber-300">直接插在錄音介面或電腦的有線耳機</span>（AirPods／藍牙耳機光無線傳輸就會多 80–200ms 延遲）；並於上方「輸出裝置」直接選錄音介面。另外，開啟 <span className="text-zinc-200">Compressor</span> 單顆會額外增加瀏覽器內建 6ms 緩衝。
        </p>
      )}

      {!audio.isListening && (
        <p className="text-[11px] text-amber-300/90">
          💡 先點上方的「連接錄音介面 / 麥克風」並開啟「效果器輸出」，就能即時聽到這組單顆串接音色（若錄音介面有硬體 Direct Monitor 請先關閉）。
        </p>
      )}
    </div>
  );
}
