import { useRef, useState } from 'react';
import {
  Loader2,
  Upload,
  Download,
  VolumeX,
  Volume2,
  AlertCircle,
  Layers,
  ExternalLink,
  Cpu,
  Trash2,
  Search,
  Radio,
  Square,
  X,
} from 'lucide-react';
import {
  STEM_LABELS,
  STEM_ORDER,
  type UseStemPlayerReturn,
} from '../hooks/useStemPlayer';
import type { UseTabAudioCaptureReturn } from '../hooks/useTabAudioCapture';
import { formatTimeShort } from '../utils/youtube';

interface StemMixerPanelProps {
  videoId: string | null;
  videoTitle: string;
  hasLoopRange: boolean;
  loopStart: number | null;
  loopEnd: number | null;
  stem: UseStemPlayerReturn;
  tabCapture: UseTabAudioCaptureReturn;
  onStartTabCapture: () => void;
}

export function StemMixerPanel({
  videoId,
  videoTitle,
  hasLoopRange,
  loopStart,
  loopEnd,
  stem,
  tabCapture,
  onStartTabCapture,
}: StemMixerPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const isFileWorking =
    stem.jobStatus === 'loading-model' || stem.jobStatus === 'separating';
  const isCaptureActive = tabCapture.phase !== 'idle';
  const isBusy = isFileWorking || isCaptureActive;
  const hasStems = stem.availableStems.length > 0;

  const guitarState = stem.mixer.other;
  const guitarQuickState = guitarState.muted
    ? 'mute'
    : guitarState.volume <= 0.4
      ? 'quiet'
      : 'full';

  const guitarlessSearchUrl = videoTitle
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(`${videoTitle} guitar backing track no guitar`)}`
    : 'https://www.youtube.com/results?search_query=rock+guitar+backing+track+no+guitar';

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    void stem.separateLocalFile(file);
  };

  return (
    <div className="border-t border-zinc-800 bg-zinc-950/75 p-3 space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            <span>純瀏覽器 AI 拆軌混音台（免後端・免終端機）</span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            <Cpu className="h-3 w-3" />
            {stem.accelerator === 'webgpu' ? 'WebGPU GPU 加速' : 'WASM 運算'}
          </span>

          {stem.loadedFileName && (
            <span className="truncate max-w-[220px] rounded bg-zinc-900 border border-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
              {stem.loadedFileName}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {hasStems && videoId && (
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
                🎛️ AI 4 軌混音（可消吉他）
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
                📺 原始 YouTube
              </button>
            </div>
          )}

          {hasStems && (
            <>
              <button
                type="button"
                onClick={stem.exportBackingTrackWav}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:border-cyan-500/60 cursor-pointer"
                title="將目前混音（例如無吉他伴奏）存成 WAV 音檔，之後直接拖入秒播"
              >
                <Download className="h-3 w-3" />
                匯出伴奏 WAV
              </button>
              <button
                type="button"
                onClick={stem.clearStems}
                className="rounded-lg border border-zinc-800 bg-zinc-900 p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                title="清除已拆軌音檔"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* LIVE STREAMING CAPTURE BAR ("邊播邊拆" in action!) */}
      {tabCapture.phase === 'capturing' && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-950/35 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-rose-200">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
              </span>
              <span>邊播邊拆中：{formatTimeShort(tabCapture.elapsedSec)}</span>
              <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                背景已即時拆完 {tabCapture.segmentsDone} 段
                {tabCapture.separatedSec > 0
                  ? `（約 ${tabCapture.separatedSec}s）`
                  : '（累積前 8 秒中…）'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-300">
              {hasLoopRange && loopEnd !== null
                ? `播放到 B 點 (${formatTimeShort(loopEnd)}) 會自動停止並立即開練；或隨時按右側按鈕提前結束。`
                : '讓想練的副歌或 Solo 播完後按「停止並立即開練」，前面播過的段落都已在背景拆好！'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void tabCapture.stopAndFinalize()}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 shadow-md shadow-amber-500/20 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              停止並立即開練
            </button>
            <button
              type="button"
              onClick={tabCapture.cancelCapture}
              className="rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              title="取消錄製"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Model Loading / Finalizing / File Separation Progress Bar */}
      {(isFileWorking ||
        tabCapture.phase === 'loading-model' ||
        tabCapture.phase === 'finalizing') && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin shrink-0 text-amber-400" />
              <span>
                {isFileWorking ? stem.progressText : tabCapture.statusText}
              </span>
            </div>
            <span className="font-mono font-bold text-amber-300 shrink-0">
              {isFileWorking ? stem.progressPct : tabCapture.statusPct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-950 border border-amber-500/20">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-200"
              style={{
                width: `${Math.max(
                  3,
                  isFileWorking ? stem.progressPct : tabCapture.statusPct
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* IDLE ACTION CARDS: 1-Click Streaming Tab Capture + MP3 Dropzone */}
      {!hasStems && !isBusy && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
          {videoId && (
            <div className="md:col-span-7 rounded-lg border border-amber-500/30 bg-gradient-to-br from-amber-950/25 via-zinc-900/80 to-zinc-950 p-3 flex flex-col justify-between gap-2.5">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <Radio className="h-3.5 w-3.5" />
                  <span>直接邊播邊拆這支 YouTube（免下載・免終端機）</span>
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  瀏覽器數位內錄目前分頁音訊，每播 6 秒自動在背景用 {stem.accelerator.toUpperCase()} 預拆一段；停下後約 1–2 秒即可消吉他開練！
                  {hasLoopRange && loopStart !== null && loopEnd !== null && (
                    <span className="ml-1 text-emerald-300 font-semibold">
                      （已偵測到 A-B 區間 {formatTimeShort(loopStart)}–
                      {formatTimeShort(loopEnd)}，會自動從 A 錄到 B 停！）
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!tabCapture.isSupported}
                  onClick={onStartTabCapture}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 shadow-sm shadow-amber-500/20 disabled:opacity-40 cursor-pointer"
                >
                  <Radio className="h-3.5 w-3.5" />
                  <span>
                    {hasLoopRange
                      ? '自動邊播邊拆 A-B 區間'
                      : '開始邊播邊拆目前分頁'}
                  </span>
                </button>
                <a
                  href={guitarlessSearchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2 text-[11px] text-zinc-300 hover:border-amber-500/50 hover:text-amber-200"
                >
                  <Search className="h-3 w-3" />
                  <span>搜無吉他伴奏</span>
                  <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                </a>
              </div>
            </div>
          )}

          {/* Local MP3/WAV Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`${
              videoId ? 'md:col-span-5' : 'md:col-span-12'
            } flex flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed p-3.5 text-center transition cursor-pointer ${
              dragOver
                ? 'border-amber-400 bg-amber-500/15'
                : 'border-zinc-700 bg-zinc-900/50 hover:border-amber-500/60 hover:bg-zinc-900'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Upload className="h-4 w-4 text-amber-400" />
              <span>或拖入電腦裡的 MP3 / WAV 音檔</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              直接對整首本地音檔純瀏覽器 AI 拆軌（首次會快取 172MB 模型）
            </p>
          </div>
        </div>
      )}

      {/* Error messages */}
      {(stem.jobError || tabCapture.captureError) && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{tabCapture.captureError || stem.jobError}</span>
        </div>
      )}

      {/* 4-Track AI Stem Mixer */}
      {hasStems && stem.stemModeActive && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              {guitarState.muted ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-amber-300" />
              )}
              <span>吉他 / 和聲軌過濾切換：</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'mute', label: '🔇 完全過濾吉他/和聲 (0%)' },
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {STEM_ORDER.filter((name) => stem.availableStems.includes(name)).map(
              (name) => {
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
              }
            )}
          </div>
        </div>
      )}
    </div>
  );
}
