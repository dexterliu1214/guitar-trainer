import { VolumeX, Volume2 } from 'lucide-react';
import {
  STEM_LABELS,
  STEM_ORDER,
  type UseStemPlayerReturn,
} from '../hooks/useStemPlayer';

interface StemMixerControlsProps {
  stem: UseStemPlayerReturn;
  isLive?: boolean;
}

/**
 * Reusable 4-track AI Stem Mixer controls (Guitar/Other, Vocals, Drums, Bass)
 * shared between Tab 2 (Live Buffered Streaming) and Tab 3 (Local MP3/WAV Stems).
 */
export function StemMixerControls({
  stem,
  isLive = false,
}: StemMixerControlsProps) {
  const guitarState = stem.mixer.other;
  const guitarQuickState = guitarState.muted
    ? 'mute'
    : guitarState.volume <= 0.4
      ? 'quiet'
      : 'full';

  return (
    <div className="space-y-2.5">
      {/* Quick Guitar Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
          {guitarState.muted ? (
            <VolumeX className="h-4 w-4 text-rose-400" />
          ) : (
            <Volume2 className="h-4 w-4 text-amber-300" />
          )}
          <span>
            {isLive ? '即時吉他過濾（立即生效）：' : '吉他 / 和聲過濾切換：'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'mute', label: '🔇 過濾吉他 (0%)' },
              { id: 'quiet', label: '🔉 小聲參考 (30%)' },
              { id: 'full', label: '🔊 完整原聲 (100%)' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => stem.setGuitarQuickLevel(opt.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                guitarQuickState === opt.id
                  ? opt.id === 'mute'
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'bg-amber-500 text-zinc-950'
                  : 'bg-zinc-950/80 text-zinc-300 border border-zinc-800 hover:border-amber-500/50'
              }`}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={stem.toggleMuteAll}
            className="rounded-md bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer"
            title="一鍵全部靜音／恢復，用來快速確認輸出完全由混音台控制"
          >
            {STEM_ORDER.every((s) => stem.mixer[s].muted)
              ? '🔊 恢復全部'
              : '🔇 全軌靜音'}
          </button>
        </div>
      </div>

      {/* 4 Independent Track Faders */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {STEM_ORDER.map((name) => {
          const meta = STEM_LABELS[name];
          const ch = stem.mixer[name];
          const isGuitar = name === 'other';
          return (
            <div
              key={name}
              className={`rounded-lg border p-2.5 space-y-1.5 ${
                isGuitar
                  ? 'border-amber-500/40 bg-amber-950/20'
                  : 'border-zinc-800 bg-zinc-900/80'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className={`font-semibold ${meta.accent}`}>
                  {meta.emoji} {meta.zh}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  {ch.muted ? '0%' : `${Math.round(ch.volume * 100)}%`}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={ch.muted ? 0 : ch.volume}
                onChange={(e) =>
                  stem.setStemVolume(name, parseFloat(e.target.value))
                }
                className="studio-slider w-full"
              />

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => stem.toggleStemMute(name)}
                  className={`rounded py-0.5 font-mono text-[10px] font-bold cursor-pointer ${
                    ch.muted
                      ? 'bg-rose-500 text-white'
                      : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  M 靜音
                </button>
                <button
                  type="button"
                  onClick={() => stem.toggleStemSolo(name)}
                  className={`rounded py-0.5 font-mono text-[10px] font-bold cursor-pointer ${
                    ch.solo
                      ? 'bg-amber-400 text-zinc-950'
                      : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  S 獨奏
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
