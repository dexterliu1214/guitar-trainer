import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Target,
  GitBranch,
  Music2,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Mic,
  MousePointerClick,
  Flame,
  Trophy,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import type {
  DetectedPitch,
  DrillMode,
  MasteryMap,
  NoteName,
  ScaleId,
  TuningId,
} from '../types/guitar';
import {
  NATURAL_NOTES,
  NOTES,
  SCALES,
  TUNINGS,
  getFretPosition,
  getIntervalMeta,
  indexToNote,
  midiToOctave,
  noteToIndex,
  stringIndexToNumber,
  type FretPosition,
} from '../utils/musicTheory';
import { playGuitarNote, playSuccessChime } from '../audio/guitarSynth';

interface FretboardDrillPanelProps {
  songKey: NoteName;
  scaleId: ScaleId;
  tuningId: TuningId;
  livePitch: DetectedPitch | null;
  isListening: boolean;
  masteryMap: MasteryMap;
  onRecordAttempt: (
    stringIndex: number,
    fret: number,
    hit: boolean,
    elapsedMs: number
  ) => void;
  onResetMastery: () => void;
}

type StringPool = '56' | '34' | '12' | 'all';
type OverlapGuardMode = 'strict-octave' | 'unique-position' | 'open-string-anchor';

interface DrillQuestion {
  mode: DrillMode;
  targetStringIndex: number;
  targetFret: number;
  targetNote: NoteName;
  targetMidi: number;
  targetOctave: number;
  openStringMidi: number;
  openStringNote: NoteName;
  openStringOctave: number;
  hasSamePitchElsewhere: boolean;
  anchorPos?: FretPosition;
  intervalLabel?: string;
  intervalZh?: string;
  hintText: string;
  startedAt: number;
}

const MAX_DRILL_FRET = 12;

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Checks whether the exact same MIDI pitch exists on another string within frets 0..15.
 */
function hasUnisonOnOtherString(
  tuningId: TuningId,
  stringIndex: number,
  midi: number
): boolean {
  const openMidis = TUNINGS[tuningId].openMidi;
  for (let s = 0; s < 6; s++) {
    if (s === stringIndex) continue;
    const fret = midi - openMidis[s];
    if (fret >= 0 && fret <= 15) return true;
  }
  return false;
}

function generateQuestion(
  mode: DrillMode,
  stringPool: StringPool,
  naturalOnly: boolean,
  guardMode: OverlapGuardMode,
  songKey: NoteName,
  scaleId: ScaleId,
  tuningId: TuningId
): DrillQuestion {
  const poolStrings =
    stringPool === '56'
      ? [4, 5]
      : stringPool === '34'
        ? [2, 3]
        : stringPool === '12'
          ? [0, 1]
          : [0, 1, 2, 3, 4, 5];

  const makeBase = (s: number, f: number) => {
    const pos = getFretPosition(tuningId, s, f);
    const openPos = getFretPosition(tuningId, s, 0);
    return {
      targetStringIndex: s,
      targetFret: f,
      targetNote: pos.noteName,
      targetMidi: pos.midi,
      targetOctave: pos.octave,
      openStringMidi: openPos.midi,
      openStringNote: openPos.noteName,
      openStringOctave: openPos.octave,
      hasSamePitchElsewhere: hasUnisonOnOtherString(tuningId, s, pos.midi),
    };
  };

  if (mode === 'find-note') {
    const allowedNotes = naturalOnly ? NATURAL_NOTES : NOTES;
    const candidates: Array<{ s: number; f: number }> = [];

    for (const s of poolStrings) {
      // In unique-position mode, only frets whose exact MIDI cannot be played on any other string!
      // (Frets 1..4 on strings 2..6, and frets 1..12 on string 1 — mathematically zero cross-string unison!)
      const maxF = guardMode === 'unique-position' && s > 0 ? 4 : MAX_DRILL_FRET;
      for (let f = 1; f <= maxF; f++) {
        const pos = getFretPosition(tuningId, s, f);
        if (!allowedNotes.includes(pos.noteName)) continue;
        if (
          guardMode === 'unique-position' &&
          hasUnisonOnOtherString(tuningId, s, pos.midi)
        ) {
          continue;
        }
        candidates.push({ s, f });
      }
    }

    // Fallback if a custom tuning/filter produces empty candidates
    const chosen =
      candidates.length > 0
        ? pickRandom(candidates)
        : { s: pickRandom(poolStrings), f: Math.floor(Math.random() * 4) + 1 };

    const base = makeBase(chosen.s, chosen.f);
    return {
      mode,
      ...base,
      hintText: `第 ${stringIndexToNumber(base.targetStringIndex)} 弦空弦是 ${base.openStringNote}${base.openStringOctave}，目標音為 ${base.targetNote}${base.targetOctave}（1–${guardMode === 'unique-position' && base.targetStringIndex > 0 ? 4 : MAX_DRILL_FRET} 格）`,
      startedAt: Date.now(),
    };
  }

  if (mode === 'octave-jump') {
    const pairs: Array<[number, number, number]> = [
      [5, 3, 2],
      [4, 2, 2],
      [3, 1, 3],
      [2, 0, 3],
    ];
    const [fromStr, toStr, offset] = pickRandom(pairs);
    const fromFret = Math.floor(Math.random() * 9) + 1;
    const toFret = fromFret + offset;
    const anchorPos = getFretPosition(tuningId, fromStr, fromFret);
    const base = makeBase(toStr, toFret);

    return {
      mode,
      ...base,
      anchorPos,
      hintText:
        offset === 2
          ? '口訣：跳 2 弦、右移 2 格（未跨 B 弦）'
          : '口訣：跨過第 2 弦（B 弦補償），跳 2 弦、右移 3 格！',
      startedAt: Date.now(),
    };
  }

  // mode === 'interval-target'
  const scaleIntervals = SCALES[scaleId].intervals;
  const rootIdx = noteToIndex(songKey);
  const candidates: Array<{ s: number; f: number; semi: number }> = [];

  for (const s of poolStrings) {
    const maxF = guardMode === 'unique-position' && s > 0 ? 4 : MAX_DRILL_FRET;
    for (let f = 1; f <= maxF; f++) {
      const pos = getFretPosition(tuningId, s, f);
      const semi = (noteToIndex(pos.noteName) - rootIdx + 12) % 12;
      if (!scaleIntervals.includes(semi)) continue;
      if (
        guardMode === 'unique-position' &&
        hasUnisonOnOtherString(tuningId, s, pos.midi)
      ) {
        continue;
      }
      candidates.push({ s, f, semi });
    }
  }

  const chosen =
    candidates.length > 0
      ? pickRandom(candidates)
      : { s: pickRandom(poolStrings), f: 1, semi: 0 };

  const base = makeBase(chosen.s, chosen.f);
  const meta = getIntervalMeta(songKey, indexToNote(rootIdx + chosen.semi));

  return {
    mode,
    ...base,
    intervalLabel: meta.label,
    intervalZh: meta.zhName,
    hintText: `${songKey} ${SCALES[scaleId].shortName} 的 ${meta.label}（${meta.zhName}）是 ${base.targetNote}${base.targetOctave} — ${meta.roleTip}`,
    startedAt: Date.now(),
  };
}

export function FretboardDrillPanel({
  songKey,
  scaleId,
  tuningId,
  livePitch,
  isListening,
  masteryMap,
  onRecordAttempt,
  onResetMastery,
}: FretboardDrillPanelProps) {
  const [drillMode, setDrillMode] = useState<DrillMode>('find-note');
  const [stringPool, setStringPool] = useState<StringPool>('56');
  const [naturalOnly, setNaturalOnly] = useState(true);
  const [guardMode, setGuardMode] =
    useState<OverlapGuardMode>('strict-octave');
  const [showHint, setShowHint] = useState(false);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  // Two-step anchor state for 'open-string-anchor' mode
  const [openAnchorVerified, setOpenAnchorVerified] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'correct' | 'wrong';
    message: string;
    revealFret?: { s: number; f: number };
  } | null>(null);

  const [question, setQuestion] = useState<DrillQuestion>(() =>
    generateQuestion(
      'find-note',
      '56',
      true,
      'strict-octave',
      songKey,
      scaleId,
      tuningId
    )
  );

  const lockUntilRef = useRef(0);
  const holdMatchStartRef = useRef<number | null>(null);
  const openHoldStartRef = useRef<number | null>(null);

  const needsOpenAnchor =
    isListening &&
    guardMode === 'open-string-anchor' &&
    question.mode !== 'octave-jump';

  const nextQuestion = useCallback(
    (
      nextMode = drillMode,
      nextPool = stringPool,
      nextNatural = naturalOnly,
      nextGuard = guardMode
    ) => {
      setFeedback(null);
      setShowHint(false);
      setOpenAnchorVerified(false);
      holdMatchStartRef.current = null;
      openHoldStartRef.current = null;
      setQuestion(
        generateQuestion(
          nextMode,
          nextPool,
          nextNatural,
          nextGuard,
          songKey,
          scaleId,
          tuningId
        )
      );
    },
    [drillMode, stringPool, naturalOnly, guardMode, songKey, scaleId, tuningId]
  );

  useEffect(() => {
    nextQuestion();
  }, [songKey, scaleId, tuningId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCorrect = useCallback(
    (s: number, f: number, source: 'guitar' | 'click') => {
      const elapsed = Date.now() - question.startedAt;
      onRecordAttempt(s, f, true, elapsed);
      playSuccessChime();
      setStreak((prev) => {
        const next = prev + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
      setFeedback({
        type: 'correct',
        message: `${source === 'guitar' ? '真吉他辨識正確！' : '答對！'} ${stringIndexToNumber(s)}弦 ${f}格 = ${question.targetNote}${question.targetOctave}（${(elapsed / 1000).toFixed(1)} 秒）`,
        revealFret: { s, f },
      });
      lockUntilRef.current = Date.now() + 950;
      window.setTimeout(() => {
        nextQuestion();
      }, 850);
    },
    [question, onRecordAttempt, nextQuestion]
  );

  // Detect wrong-octave play in real time so players immediately know WHY it didn't pass!
  const wrongOctaveWarning = useMemo(() => {
    if (!isListening || !livePitch) return null;
    if (needsOpenAnchor && !openAnchorVerified) return null;
    if (
      livePitch.noteName === question.targetNote &&
      livePitch.midi !== question.targetMidi
    ) {
      const diffOct = livePitch.octave - question.targetOctave;
      return `聽到 ${livePitch.noteName}${livePitch.octave}（音名對了，但${diffOct > 0 ? `高了 ${diffOct} 個八度` : `低了 ${Math.abs(diffOct)} 個八度`}！第 ${stringIndexToNumber(question.targetStringIndex)} 弦目標是 ${question.targetNote}${question.targetOctave}）`;
    }
    return null;
  }, [
    isListening,
    livePitch,
    needsOpenAnchor,
    openAnchorVerified,
    question,
  ]);

  // Real-guitar audio interface STRICT MIDI detection (+ optional 2-step open string anchor!)
  useEffect(() => {
    if (!isListening || !livePitch) {
      holdMatchStartRef.current = null;
      openHoldStartRef.current = null;
      return;
    }
    if (Date.now() < lockUntilRef.current) return;

    // Step 1 in open-string-anchor mode: verify target open string first!
    if (needsOpenAnchor && !openAnchorVerified) {
      if (livePitch.midi === question.openStringMidi) {
        if (openHoldStartRef.current === null) {
          openHoldStartRef.current = Date.now();
        } else if (Date.now() - openHoldStartRef.current >= 120) {
          setOpenAnchorVerified(true);
          openHoldStartRef.current = null;
          holdMatchStartRef.current = null;
          // Brief 220ms buffer before listening for step 2
          lockUntilRef.current = Date.now() + 220;
        }
      } else {
        openHoldStartRef.current = null;
      }
      return;
    }

    // Strict exact-MIDI matching across ALL drill modes (catches wrong-octave notes 100%!)
    const matchesExactMidi = livePitch.midi === question.targetMidi;

    if (matchesExactMidi) {
      if (holdMatchStartRef.current === null) {
        holdMatchStartRef.current = Date.now();
      } else if (Date.now() - holdMatchStartRef.current >= 140) {
        handleCorrect(question.targetStringIndex, question.targetFret, 'guitar');
      }
    } else {
      holdMatchStartRef.current = null;
    }
  }, [
    isListening,
    livePitch,
    needsOpenAnchor,
    openAnchorVerified,
    question,
    handleCorrect,
  ]);

  const handleFretClick = (stringIndex: number, fret: number) => {
    if (Date.now() < lockUntilRef.current) return;
    const clicked = getFretPosition(tuningId, stringIndex, fret);
    playGuitarNote(clicked.midi, 0.7);

    // Allow clicking open string to advance step 1 if user wants
    if (
      needsOpenAnchor &&
      !openAnchorVerified &&
      stringIndex === question.targetStringIndex &&
      fret === 0
    ) {
      setOpenAnchorVerified(true);
      return;
    }

    const correctString = stringIndex === question.targetStringIndex;
    const correctExactMidi = clicked.midi === question.targetMidi;

    if (correctString && correctExactMidi) {
      handleCorrect(stringIndex, fret, 'click');
    } else {
      const elapsed = Date.now() - question.startedAt;
      onRecordAttempt(
        question.targetStringIndex,
        question.targetFret,
        false,
        elapsed
      );
      setStreak(0);
      setFeedback({
        type: 'wrong',
        message: !correctString
          ? `題目指定第 ${stringIndexToNumber(question.targetStringIndex)} 弦喔！你剛點的是第 ${stringIndexToNumber(stringIndex)} 弦 (${clicked.noteName}${clicked.octave})。`
          : `你點的是 ${clicked.noteName}${clicked.octave}（${stringIndexToNumber(stringIndex)}弦 ${fret}格），目標是 ${question.targetNote}${question.targetOctave}！`,
      });
    }
  };

  const weakestFrets = useMemo(() => {
    return Object.entries(masteryMap)
      .map(([key, rec]) => {
        const [sStr, fStr] = key.split('-');
        const s = Number(sStr);
        const f = Number(fStr);
        const pos = getFretPosition(tuningId, s, f);
        const acc = rec.attempts > 0 ? rec.hits / rec.attempts : 0;
        const avgSec = rec.attempts > 0 ? rec.totalMs / rec.attempts / 1000 : 0;
        return { key, s, f, pos, acc, avgSec, attempts: rec.attempts };
      })
      .filter((item) => item.attempts > 0)
      .sort((a, b) => a.acc - b.acc || b.avgSec - a.avgSec)
      .slice(0, 6);
  }, [masteryMap, tuningId]);

  const totalAttempts = useMemo(
    () => Object.values(masteryMap).reduce((sum, r) => sum + r.attempts, 0),
    [masteryMap]
  );
  const totalHits = useMemo(
    () => Object.values(masteryMap).reduce((sum, r) => sum + r.hits, 0),
    [masteryMap]
  );

  const tuning = TUNINGS[tuningId];
  const displayOctave = midiToOctave(question.targetMidi);

  return (
    <div className="space-y-4">
      {/* Mode, Pool & Anti-Overlap Guard Settings */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'find-note',
                  label: '1. 限時找音',
                  icon: Target,
                  desc: '指定弦找音名，建立反應反射',
                },
                {
                  id: 'octave-jump',
                  label: '2. 八度秒跳',
                  icon: GitBranch,
                  desc: '練 CAGED 跳弦八度，不再從頭數格',
                },
                {
                  id: 'interval-target',
                  label: '3. 級數定位',
                  icon: Music2,
                  desc: '直覺找到 b3、4、5、b7 角色音',
                },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setDrillMode(m.id);
                    nextQuestion(m.id, stringPool, naturalOnly, guardMode);
                  }}
                  title={m.desc}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    drillMode === m.id
                      ? 'bg-amber-500 text-zinc-950 shadow-sm shadow-amber-500/20'
                      : 'bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {drillMode !== 'octave-jump' && (
              <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
                {(
                  [
                    { id: '56', label: '5–6 弦(推薦)' },
                    { id: '34', label: '3–4 弦' },
                    { id: '12', label: '1–2 弦' },
                    { id: 'all', label: '全 6 弦' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setStringPool(p.id);
                      nextQuestion(drillMode, p.id, naturalOnly, guardMode);
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] transition cursor-pointer ${
                      stringPool === p.id
                        ? 'bg-zinc-800 text-amber-300 font-semibold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            {drillMode === 'find-note' && (
              <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={naturalOnly}
                  onChange={(e) => {
                    setNaturalOnly(e.target.checked);
                    nextQuestion(
                      drillMode,
                      stringPool,
                      e.target.checked,
                      guardMode
                    );
                  }}
                  className="accent-amber-500 rounded"
                />
                只練自然音 (CDEFGAB)
              </label>
            )}
          </div>
        </div>

        {/* Row 2: Anti-Overlap / Strict Pitch Guard Mode Selector */}
        {drillMode !== 'octave-jump' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/80 pt-2.5 text-xs">
            <div className="flex items-center gap-1.5 text-zinc-400 shrink-0">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-medium">同音跨弦防護：</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {
                    id: 'strict-octave',
                    label: '嚴格八度（1–12 格）',
                    tip: '比對精準 MIDI 八度，彈錯八度會直接提醒；單音直彈最流暢',
                  },
                  {
                    id: 'unique-position',
                    label: '零重疊把位（唯一音高）',
                    tip: '只出全指板物理上只有唯一一條弦能彈出的格子（如 1–4 格），100% 杜絕跨弦',
                  },
                  {
                    id: 'open-string-anchor',
                    label: '先空弦 → 再目標格（防作弊）',
                    tip: '真吉他作答需先撥目標弦空弦確認位置，再按出目標格，100% 防跨弦並強化相對音感',
                  },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  title={g.tip}
                  onClick={() => {
                    setGuardMode(g.id);
                    nextQuestion(drillMode, stringPool, naturalOnly, g.id);
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    guardMode === g.id
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ACTIVE QUESTION CARD */}
      <div className="rounded-xl border border-zinc-800 bg-gradient-to-br from-zinc-900 to-zinc-950 p-5 shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              {isListening ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-0.5 text-emerald-300 font-medium">
                  <Mic className="h-3 w-3" />
                  真吉他嚴格 MIDI 八度偵測中
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-2.5 py-0.5 text-zinc-300">
                  <MousePointerClick className="h-3 w-3" />
                  點擊下方盲測指板作答（或開啟錄音介面直接彈真吉他！）
                </span>
              )}

              {guardMode === 'unique-position' && drillMode !== 'octave-jump' && (
                <span className="rounded-full bg-cyan-500/15 border border-cyan-500/40 px-2 py-0.5 text-[11px] text-cyan-300">
                  此音高全指板唯一位置 ✓
                </span>
              )}

              {guardMode === 'strict-octave' &&
                question.hasSamePitchElsewhere &&
                drillMode !== 'octave-jump' && (
                  <span
                    className="rounded-full bg-zinc-800/90 border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-400"
                    title="此音高在相鄰弦也可彈出相同八度，請自律按指定弦，或切換到「先空弦→再目標格」模式"
                  >
                    目標音高 {question.targetNote}
                    {displayOctave}（請務必按第{' '}
                    {stringIndexToNumber(question.targetStringIndex)} 弦）
                  </span>
                )}
            </div>

            {question.mode === 'find-note' && (
              <h2 className="text-xl sm:text-2xl font-bold text-zinc-100">
                請在{' '}
                <span className="text-amber-400">
                  第 {stringIndexToNumber(question.targetStringIndex)} 弦
                </span>{' '}
                找出並彈出：
                <span className="ml-2 inline-flex items-baseline gap-1 rounded-xl bg-amber-500 px-3 py-0.5 font-mono text-2xl text-zinc-950">
                  <span>{question.targetNote}</span>
                  <span className="text-sm font-semibold opacity-75">
                    {question.targetOctave}
                  </span>
                </span>
              </h2>
            )}

            {question.mode === 'octave-jump' && question.anchorPos && (
              <h2 className="text-xl sm:text-2xl font-bold text-zinc-100">
                基準音在{' '}
                <span className="text-cyan-400 font-mono">
                  {stringIndexToNumber(question.anchorPos.stringIndex)}弦{' '}
                  {question.anchorPos.fret}格 ({question.anchorPos.noteName}
                  {question.anchorPos.octave})
                </span>
                ，秒找{' '}
                <span className="text-amber-400">
                  第 {stringIndexToNumber(question.targetStringIndex)} 弦
                </span>{' '}
                的高八度（{question.targetNote}
                {question.targetOctave}）！
              </h2>
            )}

            {question.mode === 'interval-target' && (
              <h2 className="text-xl sm:text-2xl font-bold text-zinc-100">
                在{' '}
                <span className="text-cyan-400">
                  {songKey} {SCALES[scaleId].shortName}
                </span>{' '}
                中，請於{' '}
                <span className="text-amber-400">
                  第 {stringIndexToNumber(question.targetStringIndex)} 弦
                </span>{' '}
                彈出：
                <span className="ml-2 inline-flex items-center rounded-xl bg-indigo-500 px-3 py-0.5 font-mono text-xl text-white">
                  {question.intervalLabel}
                </span>
                <span className="ml-2 text-base font-medium text-zinc-300">
                  ({question.intervalZh})
                </span>
              </h2>
            )}

            {/* 2-Step Open String Anchor Progress Bar */}
            {needsOpenAnchor && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    openAnchorVerified
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-500 bg-amber-500/15 text-amber-200 animate-pulse'
                  }`}
                >
                  <span>
                    {openAnchorVerified ? '✓' : '①'} 先撥第{' '}
                    {stringIndexToNumber(question.targetStringIndex)} 弦空弦 (
                    {question.openStringNote}
                    {question.openStringOctave})
                  </span>
                </div>
                <span className="text-zinc-600">→</span>
                <div
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    openAnchorVerified
                      ? 'border-amber-500 bg-amber-500/15 text-amber-200 animate-pulse'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                  }`}
                >
                  <span>
                    ② 按出同弦目標音 {question.targetNote}
                    {question.targetOctave}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="text-xs text-amber-400 hover:underline cursor-pointer"
              >
                {showHint ? '隱藏提示' : '顯示推算提示'}
              </button>
              <button
                type="button"
                onClick={() => nextQuestion()}
                className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                跳過這題 →
              </button>
              {showHint && (
                <span className="text-xs text-zinc-300 bg-zinc-800/80 px-2.5 py-1 rounded-md">
                  💡 {question.hintText}
                </span>
              )}
            </div>
          </div>

          {/* Streak & Live Guitar Pitch Monitor */}
          <div className="flex items-center gap-3 shrink-0">
            {isListening && (
              <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-center min-w-[84px]">
                <div className="text-[10px] text-zinc-500">目前聽到</div>
                <div
                  className={`font-mono text-lg font-bold ${
                    wrongOctaveWarning ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {livePitch ? `${livePitch.noteName}${livePitch.octave}` : '--'}
                </div>
              </div>
            )}
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-center min-w-[78px]">
              <div className="flex items-center justify-center gap-1 text-[10px] text-zinc-400">
                <Flame className="h-3 w-3 text-amber-400" />
                連對
              </div>
              <div className="font-mono text-lg font-bold text-amber-300">
                {streak}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-center min-w-[78px]">
              <div className="flex items-center justify-center gap-1 text-[10px] text-zinc-400">
                <Trophy className="h-3 w-3 text-cyan-400" />
                最高
              </div>
              <div className="font-mono text-lg font-bold text-cyan-300">
                {bestStreak}
              </div>
            </div>
          </div>
        </div>

        {/* Real-time Wrong Octave Warning */}
        {wrongOctaveWarning && !feedback && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>{wrongOctaveWarning}</span>
          </div>
        )}

        {/* Feedback Toast */}
        {feedback && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
              feedback.type === 'correct'
                ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
            }`}
          >
            {feedback.type === 'correct' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>

      {/* BLIND DRILL FRETBOARD (0..12 frets) */}
      <div className="rounded-xl border border-zinc-800 bg-[#141210] p-3.5 overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-13 rounded-lg border border-zinc-800 bg-gradient-to-b from-[#1e1915] to-[#14100d] overflow-hidden select-none">
            {Array.from({ length: 6 }, (_, stringIndex) => {
              const isTargetString =
                question.targetStringIndex === stringIndex;
              const openPos = getFretPosition(tuningId, stringIndex, 0);
              const stringThickness = 1 + stringIndex * 0.45;
              const isUniqueRangeDisabled =
                guardMode === 'unique-position' &&
                drillMode !== 'octave-jump' &&
                stringIndex > 0;

              return Array.from({ length: MAX_DRILL_FRET + 1 }, (_, fret) => {
                const isAnchor =
                  question.anchorPos?.stringIndex === stringIndex &&
                  question.anchorPos?.fret === fret;
                const isRevealedCorrect =
                  feedback?.type === 'correct' &&
                  feedback.revealFret?.s === stringIndex &&
                  feedback.revealFret?.f === fret;

                const rec = masteryMap[`${stringIndex}-${fret}`];
                const acc =
                  rec && rec.attempts > 0 ? rec.hits / rec.attempts : null;
                const dimmedUnique = isUniqueRangeDisabled && fret > 4;

                return (
                  <button
                    key={`${stringIndex}-${fret}`}
                    type="button"
                    onClick={() => handleFretClick(stringIndex, fret)}
                    className={`relative flex h-11 items-center justify-center transition cursor-pointer ${
                      fret === 0
                        ? 'bg-zinc-950 border-r-[4px] border-r-zinc-300'
                        : 'border-r border-r-zinc-700/50 hover:bg-amber-500/10'
                    } ${
                      isTargetString && fret > 0 && !dimmedUnique
                        ? 'bg-amber-500/[0.06]'
                        : ''
                    } ${dimmedUnique ? 'opacity-30' : ''}`}
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 z-0"
                      style={{
                        height: `${stringThickness}px`,
                        background: isTargetString
                          ? 'linear-gradient(90deg, #f59e0b, #fcd34d, #f59e0b)'
                          : 'linear-gradient(90deg, #71717a, #a1a1aa, #52525b)',
                        opacity: isTargetString ? 0.9 : 0.45,
                      }}
                    />

                    {fret === 0 && (
                      <span
                        className={`relative z-10 rounded px-1.5 py-0.5 font-mono text-xs font-bold ${
                          isTargetString
                            ? needsOpenAnchor && !openAnchorVerified
                              ? 'bg-amber-400 text-zinc-950 ring-4 ring-amber-400/35 animate-pulse'
                              : openAnchorVerified
                                ? 'bg-emerald-400 text-zinc-950'
                                : 'bg-amber-500 text-zinc-950'
                            : 'bg-zinc-900 text-zinc-400'
                        }`}
                      >
                        {stringIndexToNumber(stringIndex)}·{openPos.noteName}
                      </span>
                    )}

                    {isAnchor && (
                      <span className="relative z-20 flex h-8 w-8 items-center justify-center rounded-full bg-cyan-400 text-zinc-950 font-mono text-xs font-bold ring-4 ring-cyan-400/30">
                        {question.anchorPos!.noteName}
                      </span>
                    )}

                    {isRevealedCorrect && (
                      <span className="relative z-20 flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400 text-zinc-950 font-mono text-xs font-bold ring-4 ring-emerald-400/40 scale-110">
                        {question.targetNote}
                      </span>
                    )}

                    {fret > 0 &&
                      acc !== null &&
                      !isAnchor &&
                      !isRevealedCorrect && (
                        <span
                          className={`pointer-events-none absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${
                            acc >= 0.85
                              ? 'bg-emerald-500/80'
                              : acc >= 0.55
                                ? 'bg-amber-500/80'
                                : 'bg-rose-500/90'
                          }`}
                        />
                      )}
                  </button>
                );
              });
            })}
          </div>

          <div className="mt-1.5 grid grid-cols-13 text-center font-mono text-[11px] text-zinc-500">
            {Array.from({ length: MAX_DRILL_FRET + 1 }, (_, f) => (
              <div
                key={f}
                className={
                  [3, 5, 7, 9, 12].includes(f)
                    ? 'font-bold text-amber-400/90'
                    : ''
                }
              >
                {f === 0 ? tuning.shortLabel.split(' ')[0] : f}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mastery Analytics & Weak Spots */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <span>你的指板熟練度診斷</span>
            <span className="font-mono text-zinc-400 font-normal">
              （累積 {totalAttempts} 題 · 正確率{' '}
              {totalAttempts > 0
                ? `${Math.round((totalHits / totalAttempts) * 100)}%`
                : '--'}
              ）
            </span>
          </div>
          {weakestFrets.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-zinc-400">優先加強位置：</span>
              {weakestFrets.map((w) => (
                <button
                  key={w.key}
                  type="button"
                  onClick={() => playGuitarNote(w.pos.midi, 0.8)}
                  className={`rounded-md border px-2 py-0.5 font-mono text-[11px] cursor-pointer ${
                    w.acc < 0.6
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {stringIndexToNumber(w.s)}弦{w.f}格 {w.pos.noteName} (
                  {Math.round(w.acc * 100)}% · {w.avgSec.toFixed(1)}s)
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-zinc-400">
              開始作答幾題後，這裡會自動追蹤各弦各格的反應速度與弱點，也可回到「指板透視」開啟「弱點熱圖」疊加檢視。
            </p>
          )}
        </div>

        {totalAttempts > 0 && (
          <button
            type="button"
            onClick={onResetMastery}
            className="flex items-center gap-1.5 self-start sm:self-center rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-400 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            清除紀錄
          </button>
        )}
      </div>
    </div>
  );
}
