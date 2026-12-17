import { getAudioContext, playClickSound } from './guitarSynth';

export type Subdivision = 1 | 2 | 4;

export class MetronomeEngine {
  private timerId: number | null = null;
  private nextNoteTime = 0;
  private currentStep = 0;
  private bpm = 100;
  private beatsPerBar = 4;
  private subdivision: Subdivision = 1;
  private onBeat?: (beatIndex: number, isSubdivision: boolean) => void;

  configure(
    bpm: number,
    beatsPerBar: number,
    subdivision: Subdivision,
    onBeat?: (beatIndex: number, isSubdivision: boolean) => void
  ): void {
    this.bpm = Math.max(30, Math.min(240, bpm));
    this.beatsPerBar = beatsPerBar;
    this.subdivision = subdivision;
    this.onBeat = onBeat;
  }

  start(): void {
    if (this.timerId !== null) return;
    const ctx = getAudioContext();
    this.currentStep = 0;
    this.nextNoteTime = ctx.currentTime + 0.05;

    const scheduleAheadTime = 0.1;
    const lookaheadMs = 25;

    const scheduler = () => {
      const audioCtx = getAudioContext();
      while (this.nextNoteTime < audioCtx.currentTime + scheduleAheadTime) {
        const totalStepsPerBar = this.beatsPerBar * this.subdivision;
        const stepInBar = this.currentStep % totalStepsPerBar;
        const isMainBeat = stepInBar % this.subdivision === 0;
        const beatIndex = Math.floor(stepInBar / this.subdivision);

        const accent =
          stepInBar === 0 ? 'strong' : isMainBeat ? 'normal' : 'sub';
        playClickSound(this.nextNoteTime, accent);

        const delayMs = Math.max(
          0,
          (this.nextNoteTime - audioCtx.currentTime) * 1000
        );
        if (this.onBeat) {
          const cb = this.onBeat;
          window.setTimeout(() => cb(beatIndex, !isMainBeat), delayMs);
        }

        const secondsPerBeat = 60 / this.bpm;
        this.nextNoteTime += secondsPerBeat / this.subdivision;
        this.currentStep++;
      }
    };

    scheduler();
    this.timerId = window.setInterval(scheduler, lookaheadMs);
  }

  stop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}

/**
 * Plays a crisp 4-beat drumstick count-in before an A-B loop starts.
 * Returns a cancel function.
 */
export function runCountIn(
  bpm: number,
  beats: number,
  onBeat: (beatNumber: number) => void,
  onComplete: () => void
): () => void {
  const ctx = getAudioContext();
  const safeBpm = Math.max(40, Math.min(220, bpm));
  const secPerBeat = 60 / safeBpm;
  const startTime = ctx.currentTime + 0.04;
  const timeouts: number[] = [];

  for (let i = 0; i < beats; i++) {
    const t = startTime + i * secPerBeat;
    playClickSound(t, i === 0 ? 'strong' : 'normal');
    const ms = Math.max(0, (t - ctx.currentTime) * 1000);
    timeouts.push(window.setTimeout(() => onBeat(i + 1), ms));
  }

  const endMs = Math.max(0, (startTime + beats * secPerBeat - ctx.currentTime) * 1000);
  timeouts.push(window.setTimeout(onComplete, endMs));

  return () => {
    timeouts.forEach((id) => window.clearTimeout(id));
  };
}
