import { useEffect, useState, useRef } from 'react';
import type { ClockItem } from '../types';

interface ClockPopupProps {
  clocks: ClockItem[];
  onClose: (id: string) => void;
  onUpdate: (id: string, updates: Partial<ClockItem>) => void;
}

export function ClockPopup({ clocks, onClose, onUpdate }: ClockPopupProps) {
  const [now, setNow] = useState(Date.now());
  
  // Web Audio refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const beepIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);

  const stopBeeping = () => {
    if (beepIntervalRef.current) {
      clearInterval(beepIntervalRef.current);
      beepIntervalRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  };

  const startBeeping = () => {
    if (beepIntervalRef.current) return;

    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioCtxRef.current = ctx;

      const playBeep = () => {
        if (ctx.state === 'suspended') ctx.resume();
        
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'square';
        osc.frequency.setValueAtTime(880, ctx.currentTime);

        gain.gain.setValueAtTime(0, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.2, ctx.currentTime + 0.02);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.15);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start();
        osc.stop(ctx.currentTime + 0.2);
      };

      playBeep();
      beepIntervalRef.current = window.setInterval(playBeep, 500);
    } catch (e) {
      console.error('Failed to start beeping:', e);
    }
  };

  useEffect(() => {
    const hasFinishedClock = clocks.some(
      (c) => c.type !== 'stopwatch' && c.targetTime && c.targetTime <= now
    );

    if (hasFinishedClock) {
      startBeeping();
    } else {
      stopBeeping();
    }

    return () => stopBeeping();
  }, [clocks, now]);

  if (clocks.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-4">
      {clocks.map((clock) => {
        let display = '';
        let isFinished = false;
        let progress = 100;

        if (clock.type === 'stopwatch' && clock.startTime) {
          const diff = (now - clock.startTime) / 1000;
          const hrs = Math.floor(diff / 3600);
          const mins = Math.floor((diff % 3600) / 60);
          const secs = (diff % 60).toFixed(1);
          display = `${hrs > 0 ? hrs + ':' : ''}${mins.toString().padStart(2, '0')}:${secs.padStart(4, '0')}`;
        } else if (clock.targetTime) {
          const diff = (clock.targetTime - now) / 1000;
          if (diff <= 0) {
            display = "TIME'S UP!";
            isFinished = true;
            progress = 100;
          } else {
            const hrs = Math.floor(diff / 3600);
            const mins = Math.floor((diff % 3600) / 60);
            const secs = Math.floor(diff % 60);
            display = `${hrs > 0 ? hrs + ':' : ''}${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
            
            if (clock.originalDuration) {
              progress = (diff * 1000 / clock.originalDuration) * 100;
            }
          }
        }

        return (
          <div
            key={clock.id}
            className={`group relative flex w-80 animate-in slide-in-from-right-8 fade-in duration-300 flex-col overflow-hidden rounded-2xl border ${
              isFinished 
                ? 'border-red-500/50 bg-red-950/80 ring-2 ring-red-500 shadow-[0_0_30px_rgba(239,68,68,0.3)]' 
                : 'border-white/10 bg-slate-900/90 shadow-2xl'
            } backdrop-blur-xl transition-all duration-500`}
          >
            <div className="flex items-center justify-between p-4 pb-2">
              <div className="flex flex-col gap-0.5">
                <span className={`text-[10px] font-bold uppercase tracking-wider ${
                  isFinished ? 'text-red-200' : 'text-jarvis-cyan/80'
                }`}>
                  {clock.type}
                </span>
                <span className="text-sm font-medium text-white/90 truncate w-40">
                  {clock.label}
                </span>
              </div>
              <span className={`font-mono text-xl font-bold tabular-nums ${
                isFinished ? 'text-red-100 animate-pulse' : 'text-white'
              }`}>
                {display}
              </span>
            </div>

            {clock.type === 'stopwatch' && clock.laps && clock.laps.length > 0 && (
              <div className="max-h-20 overflow-y-auto px-4 py-1 font-mono text-[10px] text-white/40">
                {clock.laps.slice(-3).reverse().map((lap, i) => (
                  <div key={i} className="flex justify-between border-t border-white/5 py-1">
                    <span>Lap {clock.laps!.length - i}</span>
                    <span>{(lap / 1000).toFixed(2)}s</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 p-3 pt-1">
              {isFinished ? (
                <>
                  <button
                    onClick={() => onUpdate(clock.id, { targetTime: Date.now() + 5 * 60 * 1000, originalDuration: 5 * 60 * 1000 })}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-white/10 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    Snooze (5m)
                  </button>
                  <button
                    onClick={() => onClose(clock.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-500 text-white transition hover:bg-red-600"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                  </button>
                </>
              ) : (
                <>
                  {clock.type === 'stopwatch' && (
                    <button
                      onClick={() => {
                        const lapTime = now - (clock.startTime || now);
                        onUpdate(clock.id, { laps: [...(clock.laps || []), lapTime] });
                      }}
                      className="flex-1 rounded-lg bg-white/5 py-2 text-xs font-semibold text-white/70 transition hover:bg-white/10"
                    >
                      Lap
                    </button>
                  )}
                  {clock.type === 'timer' && clock.originalDuration && (
                     <button
                       onClick={() => onUpdate(clock.id, { targetTime: Date.now() + clock.originalDuration! })}
                       className="flex-1 rounded-lg bg-white/5 py-2 text-xs font-semibold text-white/70 transition hover:bg-white/10"
                     >
                       Reset
                     </button>
                  )}
                  <button
                    onClick={() => onClose(clock.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 text-white/40 transition hover:bg-red-500/20 hover:text-red-400"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                  </button>
                </>
              )}
            </div>
            
            {!isFinished && clock.type !== 'stopwatch' && clock.targetTime && (
                <div className="h-1 bg-white/10 w-full overflow-hidden">
                     <div 
                        className="h-full bg-jarvis-cyan shadow-[0_0_10px_rgba(0,212,255,0.5)] transition-all duration-100 ease-linear" 
                        style={{ width: `${progress}%` }} 
                    />
                </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
