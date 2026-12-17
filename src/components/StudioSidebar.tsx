import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Drum,
  NotebookPen,
  Play,
  Square,
  Volume2,
  Trash2,
} from 'lucide-react';
import type {
  DetectedPitch,
  SavedSong,
  TuningId,
} from '../types/guitar';
import {
  TUNINGS,
  midiToFrequency,
  midiToNoteName,
  midiToOctave,
  stringIndexToNumber,
} from '../utils/musicTheory';
import { playGuitarNote } from '../audio/guitarSynth';
import { MetronomeEngine, type Subdivision } from '../audio/metronome';

interface StudioSidebarProps {
  tuningId: TuningId;
  onChangeTuning: (t: TuningId) => void;
  livePitch: DetectedPitch | null;
  isListening: boolean;
  onStartListening: () => void;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  videoPlaybackRate: number;
  songNotes: string;
  onChangeNotes: (notes: string) => void;
  savedSongs: SavedSong[];
  activeVideoId: string | null;
  onSelectSavedSong: (song: SavedSong) => void;
  onDeleteSavedSong: (videoId: string) => void;
}

type RackTab = 'tuner' | 'metronome' | 'notes';

export function StudioSidebar({
  tuningId,
  onChangeTuning,
  livePitch,
  isListening,
  onStartListening,
  bpm,
  onChangeBpm,
  videoPlaybackRate,
  songNotes,
  onChangeNotes,
  savedSongs,
  activeVideoId,
  onSelectSavedSong,
  onDeleteSavedSong,
}: StudioSidebarProps) {
  const [tab, setTab] = useState<RackTab>('tuner');

  // Metronome state
  const [metroRunning, setMetroRunning] = useState(false);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [subdivision, setSubdivision] = useState<Subdivision>(1);
  const [syncWithVideo, setSyncWithVideo] = useState(true);
  const [activeBeat, setActiveBeat] = useState(-1);
  const metroRef = useRef<MetronomeEngine | null>(null);
  const tapTimesRef = useRef<number[]>([]);

  const effectiveBpm = syncWithVideo
    ? Math.max(30, Math.round(bpm * videoPlaybackRate))
    : bpm;

  useEffect(() => {
    if (!metroRef.current) {
      metroRef.current = new MetronomeEngine();
    }
    metroRef.current.configure(
      effectiveBpm,
      beatsPerBar,
      subdivision,
      (beatIdx, isSub) => {
        if (!isSub) setActiveBeat(beatIdx);
      }
    );
  }, [effectiveBpm, beatsPerBar, subdivision]);

  useEffect(() => {
    return () => {
      metroRef.current?.stop();
    };
  }, []);

  const toggleMetronome = () => {
    if (metroRunning) {
      metroRef.current?.stop();
      setMetroRunning(false);
      setActiveBeat(-1);
    } else {
      metroRef.current?.start();
      setMetroRunning(true);
    }
  };

  const handleTapTempo = () => {
    const now = Date.now();
    const taps = tapTimesRef.current.filter((t) => now - t < 2500);
    taps.push(now);
    tapTimesRef.current = taps.slice(-6);
    if (taps.length >= 2) {
      const diffs = [];
      for (let i = 1; i < taps.length; i++) {
        diffs.push(taps[i] - taps[i - 1]);
      }
      const avgMs = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const estimated = Math.round(60000 / avgMs);
      if (estimated >= 40 && estimated <= 220) {
        onChangeBpm(estimated);
      }
    }
  };

  // Tuner closest string calculation
  const tuning = TUNINGS[tuningId];
  const closestStringIndex = useMemo(() => {
    if (!livePitch) return null;
    let bestIdx = 0;
    let minDiff = Infinity;
    tuning.openMidi.forEach((m, idx) => {
      const diff = Math.abs(livePitch.midi - m);
      if (diff < minDiff) {
        minDiff = diff;
        bestIdx = idx;
      }
    });
    return minDiff <= 3 ? bestIdx : null;
  }, [livePitch, tuning]);

  const inTune = livePitch !== null && Math.abs(livePitch.cents) <= 5;
  const clampedCents = livePitch
    ? Math.max(-50, Math.min(50, livePitch.cents))
    : 0;

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 shadow-lg flex flex-col overflow-hidden">
      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-zinc-800 bg-zinc-950/70">
        {(
          [
            { id: 'tuner', label: '調音器', icon: Activity },
            { id: 'metronome', label: '節拍器', icon: Drum },
            { id: 'notes', label: '曲庫 / 筆記', icon: NotebookPen },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition cursor-pointer border-b-2 ${
                tab === item.id
                  ? 'border-amber-500 text-amber-300 bg-zinc-900/80'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CHROMATIC TUNER */}
      {tab === 'tuner' && (
        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">目標調弦</span>
            <select
              value={tuningId}
              onChange={(e) => onChangeTuning(e.target.value as TuningId)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
            >
              {Object.values(TUNINGS).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Pitch Meter Gauge */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-center space-y-3">
            {!isListening ? (
              <div className="py-3 space-y-2.5">
                <p className="text-xs text-zinc-400">
                  開啟錄音介面或麥克風即可即時調音
                </p>
                <button
                  type="button"
                  onClick={onStartListening}
                  className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                >
                  啟用即時收音調音
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-baseline justify-center gap-1">
                  <span
                    className={`font-mono text-4xl font-bold ${
                      livePitch
                        ? inTune
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                        : 'text-zinc-600'
                    }`}
                  >
                    {livePitch ? livePitch.noteName : '--'}
                  </span>
                  <span className="font-mono text-sm text-zinc-500">
                    {livePitch ? livePitch.octave : ''}
                  </span>
                </div>

                {/* Cents Bar */}
                <div className="space-y-1">
                  <div className="relative h-3 w-full rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden">
                    <span className="absolute left-1/2 top-0 bottom-0 w-0.5 -translate-x-1/2 bg-emerald-500/70" />
                    {livePitch && (
                      <span
                        className={`absolute top-0.5 bottom-0.5 w-2.5 -translate-x-1/2 rounded-full transition-all duration-75 ${
                          inTune ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400'
                        }`}
                        style={{ left: `${50 + clampedCents}%` }}
                      />
                    )}
                  </div>
                  <div className="flex justify-between font-mono text-[10px] text-zinc-500">
                    <span>偏低 -50¢</span>
                    <span
                      className={
                        livePitch
                          ? inTune
                            ? 'text-emerald-400 font-bold'
                            : 'text-amber-300'
                          : ''
                      }
                    >
                      {livePitch
                        ? inTune
                          ? '音準完美 ✓'
                          : `${livePitch.cents > 0 ? '+' : ''}${livePitch.cents}¢ (${livePitch.frequency.toFixed(1)} Hz)`
                        : '請撥動單條空弦'}
                    </span>
                    <span>偏高 +50¢</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 6 Strings Reference Tones (6th -> 1st) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>點擊單弦聽標準音高</span>
              <Volume2 className="h-3.5 w-3.5" />
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {[5, 4, 3, 2, 1, 0].map((sIdx) => {
                const midi = tuning.openMidi[sIdx];
                const note = midiToNoteName(midi);
                const oct = midiToOctave(midi);
                const isMatched = closestStringIndex === sIdx;
                return (
                  <button
                    key={sIdx}
                    type="button"
                    onClick={() => playGuitarNote(midi, 1.8)}
                    className={`flex flex-col items-center rounded-lg border py-2 transition cursor-pointer ${
                      isMatched
                        ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-amber-500/50 hover:text-amber-300'
                    }`}
                    title={`第 ${stringIndexToNumber(sIdx)} 弦 ${note}${oct} (${midiToFrequency(midi).toFixed(1)} Hz)`}
                  >
                    <span className="text-[9px] text-zinc-500">
                      {stringIndexToNumber(sIdx)}弦
                    </span>
                    <span className="font-mono text-sm font-bold">{note}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: METRONOME */}
      {tab === 'metronome' && (
        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-mono text-3xl font-bold text-amber-300">
                {effectiveBpm}{' '}
                <span className="text-xs font-normal text-zinc-400">BPM</span>
              </div>
              {syncWithVideo && Math.abs(videoPlaybackRate - 1) > 0.01 && (
                <div className="text-[11px] text-cyan-300 font-mono">
                  原速 {bpm} × {Math.round(videoPlaybackRate * 100)}%
                </div>
              )}
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleTapTempo}
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs font-semibold text-zinc-200 hover:border-amber-500 cursor-pointer"
              >
                Tap 測速
              </button>
              <button
                type="button"
                onClick={toggleMetronome}
                className={`flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold cursor-pointer ${
                  metroRunning
                    ? 'bg-rose-500 text-white hover:bg-rose-400'
                    : 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                }`}
              >
                {metroRunning ? (
                  <>
                    <Square className="h-3.5 w-3.5" /> 停止
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> 啟動
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Beat LEDs */}
          <div className="flex items-center justify-center gap-2 py-1">
            {Array.from({ length: beatsPerBar }, (_, i) => (
              <span
                key={i}
                className={`h-3.5 w-3.5 rounded-full transition-all ${
                  activeBeat === i
                    ? i === 0
                      ? 'bg-amber-400 scale-125 shadow-[0_0_12px_#fbbf24]'
                      : 'bg-cyan-400 scale-115 shadow-[0_0_10px_#22d3ee]'
                    : 'bg-zinc-800'
                }`}
              />
            ))}
          </div>

          {/* BPM Slider */}
          <div className="space-y-1">
            <input
              type="range"
              min={40}
              max={200}
              value={bpm}
              onChange={(e) => onChangeBpm(Number(e.target.value))}
              className="studio-slider w-full"
            />
            <div className="flex justify-between text-[10px] font-mono text-zinc-500">
              <span>40</span>
              <span>原曲基準 BPM：{bpm}</span>
              <span>200</span>
            </div>
          </div>

          {/* Time signature & Subdivision */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">拍號</span>
              <div className="flex gap-1">
                {[4, 3, 6].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBeatsPerBar(b)}
                    className={`flex-1 rounded py-1 font-mono text-[11px] cursor-pointer ${
                      beatsPerBar === b
                        ? 'bg-zinc-200 text-zinc-950 font-bold'
                        : 'bg-zinc-950 border border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {b === 6 ? '6/8' : `${b}/4`}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">細分音符</span>
              <div className="flex gap-1">
                {(
                  [
                    { v: 1, l: '1/4' },
                    { v: 2, l: '1/8' },
                    { v: 4, l: '1/16' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.v}
                    type="button"
                    onClick={() => setSubdivision(sub.v)}
                    className={`flex-1 rounded py-1 font-mono text-[11px] cursor-pointer ${
                      subdivision === sub.v
                        ? 'bg-amber-500 text-zinc-950 font-bold'
                        : 'bg-zinc-950 border border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {sub.l}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={syncWithVideo}
              onChange={(e) => setSyncWithVideo(e.target.checked)}
              className="accent-amber-500"
            />
            連動 YouTube 影片降速比例
          </label>
        </div>
      )}

      {/* TAB 3: SAVED SONGS & PRACTICE NOTES */}
      {tab === 'notes' && (
        <div className="p-4 space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-300">
              本曲練琴筆記 / TAB 速記
            </label>
            <textarea
              rows={5}
              value={songNotes}
              onChange={(e) => onChangeNotes(e.target.value)}
              placeholder="記錄這首歌的和弦進行（如 Am - F - C - G）、卡關把位、推弦音準或自己整理的 6 線譜片段..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none resize-none"
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-zinc-800">
            <div className="text-xs font-semibold text-zinc-300">
              最近練過的 YouTube 曲目（自動儲存調性與 A-B 段落）
            </div>
            {savedSongs.length === 0 ? (
              <p className="text-[11px] text-zinc-500">
                貼上 YouTube 連結後，歌曲與你存好的 A-B 循環段落會自動保留在這裡。
              </p>
            ) : (
              <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                {savedSongs.map((s) => (
                  <div
                    key={s.videoId}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      activeVideoId === s.videoId
                        ? 'border-amber-500/50 bg-amber-500/10'
                        : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSavedSong(s)}
                      className="flex-1 truncate text-left cursor-pointer"
                    >
                      <div className="truncate font-medium text-zinc-200">
                        {s.title || s.videoId}
                      </div>
                      <div className="text-[10px] text-zinc-500 font-mono">
                        Key: {s.key} · {s.bpm} BPM · {s.sections.length} 個段落
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedSong(s.videoId)}
                      className="text-zinc-600 hover:text-rose-400 cursor-pointer"
                      title="移除紀錄"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
