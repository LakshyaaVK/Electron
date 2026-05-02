export function ScreenshotViewer({ shots }: { shots: string[] }) {
  if (!shots.length) return null;
  return (
    <div className="glass-panel mt-4 p-4">
      <h3 className="font-display text-xs font-semibold uppercase tracking-[0.22em] text-jarvis-muted">
        Automation frames
      </h3>
      <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
        {shots.map((b64, i) => (
          <img
            key={`${i}-${b64.slice(0, 12)}`}
            src={`data:image/png;base64,${b64}`}
            alt=""
            className="h-28 rounded-lg border border-white/10 object-cover shadow-lg shadow-black/40"
          />
        ))}
      </div>
    </div>
  );
}
