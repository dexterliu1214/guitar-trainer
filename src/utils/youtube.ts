/**
 * Extracts an 11-character YouTube video ID from any standard YouTube URL or raw ID.
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Raw 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(
      trimmed.startsWith('http') ? trimmed : `https://${trimmed}`
    );
    const host = url.hostname.replace(/^www\./, '');

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com'
    ) {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return vParam;
      }
      const parts = url.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'embed' ||
          parts[0] === 'shorts' ||
          parts[0] === 'live') &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{11}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    // Fallback regex
  }

  const match = trimmed.match(/(?:v=|\/)([a-zA-Z0-9_-]{11})(?:[&?#]|$)/);
  return match ? match[1] : null;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

export function formatTimeShort(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export interface SearchShortcut {
  label: string;
  key: 'A' | 'E' | 'G' | 'D';
  scale: 'minor-pentatonic' | 'blues' | 'major' | 'dorian';
  bpm: number;
  query: string;
}

export const YOUTUBE_BACKING_SHORTCUTS: SearchShortcut[] = [
  {
    label: 'A 小調搖滾伴奏',
    key: 'A',
    scale: 'minor-pentatonic',
    bpm: 110,
    query: 'A minor rock guitar backing track',
  },
  {
    label: 'E 小調藍調搖滾',
    key: 'E',
    scale: 'blues',
    bpm: 95,
    query: 'E minor blues rock guitar backing track',
  },
  {
    label: 'G 大調流行伴奏',
    key: 'G',
    scale: 'major',
    bpm: 115,
    query: 'G major pop rock guitar backing track',
  },
  {
    label: 'D Dorian Funk',
    key: 'D',
    scale: 'dorian',
    bpm: 105,
    query: 'D dorian funk guitar backing track',
  },
];
