import { midiToFrequency } from '../utils/musicTheory';

let sharedCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume();
  }
  return sharedCtx;
}

/**
 * Plays a warm electric-guitar-like plucked tone at a given MIDI note
 * using a filtered dual-oscillator + pick transient burst.
 */
export function playGuitarNote(midi: number, durationSec = 1.25): void {
  const ctx = getAudioContext();
  const now = ctx.currentTime;
  const freq = midiToFrequency(midi);

  // Master gain envelope (fast attack, natural guitar decay)
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(0.28, now + 0.008);
  master.gain.exponentialRampToValueAtTime(0.11, now + 0.22);
  master.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

  // Guitar cabinet lowpass filter that brightens on pick attack then warms up
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(5200, freq * 7), now);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(700, freq * 2.4),
    now + 0.35
  );
  filter.Q.value = 1.6;

  // Main string oscillator (sawtooth for rich harmonics)
  const osc1 = ctx.createOscillator();
  osc1.type = 'sawtooth';
  osc1.frequency.setValueAtTime(freq, now);

  // Body fundamental oscillator (triangle slightly detuned for chorus warmth)
  const osc2 = ctx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(freq * 1.0015, now);

  const mix1 = ctx.createGain();
  mix1.gain.value = 0.52;
  const mix2 = ctx.createGain();
  mix2.gain.value = 0.65;

  osc1.connect(mix1).connect(filter);
  osc2.connect(mix2).connect(filter);
  filter.connect(master).connect(ctx.destination);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + durationSec + 0.05);
  osc2.stop(now + durationSec + 0.05);
}

/**
 * Short success chime for fretboard memorization drills.
 */
export function playSuccessChime(): void {
  const ctx = getAudioContext();
  const now = ctx.currentTime;
  [880, 1108.73].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + i * 0.065);
    gain.gain.setValueAtTime(0.001, now + i * 0.065);
    gain.gain.linearRampToValueAtTime(0.14, now + i * 0.065 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + i * 0.065);
    osc.stop(now + i * 0.065 + 0.24);
  });
}

/**
 * Subtle woodblock click for metronome and count-in.
 */
export function playClickSound(
  time: number,
  accent: 'strong' | 'normal' | 'sub' = 'normal'
): void {
  const ctx = getAudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  const freq = accent === 'strong' ? 1450 : accent === 'normal' ? 1000 : 720;
  const vol = accent === 'strong' ? 0.34 : accent === 'normal' ? 0.2 : 0.1;

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, time);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.45, time + 0.032);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(vol, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.045);

  osc.connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.05);
}
