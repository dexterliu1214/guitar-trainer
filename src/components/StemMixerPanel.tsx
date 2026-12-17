import { useRef, useState } from 'react';
import {
  Loader2,
  Upload,
  Download,
  VolumeX,
  Volume2,
  AlertCircle,
  Layers,
  Check,
  Copy,
  ExternalLink,
  Cpu,
  Trash2,
  Search,
  Terminal,
} from 'lucide-react';
import {
  STEM_LABELS,
  STEM_ORDER,
  type UseStemPlayerReturn,
} from '../hooks/useStemPlayer';

interface StemMixerPanelProps {
  videoId: string | null;
  videoTitle: string;
  stem: UseStemPlayerReturn;
}

export function StemMixerPanel({
  videoId,
  videoTitle,
  stem,
}: StemMixerPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [copiedYtDlp, setCopiedYtDlp] = useState(false);

  const isWorking =
    stem.jobStatus === 'loading-model' || stem.jobStatus === 'separating';
  const hasStems = stem.availableStems.length > 0;

  const guitarState = stem.mixer.other;
  const guitarQuickState = guitarState.muted
    ? 'mute'
    : guitarState.volume <= 0.4
      ? 'quiet'
      : 'full';

  const youtubeUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}`
    : null;

  const handleCopyYtDlp = () => {
    if (!youtubeUrl) return;
    const cmd = `yt-dlp -x --audio-format mp3 -o "$HOME/Downloads/%(title)s.%(ext)s" "${youtubeUrl}"`;
    void navigator.clipboard?.writeText(cmd);
    setCopiedYtDlp(true);
    window.setTimeout(() => setCopiedYtDlp(false), 2500);
  };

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
            <span>純瀏覽器 AI 拆軌混音台（免後端 Server）</span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            <Cpu className="h-3 w-3" />
            {stem.accelerator === 'webgpu' ? 'WebGPU GPU 加速' : 'WASM 運算'}
          </span>

          {stem.loadedFileName && (
            <span className="truncate max-w-[200px] rounded bg-zinc-900 border border-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
              {stem.loadedFileName}
            </span>
          )}
        </div>

        {/* Mode Switch when stems loaded alongside YouTube */}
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
                📺 原始 YouTube 音訊
              </button>
            </div>
          )}

          {hasStems && (
            <>
              <button
                type="button"
                onClick={stem.exportBackingTrackWav}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:border-cyan-500/60 cursor-pointer"
                title="將目前混音比例（例如無吉他伴奏）匯出為 WAV 存到電腦"
              >
                <Download className="h-3 w-3" />
                匯出伴奏 WAV
              </button>
              <button
                type="button"
                onClick={stem.clearStems}
                className="rounded-lg border border-zinc-800 bg-zinc-900 p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                title="移除已載入音軌"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Step 1 Helper: Download YouTube MP3 Shortcut + Step 2: Drop MP3 for In-Browser WASM/WebGPU AI Separation */}
      {!hasStems && !isWorking && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
          {youtubeUrl && (
            <div className="md:col-span-5 rounded-lg border border-zinc-800 bg-zinc-900/70 p-3 flex flex-col justify-between gap-2">
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-zinc-200">
                  步驟 1：取得這首歌的 MP3（或找現成無吉他伴奏）
                </div>
                <p className="text-[10px] text-zinc-400 leading-relaxed">
                  YouTube 近年封鎖多數公開網頁下載站；在 Mac 終端機貼上 `yt-dlp` 指令最穩，2 秒存到「下載項目」再拖到右側即可：
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyYtDlp}
                  className="flex items-center gap-1 rounded-md bg-zinc-800 border border-zinc-700 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:border-amber-500/60 cursor-pointer"
                  title="複製 Mac 終端機下載指令，直接存成 MP3 到下載資料夾"
                >
                  {copiedYtDlp ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" /> 已複製指令！貼到終端機執行
                    </>
                  ) : (
                    <>
                      <Terminal className="h-3 w-3" />
                      <Copy className="h-3 w-3" />
                      <span>複製 yt-dlp 下載 MP3 指令</span>
                    </>
                  )}
                </button>
                <a
                  href={guitarlessSearchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-[10px] text-zinc-300 hover:border-amber-500/50 hover:text-amber-200"
                  title="直接搜尋這首歌的無吉他伴奏版本，免下載直接跟彈"
                >
                  <Search className="h-3 w-3" />
                  <span>搜無吉他伴奏</span>
                  <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                </a>
              </div>
            </div>
          )}

          {/* Local MP3/WAV Dropzone -> Pure Browser WebGPU/WASM AI */}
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
              youtubeUrl ? 'md:col-span-7' : 'md:col-span-12'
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
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Upload className="h-4 w-4" />
              <span>
                {youtubeUrl
                  ? '步驟 2：拖入剛下載的 MP3 / WAV，瀏覽器直接 AI 拆軌'
                  : '拖入任意 MP3 / WAV / M4A 歌曲，純瀏覽器直接 AI 拆軌並降速跟彈'}
              </span>
            </div>
            <p className="text-[10px] text-zinc-400">
              使用 Meta HTDemucs ONNX（{stem.accelerator.toUpperCase()}）完全在你的電腦本機運算，檔案不上傳伺服器；首次載入模型約 172MB 會快取於瀏覽器。
            </p>
          </div>
        </div>
      )}

      {/* Progress Bar during Model Download or AI Inference */}
      {isWorking && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin shrink-0 text-amber-400" />
              <span>{stem.progressText}</span>
            </div>
            <span className="font-mono font-bold text-amber-300 shrink-0">
              {stem.progressPct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-950 border border-amber-500/20">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-200"
              style={{ width: `${Math.max(3, stem.progressPct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Error */}
      {stem.jobError && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{stem.jobError}</span>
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
