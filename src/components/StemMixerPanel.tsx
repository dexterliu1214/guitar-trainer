import { useState } from 'react';
import {
  Sparkles,
  Loader2,
  RefreshCw,
  Terminal,
  VolumeX,
  Volume2,
  AlertCircle,
  Layers,
  Check,
  Copy,
} from 'lucide-react';
import {
  STEM_LABELS,
  STEM_ORDER,
  type UseStemPlayerReturn,
} from '../hooks/useStemPlayer';

interface StemMixerPanelProps {
  videoId: string;
  videoTitle: string;
  stem: UseStemPlayerReturn;
}

export function StemMixerPanel({
  videoId,
  videoTitle,
  stem,
}: StemMixerPanelProps) {
  const [showSetupHelp, setShowSetupHelp] = useState(false);
  const [copied, setCopied] = useState(false);

  const isWorking =
    stem.jobStatus === 'downloading' || stem.jobStatus === 'separating';
  const hasStems = stem.availableStems.length > 0;

  const guitarState = stem.mixer.guitar;
  const guitarQuickState = guitarState.muted
    ? 'mute'
    : guitarState.volume <= 0.4
      ? 'quiet'
      : 'full';

  const handleCopyCmd = () => {
    void navigator.clipboard?.writeText('./server/start.sh');
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="border-t border-zinc-800 bg-zinc-950/75 p-3 space-y-2.5">
      {/* Header Row: AI Stem Status + Trigger / Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            <span>AI 6 軌混音台（過濾原曲吉他）</span>
          </div>

          {stem.serverHealth.online ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              本機 Demucs 已連線 ({(stem.serverHealth.device || 'cpu').toUpperCase()})
            </span>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowSetupHelp((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400 hover:border-amber-500/50 hover:text-amber-300 cursor-pointer"
              >
                <Terminal className="h-3 w-3" />
                未偵測到本機 AI 服務（點看啟動方式）
              </button>
              <button
                type="button"
                onClick={() => void stem.checkServerHealth()}
                className="rounded-md border border-zinc-800 bg-zinc-900 p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                title="重新偵測本機 AI 分軌服務"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {/* Action Button or Mode Switch */}
        <div className="flex items-center gap-1.5">
          {!hasStems && (
            <button
              type="button"
              disabled={!stem.serverHealth.online || isWorking}
              onClick={() => void stem.startSeparation(videoId, videoTitle)}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-1.5 text-xs font-bold text-zinc-950 shadow-sm hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {isWorking ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>AI 分軌處理中…</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>AI 拆軌並過濾吉他</span>
                </>
              )}
            </button>
          )}

          {hasStems && (
            <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => stem.setStemModeActive(true)}
                className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                  stem.stemModeActive
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                🎛️ AI 6 軌混音（可消吉他）
              </button>
              <button
                type="button"
                onClick={() => stem.setStemModeActive(false)}
                className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                  !stem.stemModeActive
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                📺 原始 YouTube 音訊
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Local Server Setup Helper */}
      {showSetupHelp && !stem.serverHealth.online && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 p-3 text-xs space-y-2">
          <p className="text-zinc-300">
            在專案資料夾終端機啟動免費本機 AI 分軌服務（Mac Apple Silicon GPU 加速，拆一首歌約 20 秒且會永久快取）：
          </p>
          <div className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[11px] text-amber-300">
            <span>./server/start.sh</span>
            <button
              type="button"
              onClick={handleCopyCmd}
              className="flex items-center gap-1 rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" /> 已複製
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" /> 複製
                </>
              )}
            </button>
          </div>
          <p className="text-[11px] text-zinc-400">
            若已在終端機啟動但線上 HTTPS 網頁仍被瀏覽器擋住（例如 Safari 阻擋混合內容），請直接改開本機同源網址（功能 100% 相同、免跨網域設定）：
            <a
              href="http://localhost:8765/"
              className="ml-1.5 font-mono font-semibold text-emerald-400 underline hover:text-emerald-300"
            >
              http://localhost:8765/
            </a>
          </p>
        </div>
      )}

      {/* Progress / Error Banner */}
      {isWorking && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <Loader2 className="h-4 w-4 animate-spin shrink-0 text-amber-400" />
          <span>{stem.progressText}</span>
        </div>
      )}

      {stem.jobError && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{stem.jobError}</span>
        </div>
      )}

      {/* 6-Channel Stem Mixer UI (when stems are ready & active) */}
      {hasStems && stem.stemModeActive && (
        <div className="space-y-2.5 pt-1">
          {/* One-Click Guitar Removal Hero Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              {guitarState.muted ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-amber-300" />
              )}
              <span>原曲吉他過濾快速切換：</span>
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'mute', label: '🔇 完全過濾吉他 (0%)' },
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
            </div>
          </div>

          {/* 6 Independent Track Faders */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {STEM_ORDER.filter((name) => stem.availableStems.includes(name)).map(
              (name) => {
                const meta = STEM_LABELS[name];
                const ch = stem.mixer[name];
                const isGuitar = name === 'guitar';
                return (
                  <div
                    key={name}
                    className={`rounded-lg border p-2 space-y-1.5 ${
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
              }
            )}
          </div>
        </div>
      )}
    </div>
  );
}
