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
  Radio,
  Square,
  X,
  Zap,
} from 'lucide-react';
import {
  STEM_LABELS,
  STEM_ORDER,
  type UseStemPlayerReturn,
} from '../hooks/useStemPlayer';
import type { UseTabAudioCaptureReturn } from '../hooks/useTabAudioCapture';
import type { UseLiveTabStemStreamReturn } from '../hooks/useLiveTabStemStream';
import { formatTimeShort } from '../utils/youtube';

interface StemMixerPanelProps {
  videoId: string | null;
  hasLoopRange: boolean;
  loopStart: number | null;
  loopEnd: number | null;
  stem: UseStemPlayerReturn;
  tabCapture: UseTabAudioCaptureReturn;
  liveStream: UseLiveTabStemStreamReturn;
  onStartTabCapture: () => void;
}

export function StemMixerPanel({
  videoId,
  hasLoopRange,
  loopStart,
  loopEnd,
  stem,
  tabCapture,
  liveStream,
  onStartTabCapture,
}: StemMixerPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const isFileWorking =
    stem.jobStatus === 'loading-model' || stem.jobStatus === 'separating';
  const isCaptureActive = tabCapture.phase !== 'idle';
  const isLiveActive = liveStream.phase !== 'idle';
  const isBusy = isFileWorking || isCaptureActive;
  const hasFileStems = stem.availableStems.length > 0;
  const showMixerFaders =
    (hasFileStems && stem.stemModeActive) || isLiveActive;

  const guitarState = stem.mixer.other;
  const guitarQuickState = guitarState.muted
    ? 'mute'
    : guitarState.volume <= 0.4
      ? 'quiet'
      : 'full';

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (isLiveActive) liveStream.stopLiveStream();
    void stem.separateLocalFile(file);
  };

  return (
    <div className="border-t border-zinc-800 bg-zinc-950/75 p-3 space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            <span>純瀏覽器 AI 4 軌混音台（即時消吉他）</span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            <Cpu className="h-3 w-3" />
            {stem.accelerator === 'webgpu' ? 'WebGPU 加速' : 'WASM'}
          </span>

          {isLiveActive && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-ping" />
              即時緩衝串流中
            </span>
          )}

          {stem.loadedFileName && !isLiveActive && (
            <span className="truncate max-w-[200px] rounded bg-zinc-900 border border-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
              {stem.loadedFileName}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isLiveActive && (
            <button
              type="button"
              onClick={liveStream.stopLiveStream}
              className="flex items-center gap-1 rounded-lg bg-rose-500 px-3 py-1 text-xs font-bold text-white hover:bg-rose-400 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
              停止即時分軌
            </button>
          )}

          {!isLiveActive && hasFileStems && videoId && (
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
                🎛️ AI 4 軌混音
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

          {!isLiveActive && hasFileStems && (
            <>
              <button
                type="button"
                onClick={stem.exportBackingTrackWav}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:border-cyan-500/60 cursor-pointer"
                title="將目前混音（例如無吉他伴奏）存成 WAV 音檔"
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

      {/* LIVE REAL-TIME BUFFERED STREAM STATUS BAR */}
      {isLiveActive && (
        <div
          className={`rounded-lg border p-3 space-y-2 ${
            liveStream.phase === 'playing'
              ? 'border-emerald-500/40 bg-emerald-950/25'
              : 'border-cyan-500/40 bg-cyan-950/25'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-zinc-100">
              {liveStream.phase === 'playing' ? (
                <Zap className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin text-cyan-400 shrink-0" />
              )}
              <span>{liveStream.statusText}</span>
            </div>
            {liveStream.segmentsPlayed > 0 && (
              <span className="font-mono text-[11px] text-emerald-300 shrink-0">
                已串流 {liveStream.segmentsPlayed} 段 · 剩餘緩衝{' '}
                {liveStream.bufferedSec.toFixed(1)}s
              </span>
            )}
          </div>
          {liveStream.phase !== 'playing' && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-950 border border-cyan-500/20">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-200"
                style={{ width: `${Math.max(4, liveStream.statusPct)}%` }}
              />
            </div>
          )}

          {liveStream.sourceSuppressed === false && (
            <div className="rounded-md border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-200">
              ⚠️ 偵測到來源分頁原聲未被瀏覽器自動靜音（若剛剛選了「視窗」或「整個螢幕」會無法靜音原曲）。請按「停止即時分軌」重新選取，並確認彈窗切到 <strong>「Chrome 分頁」</strong> 頁籤選 YouTube 分頁！
            </div>
          )}
        </div>
      )}

      {/* RECORD-CLIP CAPTURE STATUS BAR */}
      {tabCapture.phase === 'capturing' && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-950/35 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-rose-200">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
              </span>
              <span>錄製循環段落中：{formatTimeShort(tabCapture.elapsedSec)}</span>
              <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                背景已預拆 {tabCapture.segmentsDone} 段
              </span>
            </div>
            <p className="text-[11px] text-zinc-300">
              {hasLoopRange && loopEnd !== null
                ? `播到 B 點 (${formatTimeShort(loopEnd)}) 會自動停止並切進可降速／循環的 4 軌模式。`
                : '播完要練的段落後按「停止並立即開練」。'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void tabCapture.stopAndFinalize()}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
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

      {/* Progress Bar for File Separation or Capture Finalize */}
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

      {/* IDLE ACTION CARDS */}
      {!hasFileStems && !isBusy && !isLiveActive && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
          {/* HERO: Real-Time Buffered Streaming from ANY YouTube/Music Tab */}
          <div className="lg:col-span-7 rounded-lg border border-cyan-500/40 bg-gradient-to-br from-cyan-950/30 via-zinc-900/90 to-zinc-950 p-3 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
                <Zap className="h-3.5 w-3.5" />
                <span>即時緩衝串流分軌（先緩衝約 9 秒 → 即時調 4 軌！）</span>
              </div>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                在瀏覽器另開一個 <strong className="text-zinc-100">YouTube / Spotify 分頁</strong> 並開始播放，點下方按鈕選取該分頁——瀏覽器會自動靜音該分頁原聲、緩衝前 9 秒後，**直接在本頁即時播放 4 軌音訊**，你隨時可拉動吉他／人聲／鼓／貝斯滑桿，且完全不影響你的電吉他效果器監聽！
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!liveStream.isSupported}
                onClick={() => void liveStream.startLiveStream()}
                className="flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-cyan-300 shadow-sm shadow-cyan-400/20 disabled:opacity-40 cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>選取 YouTube 分頁開始即時分軌</span>
              </button>

              {videoId && (
                <a
                  href={`https://www.youtube.com/watch?v=${videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-[11px] font-medium text-zinc-200 hover:border-cyan-400/60 hover:text-cyan-300"
                  title="把目前這支影片另開成獨立 YouTube 分頁，方便上一步選取"
                >
                  <span>先另開這支 YouTube 分頁</span>
                  <ExternalLink className="h-3 w-3 opacity-70" />
                </a>
              )}
            </div>
          </div>

          {/* Secondary: Record A-B Loop Clip OR Drop Local MP3/WAV */}
          <div className="lg:col-span-5 flex flex-col gap-2">
            {videoId && (
              <button
                type="button"
                disabled={!tabCapture.isSupported}
                onClick={onStartTabCapture}
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-zinc-900/80 px-3 py-2 text-left hover:border-amber-500/60 transition cursor-pointer disabled:opacity-40"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                    <Radio className="h-3.5 w-3.5" />
                    <span>
                      {hasLoopRange && loopStart !== null && loopEnd !== null
                        ? `錄製 A-B 段落 (${formatTimeShort(loopStart)}–${formatTimeShort(loopEnd)}) 存成可降速循環`
                        : '錄製本頁片段存成可降速／A-B 循環'}
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    適合反覆慢速磨一段 Solo，錄完支援 50% 降速與匯出 WAV
                  </div>
                </div>
              </button>
            )}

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
              className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-2.5 text-center transition cursor-pointer ${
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
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
                <Upload className="h-3.5 w-3.5 text-amber-400" />
                <span>或拖入本地 MP3 / WAV 音檔拆軌</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error messages */}
      {(stem.jobError || tabCapture.captureError || liveStream.error) && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>
            {liveStream.error || tabCapture.captureError || stem.jobError}
          </span>
        </div>
      )}

      {/* 4-TRACK AI STEM MIXER (works LIVE in real time during streaming AND for recorded/file clips!) */}
      {showMixerFaders && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              {guitarState.muted ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-amber-300" />
              )}
              <span>
                {isLiveActive
                  ? '即時吉他 / 和聲過濾切換（立即生效）：'
                  : '吉他 / 和聲軌過濾切換：'}
              </span>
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
              <button
                type="button"
                onClick={stem.toggleMuteAll}
                className="rounded-md bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer"
                title="一鍵全部靜音／恢復，用來快速確認聲音來自混音台而非其他分頁"
              >
                {STEM_ORDER.every((s) => stem.mixer[s].muted)
                  ? '🔊 恢復全部'
                  : '🔇 全軌靜音'}
              </button>
            </div>
          </div>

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
      )}
    </div>
  );
}
