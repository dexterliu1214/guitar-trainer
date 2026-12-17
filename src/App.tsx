import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Guitar,
  Keyboard,
  Radar,
  Target,
  Sparkles,
} from 'lucide-react';
import type {
  AppWorkspaceTab,
  LoopSection,
  MasteryMap,
  NoteName,
  SavedSong,
  ScaleId,
  SpeedTrainerConfig,
  TuningId,
} from './types/guitar';
import { extractYouTubeId } from './utils/youtube';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useGuitarAudioInput } from './hooks/useGuitarAudioInput';
import { useYouTubePlayer } from './hooks/useYouTubePlayer';
import { useStemPlayer } from './hooks/useStemPlayer';
import { useTabAudioCapture } from './hooks/useTabAudioCapture';
import { useLiveTabStemStream } from './hooks/useLiveTabStemStream';
import { runCountIn } from './audio/metronome';
import { AudioInterfaceBar } from './components/AudioInterfaceBar';
import { PedalboardPanel } from './components/PedalboardPanel';
import { FretboardXRay } from './components/FretboardXRay';
import { FretboardDrillPanel } from './components/FretboardDrillPanel';
import { YouTubePlayAlong } from './components/YouTubePlayAlong';
import { StudioSidebar } from './components/StudioSidebar';
import { ShortcutsModal } from './components/ShortcutsModal';

export default function App() {
  const [workspaceTab, setWorkspaceTab] = useState<AppWorkspaceTab>('xray');
  const [pedalboardOpen, setPedalboardOpen] = useState(true);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Musical context (persisted & synced per song)
  const [songKey, setSongKey] = useLocalStorage<NoteName>('rifflab.key', 'A');
  const [scaleId, setScaleId] = useLocalStorage<ScaleId>(
    'rifflab.scale',
    'minor-pentatonic'
  );
  const [tuningId, setTuningId] = useLocalStorage<TuningId>(
    'rifflab.tuning',
    'standard'
  );
  const [bpm, setBpm] = useLocalStorage<number>('rifflab.bpm', 110);

  // Saved songs library & mastery map
  const [savedSongs, setSavedSongs] = useLocalStorage<SavedSong[]>(
    'rifflab.songs',
    []
  );
  const [masteryMap, setMasteryMap] = useLocalStorage<MasteryMap>(
    'rifflab.mastery',
    {}
  );

  // Active YouTube state
  const [videoId, setVideoId] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [loopStart, setLoopStart] = useState<number | null>(null);
  const [loopEnd, setLoopEnd] = useState<number | null>(null);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [countInEnabled, setCountInEnabled] = useState(true);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [loopRepCount, setLoopRepCount] = useState(0);
  const [speedTrainer, setSpeedTrainer] = useState<SpeedTrainerConfig>({
    enabled: false,
    startSpeed: 0.65,
    targetSpeed: 1,
    stepPercent: 5,
    loopsPerStep: 2,
  });

  // Shared Audio Interface / Microphone Pitch Engine
  const audio = useGuitarAudioInput();

  // Refs for tight loop tick callback without stale closures
  const loopStateRef = useRef({
    loopEnabled,
    loopStart,
    loopEnd,
    countInEnabled,
    speedTrainer,
    loopRepCount,
    bpm,
    playbackRate: 1,
    countingIn: false,
  });

  const cancelCountInRef = useRef<(() => void) | null>(null);
  const playerControlRef = useRef<{
    pause: () => void;
    play: () => void;
    seekTo: (s: number) => void;
    setRate: (r: number) => void;
  } | null>(null);

  const triggerRestartFromA = useCallback((withSpeedCheck = false) => {
    const st = loopStateRef.current;
    const ctrl = playerControlRef.current;
    if (!ctrl || st.loopStart === null) return;

    let nextRate = st.playbackRate;
    if (withSpeedCheck && st.speedTrainer.enabled) {
      const nextReps = st.loopRepCount + 1;
      if (nextReps >= st.speedTrainer.loopsPerStep) {
        const bumped = Math.min(
          st.speedTrainer.targetSpeed,
          Math.round(
            (st.playbackRate + st.speedTrainer.stepPercent / 100) * 20
          ) / 20
        );
        nextRate = bumped;
        ctrl.setRate(bumped);
        setLoopRepCount(0);
      } else {
        setLoopRepCount(nextReps);
      }
    }

    cancelCountInRef.current?.();

    if (st.countInEnabled) {
      loopStateRef.current.countingIn = true;
      ctrl.pause();
      ctrl.seekTo(st.loopStart);
      const effectiveBpm = Math.max(40, Math.round(st.bpm * nextRate));
      cancelCountInRef.current = runCountIn(
        effectiveBpm,
        4,
        (beat) => setCountInBeat(beat),
        () => {
          setCountInBeat(null);
          loopStateRef.current.countingIn = false;
          ctrl.play();
        }
      );
    } else {
      ctrl.seekTo(st.loopStart);
      ctrl.play();
    }
  }, []);

  const handleTimeTick = useCallback(
    (time: number, isPlaying: boolean) => {
      const st = loopStateRef.current;
      if (
        !isPlaying ||
        st.countingIn ||
        !st.loopEnabled ||
        st.loopStart === null ||
        st.loopEnd === null ||
        st.loopEnd <= st.loopStart
      ) {
        return;
      }
      if (time >= st.loopEnd) {
        triggerRestartFromA(true);
      }
    },
    [triggerRestartFromA]
  );

  const stemActiveRef = useRef(false);
  const captureAutoStopEndRef = useRef<number | null>(null);
  const savedMonitorBeforeCaptureRef = useRef(false);
  const tabCapture = useTabAudioCapture();

  const handleYouTubeTick = useCallback(
    (time: number, isPlaying: boolean) => {
      // Auto-stop streaming capture when YouTube reaches Loop Point B!
      if (
        captureAutoStopEndRef.current !== null &&
        isPlaying &&
        time >= captureAutoStopEndRef.current
      ) {
        captureAutoStopEndRef.current = null;
        void tabCapture.stopAndFinalize();
        return;
      }
      if (stemActiveRef.current) return;
      handleTimeTick(time, isPlaying);
    },
    [handleTimeTick, tabCapture]
  );

  const handleStemTick = useCallback(
    (time: number, isPlaying: boolean) => {
      if (!stemActiveRef.current) return;
      handleTimeTick(time, isPlaying);
    },
    [handleTimeTick]
  );

  const player = useYouTubePlayer(videoId, handleYouTubeTick);
  const stem = useStemPlayer(handleStemTick);
  const liveStream = useLiveTabStemStream(stem.mixer, () => {
    // Pause embedded YouTube player so its audio never overlaps with the live-streamed external tab
    player.pause();
    stem.pause();
  });

  const handleStartTabCapture = useCallback(() => {
    if (!videoId) return;
    const hasAB =
      loopStart !== null && loopEnd !== null && loopEnd > loopStart;
    const label = player.videoTitle
      ? `${player.videoTitle}（擷取段落）`
      : `YouTube 擷取 (${videoId})`;

    // Pause guitar amp monitor temporarily during tab capture so guitar doesn't bleed into tab audio
    savedMonitorBeforeCaptureRef.current = audio.pedalboard.monitorEnabled;
    if (audio.pedalboard.monitorEnabled) {
      audio.setMonitorEnabled(false);
    }

    // Pause YouTube while user picks Chrome share dialog / loads model
    player.pause();
    if (hasAB && loopStart !== null) {
      player.seekTo(loopStart);
    }

    void tabCapture.startStreamingCapture({
      label,
      onReadyToPlayYouTube: () => {
        player.setMuted(false);
        player.setRate(1);
        if (hasAB && loopStart !== null && loopEnd !== null) {
          captureAutoStopEndRef.current = loopEnd;
          player.seekTo(loopStart);
        } else {
          captureAutoStopEndRef.current = null;
        }
        player.play();
      },
      onStoppedOrCancelled: () => {
        captureAutoStopEndRef.current = null;
        player.pause();
        if (savedMonitorBeforeCaptureRef.current) {
          audio.setMonitorEnabled(true);
          savedMonitorBeforeCaptureRef.current = false;
        }
      },
      onFinalized: (output, finalLabel) => {
        // Reset loop markers cleanly to the captured clip's own timeline (0 .. clip duration)
        setLoopEnabled(false);
        setLoopStart(null);
        setLoopEnd(null);
        stem.loadSeparatedOutput(output, finalLabel);
      },
    });
  }, [videoId, loopStart, loopEnd, player, audio, tabCapture, stem]);

  useEffect(() => {
    stemActiveRef.current = stem.stemModeActive;
    if (stem.stemModeActive) {
      // Mute YouTube video so audio comes purely from 6-stem AI mixer, while video stays visually synced
      player.setMuted(true);
      if (player.currentTime > 0 && stem.currentTime === 0) {
        stem.seekTo(player.currentTime);
      }
      if (player.isPlaying) {
        stem.play();
      }
    } else {
      stem.pause();
      player.setMuted(false);
    }
  }, [stem.stemModeActive]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeCurrentTime = stem.stemModeActive
    ? stem.currentTime
    : player.currentTime;
  const activeDuration =
    stem.stemModeActive && stem.duration > 0 ? stem.duration : player.duration;
  const activeIsPlaying = stem.stemModeActive
    ? stem.isPlaying
    : player.isPlaying;
  const activePlaybackRate = stem.stemModeActive
    ? stem.playbackRate
    : player.playbackRate;

  const unifiedPlay = useCallback(() => {
    if (stem.stemModeActive) {
      stem.play();
      player.setMuted(true);
      player.seekTo(stem.currentTime);
      player.play();
    } else {
      player.play();
    }
  }, [stem, player]);

  const unifiedPause = useCallback(() => {
    if (stem.stemModeActive) {
      stem.pause();
      player.pause();
    } else {
      player.pause();
    }
  }, [stem, player]);

  const unifiedTogglePlay = useCallback(() => {
    if (activeIsPlaying) {
      unifiedPause();
    } else {
      unifiedPlay();
    }
  }, [activeIsPlaying, unifiedPause, unifiedPlay]);

  const unifiedSeekTo = useCallback(
    (seconds: number) => {
      if (stem.stemModeActive) {
        stem.seekTo(seconds);
        player.seekTo(seconds);
      } else {
        player.seekTo(seconds);
      }
    },
    [stem, player]
  );

  const unifiedSetRate = useCallback(
    (rate: number) => {
      if (stem.stemModeActive) {
        stem.setRate(rate);
        player.setRate(rate);
      } else {
        player.setRate(rate);
      }
    },
    [stem, player]
  );

  useEffect(() => {
    playerControlRef.current = {
      pause: unifiedPause,
      play: unifiedPlay,
      seekTo: unifiedSeekTo,
      setRate: unifiedSetRate,
    };
  }, [unifiedPause, unifiedPlay, unifiedSeekTo, unifiedSetRate]);

  useEffect(() => {
    loopStateRef.current = {
      ...loopStateRef.current,
      loopEnabled,
      loopStart,
      loopEnd,
      countInEnabled,
      speedTrainer,
      loopRepCount,
      bpm,
      playbackRate: activePlaybackRate,
    };
  }, [
    loopEnabled,
    loopStart,
    loopEnd,
    countInEnabled,
    speedTrainer,
    loopRepCount,
    bpm,
    activePlaybackRate,
  ]);

  useEffect(() => {
    return () => {
      cancelCountInRef.current?.();
    };
  }, []);

  // Active song record in savedSongs
  const activeSong = useMemo(
    () => savedSongs.find((s) => s.videoId === videoId) ?? null,
    [savedSongs, videoId]
  );

  // Sync video title & musical metadata back to savedSongs
  const upsertCurrentSong = useCallback(
    (patch: Partial<SavedSong>) => {
      if (!videoId) return;
      setSavedSongs((prev) => {
        const idx = prev.findIndex((s) => s.videoId === videoId);
        if (idx === -1) {
          const created: SavedSong = {
            videoId,
            title: player.videoTitle || videoId,
            key: songKey,
            scale: scaleId,
            bpm,
            tuning: tuningId,
            sections: [],
            notes: '',
            lastPlayedAt: Date.now(),
            ...patch,
          };
          return [created, ...prev].slice(0, 20);
        }
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          ...patch,
          lastPlayedAt: Date.now(),
        };
        return next;
      });
    },
    [videoId, player.videoTitle, songKey, scaleId, bpm, tuningId, setSavedSongs]
  );

  useEffect(() => {
    if (videoId && player.videoTitle) {
      upsertCurrentSong({ title: player.videoTitle });
    }
  }, [videoId, player.videoTitle]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoadUrl = (rawInput: string) => {
    const id = extractYouTubeId(rawInput);
    if (!id) {
      setUrlError(
        '無法辨識 YouTube 連結，請貼上完整的 youtube.com/watch?v=... 或 youtu.be/... 網址。'
      );
      return;
    }
    setUrlError(null);
    cancelCountInRef.current?.();
    setCountInBeat(null);
    setLoopEnabled(false);
    setLoopStart(null);
    setLoopEnd(null);
    setLoopRepCount(0);
    setVideoId(id);

    const existing = savedSongs.find((s) => s.videoId === id);
    if (existing) {
      setSongKey(existing.key);
      setScaleId(existing.scale);
      setBpm(existing.bpm);
      setTuningId(existing.tuning);
    } else {
      setSavedSongs((prev) =>
        [
          {
            videoId: id,
            title: id,
            key: songKey,
            scale: scaleId,
            bpm,
            tuning: tuningId,
            sections: [],
            notes: '',
            lastPlayedAt: Date.now(),
          },
          ...prev,
        ].slice(0, 20)
      );
    }
  };

  const handleSelectSavedSong = (song: SavedSong) => {
    cancelCountInRef.current?.();
    setCountInBeat(null);
    setVideoId(song.videoId);
    setSongKey(song.key);
    setScaleId(song.scale);
    setBpm(song.bpm);
    setTuningId(song.tuning);
    setLoopEnabled(false);
    setLoopStart(null);
    setLoopEnd(null);
  };

  const handleDeleteSavedSong = (id: string) => {
    setSavedSongs((prev) => prev.filter((s) => s.videoId !== id));
    if (videoId === id) setVideoId(null);
  };

  const handleSaveSection = (label: string, tags: string[]) => {
    if (loopStart === null || loopEnd === null || !videoId) return;
    const newSec: LoopSection = {
      id: `${Date.now()}`,
      label,
      start: loopStart,
      end: loopEnd,
      targetSpeed: activePlaybackRate,
      tags,
    };
    const nextSections = [...(activeSong?.sections ?? []), newSec];
    upsertCurrentSong({ sections: nextSections });
  };

  const handleDeleteSection = (secId: string) => {
    if (!activeSong) return;
    upsertCurrentSong({
      sections: activeSong.sections.filter((s) => s.id !== secId),
    });
  };

  const handleSelectSection = (sec: LoopSection) => {
    setLoopStart(sec.start);
    setLoopEnd(sec.end);
    setLoopEnabled(true);
    setLoopRepCount(0);
    unifiedSeekTo(sec.start);
    unifiedPlay();
  };

  const handleRecordDrillAttempt = useCallback(
    (stringIndex: number, fret: number, hit: boolean, elapsedMs: number) => {
      const k = `${stringIndex}-${fret}`;
      setMasteryMap((prev) => {
        const cur = prev[k] ?? { attempts: 0, hits: 0, totalMs: 0 };
        return {
          ...prev,
          [k]: {
            attempts: cur.attempts + 1,
            hits: cur.hits + (hit ? 1 : 0),
            totalMs: cur.totalMs + elapsedMs,
          },
        };
      });
    },
    [setMasteryMap]
  );

  const hasPlayableSource = Boolean(videoId) || stem.stemModeActive;

  // Global guitarist keyboard shortcuts (ignored while typing in inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space' && hasPlayableSource) {
        e.preventDefault();
        unifiedTogglePlay();
      } else if (e.key === '[' && hasPlayableSource) {
        setLoopStart(activeCurrentTime);
      } else if (e.key === ']' && hasPlayableSource) {
        setLoopEnd(activeCurrentTime);
      } else if ((e.key === 'l' || e.key === 'L') && hasPlayableSource) {
        if (loopStart !== null && loopEnd !== null && loopEnd > loopStart) {
          setLoopEnabled((v) => !v);
        }
      } else if ((e.key === 'r' || e.key === 'R') && hasPlayableSource) {
        if (loopStart !== null) triggerRestartFromA(false);
      } else if (e.key === 'ArrowLeft' && hasPlayableSource) {
        unifiedSeekTo(activeCurrentTime - 3);
      } else if (e.key === 'ArrowRight' && hasPlayableSource) {
        unifiedSeekTo(activeCurrentTime + 3);
      } else if (e.key === '-' && hasPlayableSource) {
        unifiedSetRate(activePlaybackRate - 0.05);
      } else if ((e.key === '+' || e.key === '=') && hasPlayableSource) {
        unifiedSetRate(activePlaybackRate + 0.05);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hasPlayableSource,
    activeCurrentTime,
    activePlaybackRate,
    loopStart,
    loopEnd,
    triggerRestartFromA,
    unifiedTogglePlay,
    unifiedSeekTo,
    unifiedSetRate,
  ]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Studio Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-zinc-950 shadow-md shadow-amber-500/20">
              <Guitar className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-zinc-100">
                  RiffLab
                </h1>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  電吉他指板透視 × YouTube 練琴台
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                插上錄音介面直接彈 — 即時看懂自己正在彈什麼音、什麼級數，徹底記熟全指板
              </p>
            </div>
          </div>

          {/* Primary Workspace Mode Switcher */}
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-xl border border-zinc-800 bg-zinc-900 p-1">
              <button
                type="button"
                onClick={() => setWorkspaceTab('xray')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  workspaceTab === 'xray'
                    ? 'bg-amber-500 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Radar className="h-3.5 w-3.5" />
                指板透視 × 跟彈
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceTab('drill')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  workspaceTab === 'drill'
                    ? 'bg-amber-500 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Target className="h-3.5 w-3.5" />
                指板記憶特訓
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-300 hover:border-zinc-600 hover:text-white cursor-pointer"
              title="查看吉他手快捷鍵"
            >
              <Keyboard className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">快捷鍵</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-4 py-4">
        {/* Always-accessible USB Audio Interface / Microphone Bar + Collapsible Modular Pedalboard */}
        <AudioInterfaceBar
          audio={audio}
          pedalboardOpen={pedalboardOpen}
          onTogglePedalboard={() => setPedalboardOpen((v) => !v)}
        />
        {pedalboardOpen && <PedalboardPanel audio={audio} songBpm={bpm} />}

        {/* Top Grid: YouTube Play-Along + Studio Rack (Tuner / Metronome / Notes) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="xl:col-span-8">
            <YouTubePlayAlong
              videoId={videoId}
              player={player}
              stem={stem}
              tabCapture={tabCapture}
              liveStream={liveStream}
              onStartTabCapture={handleStartTabCapture}
              activeCurrentTime={activeCurrentTime}
              activeDuration={activeDuration}
              activeIsPlaying={activeIsPlaying}
              activePlaybackRate={activePlaybackRate}
              onTogglePlay={unifiedTogglePlay}
              onSeekTo={unifiedSeekTo}
              onSetRate={unifiedSetRate}
              onLoadUrl={handleLoadUrl}
              urlError={urlError}
              loopStart={loopStart}
              loopEnd={loopEnd}
              loopEnabled={loopEnabled}
              countInEnabled={countInEnabled}
              countInBeat={countInBeat}
              speedTrainer={speedTrainer}
              loopRepCount={loopRepCount}
              sections={activeSong?.sections ?? []}
              onSetLoopStart={(val) => setLoopStart(val)}
              onSetLoopEnd={(val) => setLoopEnd(val)}
              onToggleLoop={() => {
                setLoopEnabled((v) => !v);
                setLoopRepCount(0);
              }}
              onToggleCountIn={() => setCountInEnabled((v) => !v)}
              onRestartFromA={() => triggerRestartFromA(false)}
              onUpdateSpeedTrainer={(cfg) => {
                setSpeedTrainer(cfg);
                if (cfg.enabled) {
                  unifiedSetRate(cfg.startSpeed);
                  setLoopRepCount(0);
                }
              }}
              onSaveSection={handleSaveSection}
              onSelectSection={handleSelectSection}
              onDeleteSection={handleDeleteSection}
              onApplyShortcutPreset={(k, sc, presetBpm) => {
                setSongKey(k);
                setScaleId(sc);
                setBpm(presetBpm);
              }}
            />
          </div>

          <div className="xl:col-span-4">
            <StudioSidebar
              tuningId={tuningId}
              onChangeTuning={(t) => {
                setTuningId(t);
                upsertCurrentSong({ tuning: t });
              }}
              livePitch={audio.livePitch}
              isListening={audio.isListening}
              onStartListening={() => void audio.startListening()}
              bpm={bpm}
              onChangeBpm={(b) => {
                setBpm(b);
                upsertCurrentSong({ bpm: b });
              }}
              videoPlaybackRate={activePlaybackRate}
              songNotes={activeSong?.notes ?? ''}
              onChangeNotes={(notes) => upsertCurrentSong({ notes })}
              savedSongs={savedSongs}
              activeVideoId={videoId}
              onSelectSavedSong={handleSelectSavedSong}
              onDeleteSavedSong={handleDeleteSavedSong}
            />
          </div>
        </div>

        {/* Bottom Full-Width Centerpiece: Fretboard X-Ray OR Fretboard Memorization Drills */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-bold text-zinc-100">
                {workspaceTab === 'xray'
                  ? '即時指板透視鏡（X-Ray）— 看懂你正在彈的音名、級數、八度與和弦目標音'
                  : '指板記憶特訓 — 錄音介面真吉他直彈作答 × 弱點熟練度追蹤'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                setWorkspaceTab((t) => (t === 'xray' ? 'drill' : 'xray'))
              }
              className="text-xs font-medium text-amber-400 hover:underline cursor-pointer"
            >
              {workspaceTab === 'xray'
                ? '切換到「指板記憶特訓」刷題 →'
                : '← 回到「即時指板透視鏡」'}
            </button>
          </div>

          {workspaceTab === 'xray' ? (
            <FretboardXRay
              songKey={songKey}
              scaleId={scaleId}
              tuningId={tuningId}
              onChangeKey={(k) => {
                setSongKey(k);
                upsertCurrentSong({ key: k });
              }}
              onChangeScale={(sc) => {
                setScaleId(sc);
                upsertCurrentSong({ scale: sc });
              }}
              onChangeTuning={(t) => {
                setTuningId(t);
                upsertCurrentSong({ tuning: t });
              }}
              livePitch={audio.livePitch}
              lastPitch={audio.lastPitch}
              isListening={audio.isListening}
              masteryMap={masteryMap}
            />
          ) : (
            <FretboardDrillPanel
              songKey={songKey}
              scaleId={scaleId}
              tuningId={tuningId}
              livePitch={audio.livePitch}
              isListening={audio.isListening}
              masteryMap={masteryMap}
              onRecordAttempt={handleRecordDrillAttempt}
              onResetMastery={() => setMasteryMap({})}
            />
          )}
        </section>
      </main>

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
