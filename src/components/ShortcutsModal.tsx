import { X, Keyboard } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Space', desc: '播放 / 暫停 YouTube 伴奏' },
  { key: '[', desc: '將目前時間設為循環起點 A' },
  { key: ']', desc: '將目前時間設為循環終點 B' },
  { key: 'L', desc: '開關 A-B 區間循環' },
  { key: 'R', desc: '立即跳回 A 點重播（支援 4 拍預備）' },
  { key: '← / →', desc: '快退 3 秒 / 快進 3 秒' },
  { key: '- / +', desc: '降低 5% 速度 / 提高 5% 速度' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-100">
            <Keyboard className="h-4 w-4 text-amber-400" />
            <span>吉他手單手快捷鍵</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          {SHORTCUTS.map((s) => (
            <div
              key={s.key}
              className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs"
            >
              <span className="text-zinc-300">{s.desc}</span>
              <kbd className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                {s.key}
              </kbd>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-zinc-500">
          提示：在文字輸入框內打字時，快捷鍵會自動暫停避免誤觸。
        </p>
      </div>
    </div>
  );
}
