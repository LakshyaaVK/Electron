export function TranscriptPanel({ text }: { text: string }) {
  return (
    <div className="glass-panel flex h-full min-h-[320px] flex-col p-5">
      <h2 className="font-display text-sm font-semibold uppercase tracking-[0.28em] text-jarvis-cyan/90">
        Transcript
      </h2>
      <p className="mt-1 font-mono text-xs text-jarvis-muted">What you said</p>
      <div className="mt-6 flex-1 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/30 p-4">
        {text ? (
          <p className="font-mono text-sm leading-relaxed text-[#f0f0f0]">{text}</p>
        ) : (
          <p className="font-mono text-sm italic text-jarvis-muted">
            Your speech appears here after capture…
          </p>
        )}
      </div>
    </div>
  );
}
