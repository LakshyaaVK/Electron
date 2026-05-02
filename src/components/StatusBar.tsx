import type { AgentStatus } from '../types';

const labels: Record<AgentStatus, string> = {
  idle: 'Idle',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
};

const styles: Record<AgentStatus, string> = {
  idle: 'border-white/15 bg-white/[0.06] text-jarvis-muted',
  listening: 'border-jarvis-cyan/50 bg-jarvis-cyan/10 text-jarvis-cyan shadow-[0_0_24px_rgba(0,212,255,0.25)]',
  thinking: 'border-jarvis-violet/45 bg-jarvis-violet/10 text-jarvis-violet shadow-[0_0_24px_rgba(124,58,237,0.25)]',
  speaking: 'border-jarvis-success/45 bg-jarvis-success/10 text-jarvis-success shadow-[0_0_24px_rgba(16,185,129,0.22)]',
};

export function StatusBar({ status }: { status: AgentStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 font-mono text-xs font-medium uppercase tracking-[0.2em] transition-all duration-300 ${styles[status]}`}
    >
      <span className="relative flex h-2 w-2">
        <span
          className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
            status === 'idle' ? 'bg-jarvis-muted' : 'animate-ping bg-current'
          }`}
        />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
      </span>
      {labels[status]}
    </span>
  );
}
