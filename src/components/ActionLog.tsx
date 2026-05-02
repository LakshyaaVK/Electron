import type { LogEntry } from '../types';

function variantClasses(v: LogEntry['variant']) {
  switch (v) {
    case 'done':
      return 'border-jarvis-success/25 bg-jarvis-success/[0.06] text-jarvis-success';
    case 'failed':
      return 'border-red-500/35 bg-red-500/[0.06] text-red-300';
    default:
      return 'border-jarvis-cyan/25 bg-jarvis-cyan/[0.06] text-jarvis-cyan';
  }
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ActionLog({ entries }: { entries: LogEntry[] }) {
  return (
    <div className="glass-panel flex h-full min-h-[320px] flex-col p-5">
      <h2 className="font-display text-sm font-semibold uppercase tracking-[0.28em] text-jarvis-violet/95">
        Action Log
      </h2>
      <p className="mt-1 font-mono text-xs text-jarvis-muted">Live tool execution</p>
      <div className="mt-6 flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
        {entries.length === 0 ? (
          <p className="font-mono text-sm italic text-jarvis-muted">
            Waiting for the agent stream…
          </p>
        ) : (
          entries.map((e) => (
            <div
              key={e.id}
              className={`animate-slide-in rounded-xl border px-3 py-2.5 font-mono text-xs shadow-sm backdrop-blur-sm ${variantClasses(
                e.variant,
              )}`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="leading-snug">
                  <span className="mr-2">{e.emoji}</span>
                  {e.text}
                </span>
                <span className="shrink-0 text-[10px] uppercase tracking-wide opacity-70">
                  {formatTime(e.ts)}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
