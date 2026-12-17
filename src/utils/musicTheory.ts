import type {
  NoteName,
  ScaleId,
  TuningDefinition,
  TuningId,
  FretboardScope,
} from '../types/guitar';

export const NOTES: NoteName[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

export const NATURAL_NOTES: NoteName[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

export const NOTE_ENHARMONIC: Partial<Record<NoteName, string>> = {
  'C#': 'Db',
  'D#': 'Eb',
  'F#': 'Gb',
  'G#': 'Ab',
  'A#': 'Bb',
};

export const TUNINGS: Record<TuningId, TuningDefinition> = {
  standard: {
    id: 'standard',
    name: '標準調音 (Standard E)',
    shortLabel: 'E Standard',
    // E4, B3, G3, D3, A2, E2
    openMidi: [64, 59, 55, 50, 45, 40],
  },
  'drop-d': {
    id: 'drop-d',
    name: 'Drop D (搖滾強力和弦)',
    shortLabel: 'Drop D',
    // E4, B3, G3, D3, A2, D2
    openMidi: [64, 59, 55, 50, 45, 38],
  },
  'eb-standard': {
    id: 'eb-standard',
    name: '降半音 (Eb Standard)',
    shortLabel: 'Eb Standard',
    openMidi: [63, 58, 54, 49, 44, 39],
  },
  'd-standard': {
    id: 'd-standard',
    name: '降全音 (D Standard)',
    shortLabel: 'D Standard',
    openMidi: [62, 57, 53, 48, 43, 38],
  },
};

export interface IntervalMeta {
  semitones: number;
  label: string;
  zhName: string;
  roleTip: string;
  stability: 'root' | 'strong' | 'color' | 'tension';
}

export const INTERVAL_META: Record<number, IntervalMeta> = {
  0: {
    semitones: 0,
    label: 'R',
    zhName: '根音 (Root)',
    roleTip: '最穩定的家，樂句收尾或重拍停在這裡最安全。',
    stability: 'root',
  },
  1: {
    semitones: 1,
    label: 'b2',
    zhName: '小二度',
    roleTip: '強烈暗黑或異國張力，適合半音滑進根音。',
    stability: 'tension',
  },
  2: {
    semitones: 2,
    label: '2',
    zhName: '大二度 (9音)',
    roleTip: '開闊有呼吸感的經過音，推全音可到三度或回根音。',
    stability: 'color',
  },
  3: {
    semitones: 3,
    label: 'b3',
    zhName: '小三度',
    roleTip: '決定小調與搖滾靈魂的關鍵音，微推半音超有藍調味。',
    stability: 'strong',
  },
  4: {
    semitones: 4,
    label: '3',
    zhName: '大三度',
    roleTip: '明亮大調色彩，流行與經典搖滾的主旋律核心。',
    stability: 'strong',
  },
  5: {
    semitones: 5,
    label: '4',
    zhName: '完全四度',
    roleTip: '推進感強，電吉他最常用來「全音推弦到五度」。',
    stability: 'color',
  },
  6: {
    semitones: 6,
    label: 'b5',
    zhName: '藍調音 (減五度)',
    roleTip: '經典 Blues / Rock 張力音，快速滑過最對味，別久停。',
    stability: 'tension',
  },
  7: {
    semitones: 7,
    label: '5',
    zhName: '完全五度',
    roleTip: '強力和弦骨架！除了根音之外最穩定的落腳點。',
    stability: 'strong',
  },
  8: {
    semitones: 8,
    label: 'b6',
    zhName: '小六度',
    roleTip: '帶有史詩與憂鬱戲劇張力，常見於小調搖滾與金屬。',
    stability: 'color',
  },
  9: {
    semitones: 9,
    label: '6',
    zhName: '大六度',
    roleTip: '明亮復古與 Funk / Dorian 律動感的核心色彩音。',
    stability: 'color',
  },
  10: {
    semitones: 10,
    label: 'b7',
    zhName: '小七度',
    roleTip: '搖滾與藍調必備！推全音可直接拉回根音 (R)。',
    stability: 'strong',
  },
  11: {
    semitones: 11,
    label: '7',
    zhName: '大七度',
    roleTip: '極強導向根音的傾向，流行抒情與日系搖滾常用。',
    stability: 'tension',
  },
};

export interface ScaleDefinition {
  id: ScaleId;
  name: string;
  shortName: string;
  intervals: number[];
  description: string;
  isMinorQuality: boolean;
}

export const SCALES: Record<ScaleId, ScaleDefinition> = {
  'minor-pentatonic': {
    id: 'minor-pentatonic',
    name: '小調五聲音階 (Minor Pentatonic)',
    shortName: '小調五聲',
    intervals: [0, 3, 5, 7, 10],
    description: '搖滾與流行電吉他 Solo 萬用起手式，幾乎零踩雷。',
    isMinorQuality: true,
  },
  blues: {
    id: 'blues',
    name: '藍調音階 (Blues Scale)',
    shortName: '藍調音階',
    intervals: [0, 3, 5, 6, 7, 10],
    description: '在小調五聲加入 b5 藍調音，瞬間增加搖滾與藍調張力。',
    isMinorQuality: true,
  },
  'natural-minor': {
    id: 'natural-minor',
    name: '自然小調 (Natural Minor)',
    shortName: '自然小調',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    description: '流行抒情搖滾與日搖最常用七聲音階，旋律延展度高。',
    isMinorQuality: true,
  },
  'major-pentatonic': {
    id: 'major-pentatonic',
    name: '大調五聲音階 (Major Pentatonic)',
    shortName: '大調五聲',
    intervals: [0, 2, 4, 7, 9],
    description: '明亮輕快，適合流行、鄉村搖滾與正向副歌旋律。',
    isMinorQuality: false,
  },
  major: {
    id: 'major',
    name: '自然大調 (Major / Ionian)',
    shortName: '自然大調',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    description: '所有現代樂理基準，建立級數與順階和弦觀念必學。',
    isMinorQuality: false,
  },
  dorian: {
    id: 'dorian',
    name: 'Dorian 調式',
    shortName: 'Dorian',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    description: '帶大六度的酷炫小調，Funk、Fusion 與 Santana 風格核心。',
    isMinorQuality: true,
  },
  mixolydian: {
    id: 'mixolydian',
    name: 'Mixolydian 調式',
    shortName: 'Mixolydian',
    intervals: [0, 2, 4, 5, 7, 9, 10],
    description: '大調加上 b7，經典硬搖滾（AC/DC、Guns N Roses）味。',
    isMinorQuality: false,
  },
};

export interface ChordSpotlight {
  id: string;
  symbol: string;
  roman: string;
  root: NoteName;
  tones: NoteName[];
  intervalsFromChordRoot: Record<NoteName, string>;
}

export function noteToIndex(note: NoteName): number {
  return NOTES.indexOf(note);
}

export function indexToNote(index: number): NoteName {
  return NOTES[((index % 12) + 12) % 12];
}

export function midiToNoteName(midi: number): NoteName {
  return indexToNote(midi);
}

export function midiToOctave(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidiFloat(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function getIntervalSemitones(root: NoteName, note: NoteName): number {
  return (noteToIndex(note) - noteToIndex(root) + 12) % 12;
}

export function getIntervalMeta(root: NoteName, note: NoteName): IntervalMeta {
  const semi = getIntervalSemitones(root, note);
  return INTERVAL_META[semi];
}

export function isNoteInScale(
  root: NoteName,
  scaleId: ScaleId,
  note: NoteName
): boolean {
  const semi = getIntervalSemitones(root, note);
  return SCALES[scaleId].intervals.includes(semi);
}

/**
 * Generates common diatonic rock/pop backing chords for a given Key & Scale
 * so players can spotlight target chord tones (1-3-5) on the fretboard.
 */
export function getDiatonicChords(
  key: NoteName,
  scaleId: ScaleId
): ChordSpotlight[] {
  const rootIdx = noteToIndex(key);
  const isMinor = SCALES[scaleId].isMinorQuality;

  // Common rock/pop progression chords
  const templates: Array<{
    degreeSemi: number;
    roman: string;
    suffix: string;
    triad: [number, number, number];
  }> = isMinor
    ? [
        { degreeSemi: 0, roman: 'i', suffix: 'm', triad: [0, 3, 7] },
        { degreeSemi: 3, roman: 'III', suffix: '', triad: [0, 4, 7] },
        { degreeSemi: 5, roman: 'iv', suffix: 'm', triad: [0, 3, 7] },
        { degreeSemi: 7, roman: 'v', suffix: 'm', triad: [0, 3, 7] },
        { degreeSemi: 8, roman: 'VI', suffix: '', triad: [0, 4, 7] },
        { degreeSemi: 10, roman: 'VII', suffix: '', triad: [0, 4, 7] },
      ]
    : [
        { degreeSemi: 0, roman: 'I', suffix: '', triad: [0, 4, 7] },
        { degreeSemi: 2, roman: 'ii', suffix: 'm', triad: [0, 3, 7] },
        { degreeSemi: 4, roman: 'iii', suffix: 'm', triad: [0, 3, 7] },
        { degreeSemi: 5, roman: 'IV', suffix: '', triad: [0, 4, 7] },
        { degreeSemi: 7, roman: 'V', suffix: '', triad: [0, 4, 7] },
        { degreeSemi: 9, roman: 'vi', suffix: 'm', triad: [0, 3, 7] },
      ];

  return templates.map((t) => {
    const chordRootIdx = (rootIdx + t.degreeSemi) % 12;
    const chordRoot = indexToNote(chordRootIdx);
    const t1 = indexToNote(chordRootIdx + t.triad[0]);
    const t3 = indexToNote(chordRootIdx + t.triad[1]);
    const t5 = indexToNote(chordRootIdx + t.triad[2]);
    const thirdLabel = t.triad[1] === 3 ? 'b3' : '3';
    return {
      id: `${chordRoot}${t.suffix}`,
      symbol: `${chordRoot}${t.suffix}`,
      roman: t.roman,
      root: chordRoot,
      tones: [t1, t3, t5],
      intervalsFromChordRoot: {
        [t1]: '1',
        [t3]: thirdLabel,
        [t5]: '5',
      } as Record<NoteName, string>,
    };
  });
}

/**
 * Computes approximate fret window for Pentatonic Box 1..5 in standard/shifted tunings
 * anchored off the low E string (stringIndex 5).
 */
export function getScopeFretWindow(
  key: NoteName,
  scaleId: ScaleId,
  tuningId: TuningId,
  scope: FretboardScope
): { minFret: number; maxFret: number; allowedStrings: number[] } {
  const allStrings = [0, 1, 2, 3, 4, 5];
  if (scope === 'full') {
    return { minFret: 0, maxFret: 15, allowedStrings: allStrings };
  }
  if (scope === 'strings-56') {
    return { minFret: 0, maxFret: 15, allowedStrings: [4, 5] };
  }
  if (scope === 'strings-34') {
    return { minFret: 0, maxFret: 15, allowedStrings: [2, 3] };
  }
  if (scope === 'strings-12') {
    return { minFret: 0, maxFret: 15, allowedStrings: [0, 1] };
  }

  // Anchor minor pentatonic Box 1 on low E string root (or relative minor for major scales)
  const lowEMidi = TUNINGS[tuningId].openMidi[5];
  const lowENoteIdx = lowEMidi % 12;
  const keyIdx = noteToIndex(key);
  const minorAnchorIdx = SCALES[scaleId].isMinorQuality
    ? keyIdx
    : (keyIdx + 9) % 12;

  let box1RootFret = (minorAnchorIdx - lowENoteIdx + 12) % 12;
  if (box1RootFret === 0) box1RootFret = 12;

  const boxOffsets: Record<string, [number, number]> = {
    'box-1': [0, 3],
    'box-2': [2, 5],
    'box-3': [4, 8],
    'box-4': [7, 10],
    'box-5': [9, 13],
  };

  const [startOff, endOff] = boxOffsets[scope] ?? [0, 15];
  let minFret = (box1RootFret + startOff) % 12;
  let maxFret = minFret + (endOff - startOff);

  if (maxFret > 15) {
    minFret = Math.max(0, minFret - 12);
    maxFret = Math.min(15, maxFret - 12);
  }

  return { minFret, maxFret, allowedStrings: allStrings };
}

export interface FretPosition {
  stringIndex: number; // 0 = high E (1st string), 5 = low E (6th string)
  fret: number;
  midi: number;
  noteName: NoteName;
  octave: number;
}

export function getFretPosition(
  tuningId: TuningId,
  stringIndex: number,
  fret: number
): FretPosition {
  const midi = TUNINGS[tuningId].openMidi[stringIndex] + fret;
  return {
    stringIndex,
    fret,
    midi,
    noteName: midiToNoteName(midi),
    octave: midiToOctave(midi),
  };
}

export function getAllPositionsOfNote(
  tuningId: TuningId,
  note: NoteName,
  maxFret = 15
): FretPosition[] {
  const positions: FretPosition[] = [];
  for (let s = 0; s < 6; s++) {
    for (let f = 0; f <= maxFret; f++) {
      const pos = getFretPosition(tuningId, s, f);
      if (pos.noteName === note) {
        positions.push(pos);
      }
    }
  }
  return positions;
}

export interface OctaveLink {
  from: FretPosition;
  to: FretPosition;
  ruleLabel: string;
}

/**
 * Finds the classic CAGED octave jump patterns from a selected fret position.
 * Helps guitarists stop counting from fret 0!
 */
export function findOctaveLinks(
  tuningId: TuningId,
  anchor: FretPosition,
  maxFret = 15
): OctaveLink[] {
  const links: OctaveLink[] = [];
  const allSameNote = getAllPositionsOfNote(tuningId, anchor.noteName, maxFret);

  for (const target of allSameNote) {
    if (
      target.stringIndex === anchor.stringIndex &&
      target.fret === anchor.fret
    ) {
      continue;
    }
    const midiDiff = target.midi - anchor.midi;
    const stringDiff = anchor.stringIndex - target.stringIndex; // positive means moving toward thinner strings (up in pitch)
    const fretDiff = target.fret - anchor.fret;

    if (midiDiff === 12) {
      if (stringDiff === 2 && (fretDiff === 2 || fretDiff === 3)) {
        links.push({
          from: anchor,
          to: target,
          ruleLabel:
            fretDiff === 2
              ? '高八度：跳 2 弦、右移 2 格'
              : '高八度：跨越第 2 弦（B弦補償），跳 2 弦、右移 3 格',
        });
      } else if (stringDiff === 3 && (fretDiff === -2 || fretDiff === -3)) {
        links.push({
          from: anchor,
          to: target,
          ruleLabel: `高八度：跳 3 弦、左移 ${Math.abs(fretDiff)} 格`,
        });
      }
    } else if (midiDiff === -12) {
      if (stringDiff === -2 && (fretDiff === -2 || fretDiff === -3)) {
        links.push({
          from: anchor,
          to: target,
          ruleLabel:
            fretDiff === -2
              ? '低八度：往粗弦跳 2 弦、左移 2 格'
              : '低八度：跨越 B 弦，往粗弦跳 2 弦、左移 3 格',
        });
      }
    }
  }
  return links;
}

export function stringIndexToNumber(stringIndex: number): number {
  return stringIndex + 1;
}
