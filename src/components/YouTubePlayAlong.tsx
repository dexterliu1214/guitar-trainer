import { useState } from 'react';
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
} from 'lucide-react';
import type {
  LoopSection,
  NoteName,
  ScaleId,
  SpeedTrainerConfig,
} from '../types/guitar';
import type { UseYouTubePlayerReturn } from '../hooks/useYouTubePlayer';
import type { UseStemPlayerReturn } from '../hooks/useStemPlayer';
import type { UseTabAudioCaptureReturn } from '../hooks/useTabAudioCapture';
import type { UseLiveTabStemStreamReturn } from '../hooks/useLiveTabStemStream';
import { StemMixerPanel } from './StemMixerPanel';
import {
  YOUTUBE_BACKING_SHORTCUTS,
  formatTime,
  formatTimeShort,
} from '../utils/youtube';

interface YouTubePlayAlongProps {
  videoId: string | null;
  player: UseYouTubePlayerReturn;
  stem: UseStemPlayerReturn;
  tabCapture: UseTabAudioCaptureReturn;
  liveStream: UseLiveTabStemStreamReturn;
  onStartTabCapture: () => void;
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
  videoId,
  player,
  stem,
  tabCapture,
  liveStream,
  onStartTabCapture,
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
  const [collapsed, setCollapsed] = useState(false);
  const [sectionName, setSectionName] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    onLoadUrl(urlInput);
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

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 shadow-lg overflow-hidden">
      {/* Top YouTube URL Bar */}
      <div className="border-b border-zinc-800 bg-zinc-950/70 p-3">
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200 shrink-0">
            <Youtube className="h-4 w-4 text-rose-500" />
            <span>YouTube 伴奏 / 歌曲跟彈</span>
          </div>

          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="貼上任何 YouTube 連結（如 https://www.youtube.com/watch?v=... 或 youtu.be/...）"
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
                  <ChevronDown className="h-3.5 w-3.5" /> 展開影片
                </>
              ) : (
                <>
                  <ChevronUp className="h-3.5 w-3.5" /> 收合影片
                </>
              )}
            </button>
          )}
        </form>

        {urlError && (
          <p className="mt-1.5 text-xs text-rose-400">{urlError}</p>
        )}
      </div>

      {/* Empty State when neither YouTube nor local audio stems are active */}
      {!videoId && !stem.stemModeActive && (
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-950/40">
          <div className="space-y-1">
            <p className="text-sm font-medium text-zinc-200">
              貼上 YouTube 連結跟彈，或直接把電腦裡的 MP3 / WAV 拖進下方做純瀏覽器 AI 拆軌！
            </p>
            <p className="text-xs text-zinc-400">
              也可直接點右側捷徑搜尋現成的無吉他伴奏（會順便切換下方指板的調性與音階）：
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
      )}

      {/* Active Playback Stage (YouTube Video OR Local AI Stems standalone!) */}
      {(videoId || stem.stemModeActive) && (
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Video IFrame container (only when a YouTube videoId is loaded) */}
          {videoId && (
            <div
              className={`${
                collapsed ? 'hidden' : 'lg:col-span-6'
              } relative bg-black border-b lg:border-b-0 lg:border-r border-zinc-800`}
            >
              <div className="aspect-video w-full relative">
                <div ref={player.containerRef} className="w-full h-full" />

                {/* Count-In Beat Overlay */}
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
          )}

          {/* Transport, A-B Loop & Speed Trainer Controls */}
          <div
            className={`${
              !videoId || collapsed ? 'lg:col-span-12' : 'lg:col-span-6'
            } p-3.5 space-y-3.5 bg-zinc-900/50`}
          >
            {/* Title + Time */}
            <div className="flex items-center justify-between gap-2">
              <div className="truncate text-xs font-semibold text-zinc-200">
                {stem.stemModeActive && stem.loadedFileName
                  ? `🎛️ ${stem.loadedFileName}（AI 4 軌模式）`
                  : player.videoTitle || `YouTube 影片 (${videoId})`}
              </div>
              <div className="font-mono text-xs text-zinc-400 shrink-0">
                <span className="text-zinc-100">
                  {formatTime(activeCurrentTime)}
                </span>{' '}
                / {formatTimeShort(activeDuration)}
              </div>
            </div>

            {/* Interactive Timeline Scrubber with A-B Highlight */}
            <div
              onClick={handleScrub}
              className="relative h-6 w-full cursor-pointer rounded-md bg-zinc-950 border border-zinc-800 overflow-hidden"
              title="點擊時間軸跳轉播放位置"
            >
              {/* A-B loop region highlight */}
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

              {/* Saved section ticks */}
              {activeDuration > 0 &&
                sections.map((sec) => (
                  <span
                    key={sec.id}
                    className="pointer-events-none absolute top-0 h-2 w-1 bg-cyan-400/80"
                    style={{ left: `${(sec.start / activeDuration) * 100}%` }}
                  />
                ))}

              {/* Playhead */}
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
                {/* Point A */}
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
                        onClick={() =>
                          onSetLoopStart(Math.max(0, loopStart - 0.5))
                        }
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

                {/* Point B */}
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
                        onClick={() =>
                          onSetLoopEnd(Math.max(0, loopEnd - 0.5))
                        }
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
                      loopStart === null ||
                      loopEnd === null ||
                      loopEnd <= loopStart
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
                    title="每次重回 A 點前先敲 4 拍預備拍，讓雙手有時間放回指板"
                  >
                    <Timer className="h-3 w-3" />
                    4拍預備
                  </button>
                </div>
              </div>

              {/* Speed Trainer (漸進提速) */}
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

            {/* Save Current A-B Section */}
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
          </div>
        </div>
      )}

      {/* Pure-Browser WebGPU/WASM AI 4-Stem Mixer + Live Buffered Tab Stream */}
      <StemMixerPanel
        videoId={videoId}
        hasLoopRange={
          loopStart !== null && loopEnd !== null && loopEnd > loopStart
        }
        loopStart={loopStart}
        loopEnd={loopEnd}
        stem={stem}
        tabCapture={tabCapture}
        liveStream={liveStream}
        onStartTabCapture={onStartTabCapture}
      />
    </div>
  );
}
