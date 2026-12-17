import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Repeat,
  RotateCcw,
  BookmarkPlus,
  Trash2,
  Gauge,
  Youtube,
  ExternalLink,
  Timer,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  Zap,
  FileAudio,
  Upload,
  Loader2,
  AlertCircle,
  Square,
  Download,
  Cpu,
  Search,
} from 'lucide-react';
import type {
  LoopSection,
  NoteName,
  ScaleId,
  SpeedTrainerConfig,
} from '../types/guitar';
import type { UseYouTubePlayerReturn } from '../hooks/useYouTubePlayer';
import type { UseStemPlayerReturn } from '../hooks/useStemPlayer';
import type { UseLiveTabStemStreamReturn } from '../hooks/useLiveTabStemStream';
import {
  YOUTUBE_BACKING_SHORTCUTS,
  formatTime,
  formatTimeShort,
} from '../utils/youtube';
import { StemMixerControls } from './StemMixerPanel';

export type PlayAlongMode = 'youtube' | 'live-stream' | 'local-file';

interface YouTubePlayAlongProps {
  mode: PlayAlongMode;
  onChangeMode: (mode: PlayAlongMode) => void;
  videoId: string | null;
  player: UseYouTubePlayerReturn;
  stem: UseStemPlayerReturn;
  liveStream: UseLiveTabStemStreamReturn;
  activeCurrentTime: number;
  activeDuration: number;
  activeIsPlaying: boolean;
  activePlaybackRate: number;
  onTogglePlay: () => void;
  onSeekTo: (seconds: number) => void;
  onSetRate: (rate: number) => void;
  onLoadUrl: (rawInput: string) => void;
  urlError: string | null;
  loopStart: number | null;
  loopEnd: number | null;
  loopEnabled: boolean;
  countInEnabled: boolean;
  countInBeat: number | null;
  speedTrainer: SpeedTrainerConfig;
  loopRepCount: number;
  sections: LoopSection[];
  onSetLoopStart: (val: number | null) => void;
  onSetLoopEnd: (val: number | null) => void;
  onToggleLoop: () => void;
  onToggleCountIn: () => void;
  onRestartFromA: () => void;
  onUpdateSpeedTrainer: (cfg: SpeedTrainerConfig) => void;
  onSaveSection: (label: string, tags: string[]) => void;
  onSelectSection: (sec: LoopSection) => void;
  onDeleteSection: (id: string) => void;
  onApplyShortcutPreset: (key: NoteName, scale: ScaleId, bpm: number) => void;
}

const SPEED_PRESETS = [0.5, 0.65, 0.75, 0.85, 1];
const TECHNIQUE_TAGS = ['護弦', '推弦', '五聲音階', '強力和弦', '交替撥弦', '勾擊弦'];

export function YouTubePlayAlong({
  mode,
  onChangeMode,
  videoId,
  player,
  stem,
  liveStream,
  activeCurrentTime,
  activeDuration,
  activeIsPlaying,
  activePlaybackRate,
  onTogglePlay,
  onSeekTo,
  onSetRate,
  onLoadUrl,
  urlError,
  loopStart,
  loopEnd,
  loopEnabled,
  countInEnabled,
  countInBeat,
  speedTrainer,
  loopRepCount,
  sections,
  onSetLoopStart,
  onSetLoopEnd,
  onToggleLoop,
  onToggleCountIn,
  onRestartFromA,
  onUpdateSpeedTrainer,
  onSaveSection,
  onSelectSection,
  onDeleteSection,
  onApplyShortcutPreset,
}: YouTubePlayAlongProps) {
  const [urlInput, setUrlInput] = useState('');
  const [liveSearchInput, setLiveSearchInput] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [sectionName, setSectionName] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  // Attach silent video-only preview stream from getDisplayMedia into Tab 2 <video>
  useEffect(() => {
    const el = previewVideoRef.current;
    if (!el) return;
    el.muted = true;
    el.srcObject = liveStream.previewStream;
    if (liveStream.previewStream) {
      void el.play().catch(() => {});
    }
  }, [liveStream.previewStream, mode]);

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    onLoadUrl(urlInput);
  };

  const handleOpenExternalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = liveSearchInput.trim();
    const targetUrl = !q
      ? 'https://www.youtube.com/'
      : q.startsWith('http://') || q.startsWith('https://')
        ? q
        : `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeDuration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeekTo(ratio * activeDuration);
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleAddSection = () => {
    if (loopStart === null || loopEnd === null || loopEnd <= loopStart) return;
    const label = sectionName.trim() || `段落 ${sections.length + 1}`;
    onSaveSection(label, selectedTags);
    setSectionName('');
    setSelectedTags([]);
  };

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    void stem.separateLocalFile(file);
  };

  const progressPct =
    activeDuration > 0 ? (activeCurrentTime / activeDuration) * 100 : 0;
  const loopStartPct =
    activeDuration > 0 && loopStart !== null
      ? (loopStart / activeDuration) * 100
      : 0;
  const loopWidthPct =
    activeDuration > 0 &&
    loopStart !== null &&
    loopEnd !== null &&
    loopEnd > loopStart
      ? ((loopEnd - loopStart) / activeDuration) * 100
      : 0;

  const isFileWorking =
    stem.jobStatus === 'loading-model' || stem.jobStatus === 'separating';
  const hasFileStems = stem.availableStems.length > 0;
  const isLiveActive = liveStream.phase !== 'idle';

  // Reusable Transport + Scrubber + A-B Loop + Speed Trainer controls (shared by Tab 1 & Tab 3)
  const renderTransportControls = (titleLabel: string, allowSaveSections: boolean) => (
    <div className="space-y-3.5">
      {/* Title + Time */}
      <div className="flex items-center justify-between gap-2">
        <div className="truncate text-xs font-semibold text-zinc-200">
          {titleLabel}
        </div>
        <div className="font-mono text-xs text-zinc-400 shrink-0">
          <span className="text-zinc-100">{formatTime(activeCurrentTime)}</span>{' '}
          / {formatTimeShort(activeDuration)}
        </div>
      </div>

      {/* Interactive Timeline Scrubber with A-B Highlight */}
      <div
        onClick={handleScrub}
        className="relative h-6 w-full cursor-pointer rounded-md bg-zinc-950 border border-zinc-800 overflow-hidden"
        title="點擊時間軸跳轉播放位置"
      >
        {loopWidthPct > 0 && (
          <div
            className={`absolute inset-y-0 transition-colors ${
              loopEnabled
                ? 'bg-amber-500/30 border-x-2 border-amber-400'
                : 'bg-zinc-700/30 border-x border-zinc-500'
            }`}
            style={{
              left: `${loopStartPct}%`,
              width: `${loopWidthPct}%`,
            }}
          />
        )}

        {allowSaveSections &&
          activeDuration > 0 &&
          sections.map((sec) => (
            <span
              key={sec.id}
              className="pointer-events-none absolute top-0 h-2 w-1 bg-cyan-400/80"
              style={{ left: `${(sec.start / activeDuration) * 100}%` }}
            />
          ))}

        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_#fff]"
          style={{ left: `${Math.min(100, progressPct)}%` }}
        />
      </div>

      {/* Transport + Speed Control Row */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onTogglePlay}
          className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-white cursor-pointer"
          title="空白鍵 Space"
        >
          {activeIsPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5" /> 暫停
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" /> 播放
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onRestartFromA}
          className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 hover:border-amber-500/60 cursor-pointer"
          title="從 A 點重播 (快捷鍵 R)"
        >
          <RotateCcw className="h-3.5 w-3.5" /> 回 A 點
        </button>

        {/* Speed pills */}
        <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 ml-auto">
          <button
            type="button"
            onClick={() => onSetRate(activePlaybackRate - 0.05)}
            className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            title="降速 -5% (-)"
          >
            <Minus className="h-3 w-3" />
          </button>
          {SPEED_PRESETS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onSetRate(r)}
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition cursor-pointer ${
                Math.abs(activePlaybackRate - r) < 0.02
                  ? 'bg-amber-500 text-zinc-950 font-bold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {Math.round(r * 100)}%
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSetRate(activePlaybackRate + 0.05)}
            className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            title="加速 +5% (+)"
          >
            <Plus className="h-3 w-3" />
          </button>
          <span className="px-1.5 font-mono text-[11px] font-bold text-amber-300 border-l border-zinc-800">
            {Math.round(activePlaybackRate * 100)}%
          </span>
        </div>
      </div>

      {/* A-B Loop Precision Controls */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSetLoopStart(activeCurrentTime)}
              className="rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-zinc-700 cursor-pointer"
              title="將目前時間設為循環起點 A (快捷鍵 [)"
            >
              設起點 A
            </button>
            <span className="font-mono text-xs text-zinc-200 w-14 text-center">
              {loopStart !== null ? formatTime(loopStart) : '--:--'}
            </span>
            {loopStart !== null && (
              <div className="flex gap-0.5">
                <button
                  type="button"
                  onClick={() => onSetLoopStart(Math.max(0, loopStart - 0.5))}
                  className="rounded bg-zinc-900 border border-zinc-800 px-1 text-[10px] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  -0.5
                </button>
                <button
                  type="button"
                  onClick={() => onSetLoopStart(loopStart + 0.5)}
                  className="rounded bg-zinc-900 border border-zinc-800 px-1 text-[10px] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  +0.5
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSetLoopEnd(activeCurrentTime)}
              className="rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-zinc-700 cursor-pointer"
              title="將目前時間設為循環終點 B (快捷鍵 ])"
            >
              設終點 B
            </button>
            <span className="font-mono text-xs text-zinc-200 w-14 text-center">
              {loopEnd !== null ? formatTime(loopEnd) : '--:--'}
            </span>
            {loopEnd !== null && (
              <div className="flex gap-0.5">
                <button
                  type="button"
                  onClick={() => onSetLoopEnd(Math.max(0, loopEnd - 0.5))}
                  className="rounded bg-zinc-900 border border-zinc-800 px-1 text-[10px] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  -0.5
                </button>
                <button
                  type="button"
                  onClick={() => onSetLoopEnd(loopEnd + 0.5)}
                  className="rounded bg-zinc-900 border border-zinc-800 px-1 text-[10px] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  +0.5
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={onToggleLoop}
              disabled={
                loopStart === null || loopEnd === null || loopEnd <= loopStart
              }
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                loopEnabled
                  ? 'bg-amber-500 text-zinc-950'
                  : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
              }`}
              title="開關 A-B 循環 (快捷鍵 L)"
            >
              <Repeat className="h-3 w-3" />
              A-B 循環
            </button>

            <button
              type="button"
              onClick={onToggleCountIn}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                countInEnabled
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
              title="每次重回 A 點前先敲 4 拍預備拍"
            >
              <Timer className="h-3 w-3" />
              4拍預備
            </button>
          </div>
        </div>

        {/* Speed Trainer */}
        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/80 pt-2 text-[11px]">
          <label className="flex items-center gap-1.5 font-semibold text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={speedTrainer.enabled}
              onChange={(e) =>
                onUpdateSpeedTrainer({
                  ...speedTrainer,
                  enabled: e.target.checked,
                })
              }
              className="accent-amber-500"
            />
            <Gauge className="h-3.5 w-3.5 text-amber-400" />
            <span>漸進自動提速</span>
          </label>

          {speedTrainer.enabled && (
            <>
              <span className="text-zinc-400">
                每{' '}
                <select
                  value={speedTrainer.loopsPerStep}
                  onChange={(e) =>
                    onUpdateSpeedTrainer({
                      ...speedTrainer,
                      loopsPerStep: Number(e.target.value),
                    })
                  }
                  className="rounded bg-zinc-900 border border-zinc-700 px-1 py-0.5 text-amber-300 font-mono"
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>{' '}
                輪 +{speedTrainer.stepPercent}% → 目標{' '}
                <select
                  value={speedTrainer.targetSpeed}
                  onChange={(e) =>
                    onUpdateSpeedTrainer({
                      ...speedTrainer,
                      targetSpeed: Number(e.target.value),
                    })
                  }
                  className="rounded bg-zinc-900 border border-zinc-700 px-1 py-0.5 text-amber-300 font-mono"
                >
                  {[0.8, 0.9, 1, 1.1, 1.2].map((sp) => (
                    <option key={sp} value={sp}>
                      {Math.round(sp * 100)}%
                    </option>
                  ))}
                </select>
              </span>
              <span className="ml-auto font-mono text-amber-300">
                第 {loopRepCount}/{speedTrainer.loopsPerStep} 輪
              </span>
            </>
          )}
        </div>
      </div>

      {/* Save Sections (YouTube mode) */}
      {allowSaveSections && (
        <div className="space-y-2">
          {loopStart !== null && loopEnd !== null && loopEnd > loopStart && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={sectionName}
                onChange={(e) => setSectionName(e.target.value)}
                placeholder="命名此循環段落（例：主歌 Riff / Solo）"
                className="flex-1 min-w-[150px] rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-200 focus:border-amber-500 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1">
                {TECHNIQUE_TAGS.slice(0, 4).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`rounded px-1.5 py-0.5 text-[10px] cursor-pointer ${
                      selectedTags.includes(tag)
                        ? 'bg-indigo-500 text-white'
                        : 'bg-zinc-950 border border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleAddSection}
                className="flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-zinc-700 cursor-pointer"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                儲存段落
              </button>
            </div>
          )}

          {sections.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {sections.map((sec) => (
                <div
                  key={sec.id}
                  className="group flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] hover:border-amber-500/50"
                >
                  <button
                    type="button"
                    onClick={() => onSelectSection(sec)}
                    className="flex items-center gap-1.5 text-left cursor-pointer"
                  >
                    <span className="font-semibold text-zinc-200 group-hover:text-amber-300">
                      {sec.label}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {formatTimeShort(sec.start)}–{formatTimeShort(sec.end)}
                    </span>
                    {sec.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded bg-indigo-500/20 px-1 text-[9px] text-indigo-300"
                      >
                        {t}
                      </span>
                    ))}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSection(sec.id)}
                    className="text-zinc-600 hover:text-rose-400 cursor-pointer"
                    title="刪除段落"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 shadow-lg overflow-hidden">
      {/* 3 MUTUALLY EXCLUSIVE MODE TABS */}
      <div className="grid grid-cols-3 border-b border-zinc-800 bg-zinc-950/90">
        {(
          [
            {
              id: 'youtube',
              label: 'YouTube 降速循環',
              sub: '內嵌播放・A-B 循環・提速',
              icon: Youtube,
              activeColor: 'border-rose-500 text-rose-300 bg-zinc-900/90',
            },
            {
              id: 'live-stream',
              label: '即時消吉他串流',
              sub: '連動外部 YouTube / Spotify 分頁',
              icon: Zap,
              activeColor: 'border-cyan-400 text-cyan-300 bg-zinc-900/90',
            },
            {
              id: 'local-file',
              label: '本地音檔全功能',
              sub: 'MP3/WAV 拆 4 軌＋降速循環',
              icon: FileAudio,
              activeColor: 'border-amber-400 text-amber-300 bg-zinc-900/90',
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeMode(tab.id)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 py-2.5 border-b-2 transition cursor-pointer ${
                isActive
                  ? tab.activeColor
                  : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/40'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <div className="text-center sm:text-left leading-tight">
                <div className="text-xs font-bold flex items-center justify-center sm:justify-start gap-1.5">
                  <span>{tab.label}</span>
                  {tab.id === 'live-stream' && isLiveActive && (
                    <span className="h-2 w-2 rounded-full bg-cyan-400 animate-ping" />
                  )}
                </div>
                <div className="hidden md:block text-[10px] opacity-70 font-normal">
                  {tab.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: EMBEDDED YOUTUBE SLOW-DOWN & A-B LOOP                      */}
      {/* ================================================================= */}
      <div className={mode === 'youtube' ? 'block' : 'hidden'}>
        <div className="border-b border-zinc-800 bg-zinc-950/50 p-3">
          <form
            onSubmit={handleSubmitUrl}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="貼上任何 YouTube 伴奏或吉他教學連結（youtube.com/watch?v=... 或 youtu.be/...）"
              className="flex-1 min-w-[220px] rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition cursor-pointer shrink-0"
            >
              載入影片
            </button>
            {videoId && (
              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-zinc-100 cursor-pointer"
              >
                {collapsed ? (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" /> 展開畫面
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" /> 收合畫面
                  </>
                )}
              </button>
            )}
          </form>
          {urlError && (
            <p className="mt-1.5 text-xs text-rose-400">{urlError}</p>
          )}
        </div>

        {!videoId ? (
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-950/30">
            <div className="space-y-1">
              <p className="text-sm font-medium text-zinc-200">
                適合練「現成無吉他伴奏（Backing Track）」或「吉他教學影片」
              </p>
              <p className="text-xs text-zinc-400">
                貼上連結即可 50%–100% 降速、A-B 循環與漸進提速；手邊沒連結可點右側直接搜伴奏：
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 shrink-0">
              {YOUTUBE_BACKING_SHORTCUTS.map((s) => (
                <a
                  key={s.label}
                  href={`https://www.youtube.com/results?search_query=${encodeURIComponent(s.query)}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => onApplyShortcutPreset(s.key, s.scale, s.bpm)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-amber-500/60 hover:text-amber-300 transition"
                >
                  <span>{s.label}</span>
                  <ExternalLink className="h-3 w-3 opacity-60" />
                </a>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div
                className={`${
                  collapsed ? 'hidden' : 'lg:col-span-6'
                } relative bg-black border-b lg:border-b-0 lg:border-r border-zinc-800`}
              >
                <div className="aspect-video w-full relative">
                  <div ref={player.containerRef} className="w-full h-full" />
                  {countInBeat !== null && (
                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/75 backdrop-blur-xs">
                      <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">
                        預備拍 Count-In
                      </span>
                      <span className="font-mono text-7xl font-bold text-white animate-pulse">
                        {countInBeat}
                      </span>
                    </div>
                  )}
                </div>
                {player.playerError && (
                  <div className="p-3 bg-rose-950/60 border-t border-rose-500/30 text-xs text-rose-200">
                    {player.playerError}
                  </div>
                )}
              </div>

              <div
                className={`${
                  collapsed ? 'lg:col-span-12' : 'lg:col-span-6'
                } p-3.5 bg-zinc-900/50`}
              >
                {renderTransportControls(
                  player.videoTitle || `YouTube 影片 (${videoId})`,
                  true
                )}
              </div>
            </div>

            {/* Clean handoff strip to Tab 2 if user wants to remove guitar from this song */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-950/60 px-3.5 py-2 text-[11px] text-zinc-400">
              <span>想即時消掉這首歌的原曲吉他聲？</span>
              <button
                type="button"
                onClick={() => {
                  window.open(
                    `https://www.youtube.com/watch?v=${videoId}`,
                    '_blank',
                    'noopener,noreferrer'
                  );
                  onChangeMode('live-stream');
                }}
                className="inline-flex items-center gap-1.5 font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>另開這支影片分頁並切換到「即時消吉他」模式 →</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* TAB 2: LIVE REAL-TIME GUITAR REMOVAL (EXTERNAL TAB + PREVIEW!)    */}
      {/* ================================================================= */}
      {mode === 'live-stream' && (
        <div className="p-4 space-y-4">
          {!isLiveActive ? (
            <div className="space-y-4">
              {/* Clear 2-Step Guided Flow (ZERO ambiguity about which player plays!) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Step 1 */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-zinc-100">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 font-mono text-[11px] text-cyan-300">
                      1
                    </span>
                    <span>在另一個分頁播放你想練的歌</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    直接在另一個瀏覽器分頁開 YouTube 或 Spotify 並按播放（或在下方輸入歌名快速開啟新分頁）：
                  </p>
                  <form
                    onSubmit={handleOpenExternalSearch}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={liveSearchInput}
                      onChange={(e) => setLiveSearchInput(e.target.value)}
                      placeholder="輸入歌名搜尋 YouTube，或留空開首頁"
                      className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-cyan-400 hover:text-cyan-300 cursor-pointer shrink-0"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>開分頁</span>
                      <ExternalLink className="h-3 w-3 opacity-60" />
                    </button>
                  </form>
                </div>

                {/* Step 2 */}
                <div className="rounded-xl border border-cyan-500/40 bg-gradient-to-br from-cyan-950/30 to-zinc-950 p-3.5 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500/20 border border-cyan-400/50 font-mono text-[11px] text-cyan-300">
                        2
                      </span>
                      <span>連動該分頁 → 自動靜音原聲並即時分軌</span>
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                      點擊後在彈窗切到 <strong className="text-white">「Chrome 分頁」</strong> 選取音樂分頁並確認開啟「分享分頁音訊」。本頁會直接顯示畫面預覽、緩衝 9 秒後即刻消吉他開練！
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={!liveStream.isSupported}
                      onClick={() => void liveStream.startLiveStream()}
                      className="flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-cyan-300 shadow-md shadow-cyan-400/20 disabled:opacity-40 cursor-pointer"
                    >
                      <Zap className="h-4 w-4" />
                      <span>選取音樂分頁開始即時消吉他</span>
                    </button>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-300">
                      <Cpu className="h-3 w-3" />
                      {stem.accelerator.toUpperCase()}
                    </span>
                  </div>
                </div>
              </div>

              {liveStream.error && (
                <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{liveStream.error}</span>
                </div>
              )}
            </div>
          ) : (
            /* ACTIVE LIVE STREAMING STAGE: Live Tab Video Preview + Real-Time 4-Track Mixer */
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
                {/* Left: Live Silent Video Preview of the Captured YouTube / Spotify Tab! */}
                <div className="lg:col-span-5 relative aspect-video rounded-xl overflow-hidden border border-zinc-800 bg-black">
                  <video
                    ref={previewVideoRef}
                    muted
                    autoPlay
                    playsInline
                    className="h-full w-full object-contain"
                  />
                  <span className="absolute top-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-black/75 border border-cyan-400/40 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-300 backdrop-blur-xs">
                    <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-ping" />
                    來源分頁即時畫面（原聲已靜音）
                  </span>
                </div>

                {/* Right: Live Buffer / Inference Status + Stop */}
                <div className="lg:col-span-7 flex flex-col justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-zinc-100">
                        {liveStream.sourceLabel || '已連線外部音樂分頁'}
                      </span>
                      <button
                        type="button"
                        onClick={liveStream.stopLiveStream}
                        className="flex items-center gap-1 rounded-lg bg-rose-500 px-3 py-1 text-xs font-bold text-white hover:bg-rose-400 cursor-pointer shrink-0"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        停止即時分軌
                      </button>
                    </div>

                    <div
                      className={`rounded-lg border p-2.5 space-y-2 ${
                        liveStream.phase === 'playing'
                          ? 'border-emerald-500/40 bg-emerald-950/25'
                          : 'border-cyan-500/40 bg-cyan-950/25'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
                        {liveStream.phase === 'playing' ? (
                          <Zap className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Loader2 className="h-4 w-4 animate-spin text-cyan-400 shrink-0" />
                        )}
                        <span>{liveStream.statusText}</span>
                      </div>

                      {liveStream.phase !== 'playing' && (
                        <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-950 border border-cyan-500/20">
                          <div
                            className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-200"
                            style={{
                              width: `${Math.max(4, liveStream.statusPct)}%`,
                            }}
                          />
                        </div>
                      )}

                      {liveStream.segmentsPlayed > 0 && (
                        <div className="flex items-center justify-between font-mono text-[10px] text-emerald-300/90">
                          <span>已串流 {liveStream.segmentsPlayed} 段</span>
                          <span>
                            剩餘緩衝 {liveStream.bufferedSec.toFixed(1)}s · 運算{' '}
                            {(liveStream.lastInferMs / 1000).toFixed(1)}s/段
                          </span>
                        </div>
                      )}
                    </div>

                    {liveStream.sourceSuppressed === false && (
                      <div className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200">
                        ⚠️ 偵測到來源分頁原聲未被瀏覽器靜音（若選了「視窗」或「螢幕」不會自動靜音）。請按停止重選並切到 <strong>「Chrome 分頁」</strong> 頁籤！
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-zinc-400">
                    提示：音訊與畫面相差約 9 秒為 AI 分軌緩衝屬正常現象；下方 4 軌滑桿與靜音按鈕皆為即時生效（15ms）。
                  </p>
                </div>
              </div>

              <StemMixerControls stem={stem} isLive />
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: LOCAL AUDIO FILE (4-STEM AI + SLOW-DOWN + A-B LOOP)        */}
      {/* ================================================================= */}
      {mode === 'local-file' && (
        <div className="p-4 space-y-4">
          {!hasFileStems && !isFileWorking && (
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
              className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition cursor-pointer ${
                dragOver
                  ? 'border-amber-400 bg-amber-500/15'
                  : 'border-zinc-700 bg-zinc-950/60 hover:border-amber-500/60 hover:bg-zinc-900/80'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg"
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
              <Upload className="h-7 w-7 text-amber-400" />
              <div className="text-sm font-bold text-zinc-100">
                拖入電腦裡的 MP3 / WAV / M4A 歌曲（或點擊選擇檔案）
              </div>
              <p className="max-w-lg text-xs text-zinc-400 leading-relaxed">
                純瀏覽器 {stem.accelerator.toUpperCase()} AI 拆成 4 軌後，可<strong>同時使用</strong>「過濾吉他混音台」＋「50%–100% 變速不變調」＋「A-B 循環」＋「匯出無吉他 WAV」；檔案完全留在你的電腦本機。
              </p>
            </div>
          )}

          {isFileWorking && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs text-amber-200">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0 text-amber-400" />
                  <span>{stem.progressText}</span>
                </div>
                <span className="font-mono font-bold text-amber-300 shrink-0">
                  {stem.progressPct}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-950 border border-amber-500/20">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-200"
                  style={{ width: `${Math.max(3, stem.progressPct)}%` }}
                />
              </div>
            </div>
          )}

          {stem.jobError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{stem.jobError}</span>
            </div>
          )}

          {hasFileStems && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-300">
                  🎛️ 本地音檔 AI 4 軌已就緒（支援降速與 A-B 循環）
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={stem.exportBackingTrackWav}
                    className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:border-cyan-500/60 cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    匯出無吉他 WAV
                  </button>
                  <button
                    type="button"
                    onClick={stem.clearStems}
                    className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    換一首歌
                  </button>
                </div>
              </div>

              {renderTransportControls(
                stem.loadedFileName || '本地音檔',
                false
              )}

              <StemMixerControls stem={stem} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
