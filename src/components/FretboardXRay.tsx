import { useMemo, useState } from 'react';
import {
  Eye,
  GitBranch,
  Flame,
  Sparkles,
  Volume2,
  Compass,
  Info,
} from 'lucide-react';
import type {
  DetectedPitch,
  FretboardDisplayMode,
  FretboardScope,
  MasteryMap,
  NoteName,
  ScaleId,
  TuningId,
} from '../types/guitar';
import {
  NOTES,
  NOTE_ENHARMONIC,
  SCALES,
  TUNINGS,
  findOctaveLinks,
  getAllPositionsOfNote,
  getDiatonicChords,
  getFretPosition,
  getIntervalMeta,
  getScopeFretWindow,
  isNoteInScale,
  stringIndexToNumber,
  type FretPosition,
} from '../utils/musicTheory';
import { playGuitarNote } from '../audio/guitarSynth';

interface FretboardXRayProps {
  songKey: NoteName;
  scaleId: ScaleId;
  tuningId: TuningId;
  onChangeKey: (key: NoteName) => void;
  onChangeScale: (scale: ScaleId) => void;
  onChangeTuning: (tuning: TuningId) => void;
  livePitch: DetectedPitch | null;
  lastPitch: DetectedPitch | null;
  isListening: boolean;
  masteryMap: MasteryMap;
}

const FRET_COUNT = 15;
const INLAY_FRETS = new Set([3, 5, 7, 9, 15]);
const SCOPE_OPTIONS: Array<{ id: FretboardScope; label: string }> = [
  { id: 'full', label: '全指板 (0–15)' },
  { id: 'box-1', label: 'Box 1' },
  { id: 'box-2', label: 'Box 2' },
  { id: 'box-3', label: 'Box 3' },
  { id: 'box-4', label: 'Box 4' },
  { id: 'box-5', label: 'Box 5' },
  { id: 'strings-56', label: '5–6 弦根音' },
  { id: 'strings-34', label: '3–4 弦中音' },
  { id: 'strings-12', label: '1–2 弦高音' },
];

export function FretboardXRay({
  songKey,
  scaleId,
  tuningId,
  onChangeKey,
  onChangeScale,
  onChangeTuning,
  livePitch,
  lastPitch,
  isListening,
  masteryMap,
}: FretboardXRayProps) {
  const [displayMode, setDisplayMode] = useState<FretboardDisplayMode>('both');
  const [scope, setScope] = useState<FretboardScope>('full');
  const [selectedChordId, setSelectedChordId] = useState<string | null>(null);
  const [showOctaveLinks, setShowOctaveLinks] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [inspectedPos, setInspectedPos] = useState<FretPosition | null>(() =>
    getFretPosition(tuningId, 5, 5)
  );

  const diatonicChords = useMemo(
    () => getDiatonicChords(songKey, scaleId),
    [songKey, scaleId]
  );

  const activeChord = useMemo(
    () => diatonicChords.find((c) => c.id === selectedChordId) ?? null,
    [diatonicChords, selectedChordId]
  );

  const scopeWindow = useMemo(
    () => getScopeFretWindow(songKey, scaleId, tuningId, scope),
    [songKey, scaleId, tuningId, scope]
  );

  // Determine the "hero" note currently being inspected (live guitar takes priority!)
  const activeDetected = livePitch ?? (isListening ? lastPitch : null);
  const heroNoteName: NoteName =
    activeDetected?.noteName ?? inspectedPos?.noteName ?? songKey;
  const heroOctave: number =
    activeDetected?.octave ?? inspectedPos?.octave ?? 3;
  const heroMidi: number | null =
    activeDetected?.midi ?? inspectedPos?.midi ?? null;

  const heroInterval = useMemo(
    () => getIntervalMeta(songKey, heroNoteName),
    [songKey, heroNoteName]
  );
  const heroInScale = useMemo(
    () => isNoteInScale(songKey, scaleId, heroNoteName),
    [songKey, scaleId, heroNoteName]
  );
  const heroChordDegree = activeChord
    ? activeChord.intervalsFromChordRoot[heroNoteName] ?? null
    : null;

  // All positions matching the hero note (exact MIDI vs same note name across octaves)
  const heroPositions = useMemo(
    () => getAllPositionsOfNote(tuningId, heroNoteName, FRET_COUNT),
    [tuningId, heroNoteName]
  );

  // Anchor position for CAGED octave links
  const octaveAnchor = useMemo(() => {
    if (activeDetected) {
      // Prefer the exact MIDI match closest to middle of neck (frets 3..12)
      const exact = heroPositions.filter((p) => p.midi === activeDetected.midi);
      if (exact.length > 0) {
        return exact.sort(
          (a, b) => Math.abs(a.fret - 7) - Math.abs(b.fret - 7)
        )[0];
      }
    }
    return inspectedPos;
  }, [activeDetected, heroPositions, inspectedPos]);

  const octaveLinks = useMemo(() => {
    if (!showOctaveLinks || !octaveAnchor) return [];
    return findOctaveLinks(tuningId, octaveAnchor, FRET_COUNT);
  }, [showOctaveLinks, octaveAnchor, tuningId]);

  const handleFretClick = (stringIndex: number, fret: number) => {
    const pos = getFretPosition(tuningId, stringIndex, fret);
    setInspectedPos(pos);
    playGuitarNote(pos.midi);
  };

  // Compute SVG coordinates for octave lines (percentage-based viewBox 0..1600 x 0..240)
  const getCellCenter = (stringIndex: number, fret: number) => {
    // 16 columns (fret 0..15)
    const x = ((fret + 0.5) / (FRET_COUNT + 1)) * 1600;
    const y = ((stringIndex + 0.5) / 6) * 240;
    return { x, y };
  };

  return (
    <div className="space-y-3">
      {/* HERO HUD: "你正在彈什麼？" Live X-Ray Readout */}
      <div className="rounded-xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-950 p-4 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          {/* Note & Interval Giant Badge */}
          <div className="flex items-center gap-3.5 shrink-0">
            <div
              className={`relative flex h-16 w-16 flex-col items-center justify-center rounded-2xl border-2 font-mono shadow-inner transition-all ${
                livePitch
                  ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200 shadow-emerald-500/20'
                  : heroInterval.semitones === 0
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-700 bg-zinc-950 text-zinc-100'
              }`}
            >
              <span className="text-2xl font-bold leading-none">
                {heroNoteName}
              </span>
              <span className="text-[11px] text-zinc-400 mt-0.5">
                {NOTE_ENHARMONIC[heroNoteName]
                  ? `${NOTE_ENHARMONIC[heroNoteName]} · Oct ${heroOctave}`
                  : `Oct ${heroOctave}`}
              </span>
              {livePitch && (
                <span className="absolute -top-2 -right-2 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-zinc-950">
                  LIVE
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-zinc-400">
                  {livePitch
                    ? '即時偵測你正在彈：'
                    : isListening && lastPitch
                      ? '剛才彈奏的音：'
                      : '指板檢視中（點任意格聽音）：'}
                </span>
                {heroInterval.semitones === 0 && (
                  <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                    ★ 調性根音 Root
                  </span>
                )}
                {heroChordDegree && activeChord && (
                  <span className="rounded-full bg-cyan-500/20 border border-cyan-500/40 px-2 py-0.5 text-[11px] font-semibold text-cyan-300">
                    ◆ {activeChord.symbol} 和弦 {heroChordDegree} 音
                  </span>
                )}
                {!heroInScale && (
                  <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
                    ⚡ 調外音（經過／張力）
                  </span>
                )}
                {heroInScale && heroInterval.semitones !== 0 && (
                  <span className="rounded-full bg-indigo-500/20 border border-indigo-500/40 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
                    ✓ {songKey} {SCALES[scaleId].shortName}音階內
                  </span>
                )}
              </div>

              <div className="text-sm sm:text-base font-semibold text-zinc-100">
                在 <span className="text-amber-300">{songKey} {SCALES[scaleId].shortName}</span> 中是：
                <span className="ml-1.5 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-amber-300">
                  {heroInterval.label}
                </span>
                <span className="ml-1.5 text-zinc-200">{heroInterval.zhName}</span>
              </div>

              <p className="text-xs text-zinc-400 leading-relaxed">
                {heroInterval.roleTip}
              </p>
            </div>
          </div>

          {/* Right side: Octave Memory Formula + Exact Locations */}
          <div className="lg:ml-auto lg:max-w-md rounded-lg border border-zinc-800/90 bg-zinc-950/80 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <GitBranch className="h-3.5 w-3.5" />
              <span>指板空間推算（告別從第 0 格慢慢數）</span>
            </div>
            {octaveLinks.length > 0 ? (
              <ul className="space-y-1 text-[11px] text-zinc-300">
                {octaveLinks.slice(0, 2).map((link, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="font-mono text-amber-400 shrink-0">
                      {stringIndexToNumber(link.from.stringIndex)}弦{link.from.fret}格 →{' '}
                      {stringIndexToNumber(link.to.stringIndex)}弦{link.to.fret}格
                    </span>
                    <span className="text-zinc-400">{link.ruleLabel}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-zinc-400">
                點擊指板任意格子或開啟「八度連線」，立即顯示 CAGED 八度幾何捷徑。
              </p>
            )}
            <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-zinc-800/80">
              <span className="text-[10px] text-zinc-500 mr-1">
                相同音高({heroNoteName}{heroOctave})位置：
              </span>
              {heroPositions
                .filter((p) => (heroMidi !== null ? p.midi === heroMidi : true))
                .slice(0, 5)
                .map((p) => (
                  <button
                    key={`${p.stringIndex}-${p.fret}`}
                    type="button"
                    onClick={() => handleFretClick(p.stringIndex, p.fret)}
                    className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 hover:bg-amber-500/20 hover:text-amber-300 cursor-pointer"
                  >
                    {stringIndexToNumber(p.stringIndex)}弦{p.fret}格
                  </button>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* Controls Toolbar */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Key selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-400">調性</span>
            <select
              value={songKey}
              onChange={(e) => {
                onChangeKey(e.target.value as NoteName);
                setSelectedChordId(null);
              }}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-mono font-bold text-amber-300 focus:border-amber-500 focus:outline-none"
            >
              {NOTES.map((n) => (
                <option key={n} value={n}>
                  {n} {NOTE_ENHARMONIC[n] ? `(${NOTE_ENHARMONIC[n]})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Scale selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-400">音階</span>
            <select
              value={scaleId}
              onChange={(e) => {
                onChangeScale(e.target.value as ScaleId);
                setSelectedChordId(null);
              }}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
            >
              {Object.values(SCALES).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Tuning selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-400">調弦</span>
            <select
              value={tuningId}
              onChange={(e) => onChangeTuning(e.target.value as TuningId)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-300 focus:border-amber-500 focus:outline-none"
            >
              {Object.values(TUNINGS).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.shortLabel}
                </option>
              ))}
            </select>
          </div>

          {/* Display Mode: Note / Interval / Both */}
          <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 ml-auto">
            <Eye className="ml-1.5 h-3.5 w-3.5 text-zinc-500" />
            {(
              [
                { id: 'both', label: '音名+級數' },
                { id: 'note', label: '只看音名' },
                { id: 'interval', label: '只看級數' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setDisplayMode(m.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  displayMode === m.id
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Visual overlays */}
          <button
            type="button"
            onClick={() => setShowOctaveLinks((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
              showOctaveLinks
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <GitBranch className="h-3 w-3" />
            八度連線
          </button>

          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
              showHeatmap
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
            }`}
            title="疊加特訓熟練度熱力圖，顯示你最不熟的格子"
          >
            <Flame className="h-3 w-3" />
            弱點熱圖
          </button>
        </div>

        {/* Row 2: Scope filter + Chord Tone Spotlight */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
          {/* Position / Box scope */}
          <div className="flex flex-wrap items-center gap-1">
            <Compass className="h-3.5 w-3.5 text-zinc-500 mr-0.5" />
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScope(opt.id)}
                className={`rounded-md px-2 py-0.5 text-[11px] transition cursor-pointer ${
                  scope === opt.id
                    ? 'bg-zinc-100 text-zinc-950 font-semibold'
                    : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Chord Tone Spotlight */}
          <div className="flex flex-wrap items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400 mr-0.5" />
            <span className="text-[11px] text-zinc-400 mr-1">和弦目標音：</span>
            <button
              type="button"
              onClick={() => setSelectedChordId(null)}
              className={`rounded-md px-2 py-0.5 text-[11px] transition cursor-pointer ${
                selectedChordId === null
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/50 font-semibold'
                  : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
              }`}
            >
              全部音階
            </button>
            {diatonicChords.map((chord) => (
              <button
                key={chord.id}
                type="button"
                onClick={() =>
                  setSelectedChordId((prev) =>
                    prev === chord.id ? null : chord.id
                  )
                }
                className={`rounded-md px-2 py-0.5 text-[11px] font-mono transition cursor-pointer ${
                  selectedChordId === chord.id
                    ? 'bg-cyan-500 text-zinc-950 font-bold shadow-sm shadow-cyan-500/30'
                    : 'bg-zinc-950 text-zinc-300 hover:border-cyan-500/40 border border-zinc-800'
                }`}
                title={`聚光燈標出 ${chord.symbol} 的組成音：${chord.tones.join(' - ')}`}
              >
                {chord.symbol}{' '}
                <span className="opacity-65 text-[10px]">({chord.roman})</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* INTERACTIVE 15-FRET ELECTRIC GUITAR NECK */}
      <div className="rounded-xl border border-zinc-800 bg-[#141210] p-3 sm:p-4 shadow-xl overflow-x-auto">
        <div className="min-w-[820px]">
          <div className="relative select-none">
            {/* Fretboard Wood & Frets Grid */}
            <div className="relative grid grid-cols-16 rounded-lg border border-zinc-800 bg-gradient-to-b from-[#1e1915] via-[#1a1511] to-[#14100d] overflow-hidden">
              {/* SVG Overlay for CAGED Octave Connecting Lines */}
              {showOctaveLinks && octaveLinks.length > 0 && (
                <svg
                  viewBox="0 0 1600 240"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full z-10"
                >
                  {octaveLinks.map((link, i) => {
                    const p1 = getCellCenter(link.from.stringIndex, link.from.fret);
                    const p2 = getCellCenter(link.to.stringIndex, link.to.fret);
                    return (
                      <line
                        key={i}
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="#fbbf24"
                        strokeWidth="3.5"
                        strokeDasharray="8 6"
                        strokeOpacity="0.85"
                      />
                    );
                  })}
                </svg>
              )}

              {/* 6 Strings × 16 Frets (0..15) */}
              {Array.from({ length: 6 }, (_, stringIndex) => {
                const stringThickness = 1 + stringIndex * 0.45;
                const openPos = getFretPosition(tuningId, stringIndex, 0);

                return Array.from({ length: FRET_COUNT + 1 }, (_, fret) => {
                  const pos = getFretPosition(tuningId, stringIndex, fret);
                  const inScale = isNoteInScale(songKey, scaleId, pos.noteName);
                  const interval = getIntervalMeta(songKey, pos.noteName);
                  const isRoot = interval.semitones === 0;
                  const isChordTone = activeChord
                    ? activeChord.tones.includes(pos.noteName)
                    : false;
                  const chordToneDeg = activeChord
                    ? activeChord.intervalsFromChordRoot[pos.noteName]
                    : undefined;

                  const inScope =
                    fret >= scopeWindow.minFret &&
                    fret <= scopeWindow.maxFret &&
                    scopeWindow.allowedStrings.includes(stringIndex);

                  const isLiveExact =
                    livePitch !== null && pos.midi === livePitch.midi;
                  const isLiveOctaveTwin =
                    livePitch !== null &&
                    !isLiveExact &&
                    pos.noteName === livePitch.noteName;
                  const isInspectedExact =
                    !livePitch &&
                    inspectedPos?.stringIndex === stringIndex &&
                    inspectedPos?.fret === fret;
                  const isInspectedSameNote =
                    !livePitch &&
                    inspectedPos?.noteName === pos.noteName &&
                    !isInspectedExact;

                  const masteryRec = masteryMap[`${stringIndex}-${fret}`];
                  let heatmapBg = '';
                  if (showHeatmap && masteryRec && masteryRec.attempts > 0) {
                    const acc = masteryRec.hits / masteryRec.attempts;
                    heatmapBg =
                      acc >= 0.85
                        ? 'bg-emerald-500/20'
                        : acc >= 0.55
                          ? 'bg-amber-500/20'
                          : 'bg-rose-500/30';
                  }

                  const showDot =
                    inScale ||
                    isChordTone ||
                    isLiveExact ||
                    isInspectedExact;

                  // Determine badge colors
                  let dotClasses =
                    'bg-zinc-800/90 text-zinc-200 border border-zinc-600/80';
                  if (isLiveExact) {
                    dotClasses =
                      'bg-emerald-400 text-zinc-950 border-2 border-white shadow-lg shadow-emerald-400/60 scale-115 ring-4 ring-emerald-400/30';
                  } else if (isLiveOctaveTwin) {
                    dotClasses =
                      'bg-emerald-500/30 text-emerald-200 border-2 border-emerald-400';
                  } else if (isChordTone && activeChord) {
                    dotClasses =
                      chordToneDeg === '1'
                        ? 'bg-cyan-400 text-zinc-950 border-2 border-white shadow-md shadow-cyan-400/40 font-bold'
                        : 'bg-cyan-500/25 text-cyan-200 border-2 border-cyan-400 font-semibold';
                  } else if (isRoot) {
                    dotClasses =
                      'bg-amber-500 text-zinc-950 border border-amber-200 shadow-md shadow-amber-500/30 font-bold';
                  } else if (interval.label === 'b5') {
                    dotClasses =
                      'bg-purple-500/80 text-white border border-purple-300';
                  } else if (inScale) {
                    dotClasses =
                      'bg-indigo-500/75 text-white border border-indigo-300/60';
                  } else if (isInspectedExact) {
                    dotClasses =
                      'bg-rose-500/80 text-white border border-rose-200';
                  }

                  const dimmed =
                    !inScope && !isLiveExact && !isInspectedExact;

                  // Fret marker dots on string 2/3 boundary
                  const showSingleInlay =
                    stringIndex === 2 && INLAY_FRETS.has(fret);
                  const showDoubleInlay =
                    (stringIndex === 1 || stringIndex === 4) && fret === 12;

                  return (
                    <button
                      key={`${stringIndex}-${fret}`}
                      type="button"
                      onClick={() => handleFretClick(stringIndex, fret)}
                      className={`group relative flex h-10 items-center justify-center transition cursor-pointer ${
                        fret === 0
                          ? 'bg-zinc-950/90 border-r-[4px] border-r-zinc-300'
                          : 'border-r border-r-zinc-600/50 hover:bg-white/5'
                      } ${heatmapBg}`}
                      title={`${stringIndexToNumber(stringIndex)}弦 ${fret}格 · ${pos.noteName}${pos.octave} (${interval.label} ${interval.zhName})`}
                    >
                      {/* Fretboard inlay dot */}
                      {showSingleInlay && (
                        <span className="pointer-events-none absolute -bottom-1.5 h-2.5 w-2.5 rounded-full bg-zinc-500/30 z-0" />
                      )}
                      {showDoubleInlay && (
                        <span className="pointer-events-none absolute h-2.5 w-2.5 rounded-full bg-zinc-400/35 z-0" />
                      )}

                      {/* Guitar string metallic wire */}
                      <span
                        className="pointer-events-none absolute inset-x-0 z-0"
                        style={{
                          height: `${stringThickness}px`,
                          background:
                            stringIndex >= 3
                              ? 'linear-gradient(90deg, #a1a1aa, #d4d4d8, #71717a)'
                              : 'linear-gradient(90deg, #d4d4d8, #f4f4f5, #a1a1aa)',
                          opacity: 0.65,
                        }}
                      />

                      {/* Open string label on fret 0 when not showing a scale dot */}
                      {fret === 0 && !showDot && (
                        <span className="relative z-10 rounded bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                          {openPos.noteName}
                        </span>
                      )}

                      {/* Note / Interval Dot */}
                      {showDot && (
                        <span
                          className={`relative z-20 flex flex-col items-center justify-center rounded-full leading-none transition-all ${
                            displayMode === 'both'
                              ? 'h-8 w-8'
                              : 'h-7 w-7'
                          } ${dotClasses} ${
                            isInspectedExact ? 'ring-2 ring-white scale-110' : ''
                          } ${
                            isInspectedSameNote && showOctaveLinks
                              ? 'ring-2 ring-amber-300/80'
                              : ''
                          } ${dimmed ? 'opacity-20 scale-90' : 'opacity-100'}`}
                        >
                          {displayMode === 'both' && (
                            <>
                              <span className="font-mono text-[10px] font-bold">
                                {pos.noteName}
                              </span>
                              <span className="font-mono text-[8px] opacity-85">
                                {activeChord && chordToneDeg
                                  ? `C${chordToneDeg}`
                                  : interval.label}
                              </span>
                            </>
                          )}
                          {displayMode === 'note' && (
                            <span className="font-mono text-[11px] font-bold">
                              {pos.noteName}
                            </span>
                          )}
                          {displayMode === 'interval' && (
                            <span className="font-mono text-[11px] font-bold">
                              {activeChord && chordToneDeg
                                ? chordToneDeg
                                : interval.label}
                            </span>
                          )}
                        </span>
                      )}

                      {/* Hover ghost note hint for non-scale frets so you can explore ANY fret */}
                      {!showDot && fret > 0 && (
                        <span className="relative z-20 hidden group-hover:flex h-6 w-6 items-center justify-center rounded-full bg-zinc-800/90 border border-zinc-600 font-mono text-[9px] text-zinc-300">
                          {pos.noteName}
                        </span>
                      )}
                    </button>
                  );
                });
              })}
            </div>

            {/* Fret Numbers Footer */}
            <div className="mt-1.5 grid grid-cols-16 text-center font-mono text-[11px] text-zinc-500">
              {Array.from({ length: FRET_COUNT + 1 }, (_, fret) => (
                <div
                  key={fret}
                  className={
                    INLAY_FRETS.has(fret) || fret === 12
                      ? 'font-bold text-amber-400/90'
                      : ''
                  }
                >
                  {fret === 0 ? '空弦' : fret}
                </div>
              ))}
            </div>
          </div>

          {/* Legend */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2.5 text-[11px] text-zinc-400">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                根音 (R)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
                音階內音
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
                和弦目標音 (1-3-5)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                你剛彈的即時音高
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-4 border-t-2 border-dashed border-amber-400" />
                八度幾何捷徑
              </span>
            </div>
            <div className="flex items-center gap-1 text-zinc-500">
              <Volume2 className="h-3.5 w-3.5" />
              <span>點任意琴格可試聽音高與查看樂理角色</span>
            </div>
          </div>
        </div>
      </div>

      {/* Mini Learning Tip Banner */}
      <div className="flex items-start gap-2 rounded-lg border border-zinc-800/70 bg-zinc-900/40 px-3 py-2 text-[11px] text-zinc-400">
        <Info className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
        <span>
          <strong className="text-zinc-200">記指板黃金法則：</strong>
          先把 <span className="text-amber-300">5–6 弦（0–12 格）</span> 的自然音背熟，再用上方的
          <span className="text-amber-300">「八度連線」</span>（6→4 弦與 5→3 弦右移 2 格；4→2 弦與 3→1 弦右移 3 格），全指板 6 條弦 1 秒就能全部推算出來！切到「只看級數」跟伴奏彈，最能治好「只會背格子不知自己在彈什麼」。
        </span>
      </div>
    </div>
  );
}
