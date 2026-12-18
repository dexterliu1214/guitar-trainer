import { useCallback, useState } from 'react';
import { Guitar, Radar, Target, Sparkles } from 'lucide-react';
import type {
  AppWorkspaceTab,
  MasteryMap,
  NoteName,
  ScaleId,
  TuningId,
} from './types/guitar';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useGuitarAudioInput } from './hooks/useGuitarAudioInput';
import { AudioInterfaceBar } from './components/AudioInterfaceBar';
import { FretboardXRay } from './components/FretboardXRay';
import { FretboardDrillPanel } from './components/FretboardDrillPanel';

export default function App() {
  const [workspaceTab, setWorkspaceTab] = useState<AppWorkspaceTab>('xray');

  const [songKey, setSongKey] = useLocalStorage<NoteName>('rifflab.key', 'A');
  const [scaleId, setScaleId] = useLocalStorage<ScaleId>(
    'rifflab.scale',
    'minor-pentatonic'
  );
  const [tuningId, setTuningId] = useLocalStorage<TuningId>(
    'rifflab.tuning',
    'standard'
  );
  const [masteryMap, setMasteryMap] = useLocalStorage<MasteryMap>(
    'rifflab.mastery',
    {}
  );

  const audio = useGuitarAudioInput();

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

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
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
                  電吉他指板透視 × 記憶特訓
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                插上錄音介面直接彈 — 即時看懂自己正在彈什麼音、什麼級數，徹底記熟全指板
              </p>
            </div>
          </div>

          <div className="flex items-center rounded-xl border border-zinc-800 bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => setWorkspaceTab('xray')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                workspaceTab === 'xray'
                  ? 'bg-amber-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              即時指板透視
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('drill')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                workspaceTab === 'drill'
                  ? 'bg-amber-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              指板記憶特訓
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-4 py-4">
        <AudioInterfaceBar audio={audio} />

        <section className="space-y-2.5">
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
              onChangeKey={setSongKey}
              onChangeScale={setScaleId}
              onChangeTuning={setTuningId}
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
    </div>
  );
}
