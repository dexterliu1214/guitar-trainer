export type NoteName =
  | 'C'
  | 'C#'
  | 'D'
  | 'D#'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'G#'
  | 'A'
  | 'A#'
  | 'B';

export type TuningId = 'standard' | 'drop-d' | 'eb-standard' | 'd-standard';

export type ScaleId =
  | 'minor-pentatonic'
  | 'blues'
  | 'natural-minor'
  | 'major-pentatonic'
  | 'major'
  | 'dorian'
  | 'mixolydian';

export type FretboardDisplayMode = 'both' | 'note' | 'interval';

export type FretboardScope =
  | 'full'
  | 'box-1'
  | 'box-2'
  | 'box-3'
  | 'box-4'
  | 'box-5'
  | 'strings-56'
  | 'strings-34'
  | 'strings-12';

export interface TuningDefinition {
  id: TuningId;
  name: string;
  shortLabel: string;
  /** MIDI numbers from string 1 (top/thinnest) to string 6 (bottom/thickest) */
  openMidi: [number, number, number, number, number, number];
}

export interface DetectedPitch {
  frequency: number;
  midi: number;
  noteName: NoteName;
  octave: number;
  cents: number;
  rms: number;
  timestamp: number;
}

export interface LoopSection {
  id: string;
  label: string;
  start: number;
  end: number;
  targetSpeed: number;
  tags: string[];
}

export interface SpeedTrainerConfig {
  enabled: boolean;
  startSpeed: number;
  targetSpeed: number;
  stepPercent: number;
  loopsPerStep: number;
}

export interface SavedSong {
  videoId: string;
  title: string;
  key: NoteName;
  scale: ScaleId;
  bpm: number;
  tuning: TuningId;
  sections: LoopSection[];
  notes: string;
  lastPlayedAt: number;
}

export interface FretMasteryRecord {
  attempts: number;
  hits: number;
  totalMs: number;
}

/** Keyed by `${stringIndex}-${fret}` where stringIndex is 0 (high E) .. 5 (low E) */
export type MasteryMap = Record<string, FretMasteryRecord>;

export type DrillMode = 'find-note' | 'octave-jump' | 'interval-target';

export type AppWorkspaceTab = 'xray' | 'drill';
