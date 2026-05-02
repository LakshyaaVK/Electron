import type { AgentStatus } from '../types';

export function AgentResponse({
  text,
  speakingWords,
  status,
}: {
  text: string;
  speakingWords: string[];
  status: AgentStatus;
}) {
  const visible =
    status === 'speaking' && speakingWords.length > 0 ? speakingWords.join(' ') : text;

  return (
    <div className="glass-panel flex flex-col gap-2 p-5">
      <h2 className="font-display text-sm font-semibold uppercase tracking-[0.28em] text-[#f0f0f0]/90">
        Agent Response
      </h2>
      <p className="font-mono text-xs text-jarvis-muted">Synced with speech synthesis</p>
      <div className="mt-2 min-h-[3rem] rounded-xl border border-white/[0.06] bg-black/35 p-4">
        <p className="font-mono text-sm leading-relaxed text-[#f0f0f0]">
          {visible || (
            <span className="italic text-jarvis-muted">
              Final spoken reply lands here…
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
