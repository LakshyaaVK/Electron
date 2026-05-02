import { useCallback, useEffect, useRef, useState } from 'react';
import { ActionLog } from './components/ActionLog';
import { AgentResponse } from './components/AgentResponse';
import { MicButton } from './components/MicButton';
import { ScreenshotViewer } from './components/ScreenshotViewer';
import { StatusBar } from './components/StatusBar';
import { TranscriptPanel } from './components/TranscriptPanel';
import { ClockPopup } from './components/ClockPopup';
import type { AgentStatus, LogEntry, LogVariant, ClockItem } from './types';

export default function App() {
  const [status, setStatus] = useState<AgentStatus>('idle');
  const [transcript, setTranscript] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [agentText, setAgentText] = useState('');
  const [speakingWords, setSpeakingWords] = useState<string[]>([]);
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [clocks, setClocks] = useState<ClockItem[]>([]);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);

  useEffect(() => {
    const pickVoice = () => {
      const voices = speechSynthesis.getVoices();
      voiceRef.current =
        voices.find((v) => v.lang.startsWith('en') && /premium|natural|Samantha/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith('en-US')) ||
        voices.find((v) => v.lang.startsWith('en')) ||
        voices[0] ||
        null;
    };
    pickVoice();
    speechSynthesis.addEventListener('voiceschanged', pickVoice);
    return () => speechSynthesis.removeEventListener('voiceschanged', pickVoice);
  }, []);

  const pushLog = useCallback((emoji: string, text: string, variant: LogVariant) => {
    setLogs((prev) => [
      ...prev,
      { id: window.crypto.randomUUID(), emoji, text, variant, ts: Date.now() },
    ]);
  }, []);

  const addScreenshot = useCallback((b64: string) => {
    setScreenshots((prev) => [...prev.slice(-5), b64]);
  }, []);

  const getPreferredVoice = useCallback(() => voiceRef.current, []);

  const addClock = useCallback((type: 'alarm' | 'timer' | 'stopwatch', label: string, ms?: number) => {
    const id = window.crypto.randomUUID();
    const now = Date.now();
    setClocks((prev) => [
      ...prev,
      {
        id,
        label,
        type,
        targetTime: ms ? now + ms : undefined,
        startTime: type === 'stopwatch' ? now : undefined,
        originalDuration: type === 'timer' ? ms : undefined,
      },
    ]);
  }, []);

  const removeClock = useCallback((id: string) => {
    setClocks((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const updateClock = useCallback((id: string, updates: Partial<ClockItem>) => {
    setClocks((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  }, []);

  return (
    <div className="flex min-h-full flex-col bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.14),transparent_55%),radial-gradient(ellipse_at_bottom,_rgba(0,212,255,0.1),transparent_50%)] px-6 py-6 text-[#f0f0f0]">
      <header className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[0.08em] text-white drop-shadow-[0_0_18px_rgba(0,212,255,0.35)]">
            VOICE AGENT
          </h1>
          <p className="mt-1 font-mono text-xs text-jarvis-muted">
            Local Electron • Express • React • SSE
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBar status={status} />
          <button
            type="button"
            className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 font-mono text-xs uppercase tracking-wider text-jarvis-muted transition hover:border-jarvis-cyan/35 hover:text-jarvis-cyan"
            onClick={() =>
              pushLog('⚙️', 'Settings panel ships with OAuth & API checklist.', 'progress')
            }
          >
            Settings
          </button>
        </div>
      </header>

      <main className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
        <TranscriptPanel text={transcript} />
        <MicButton
          status={status}
          setStatus={setStatus}
          pushLog={pushLog}
          setTranscript={setTranscript}
          setAgentText={setAgentText}
          setSpeakingWords={setSpeakingWords}
          addScreenshot={addScreenshot}
          getPreferredVoice={getPreferredVoice}
          onClockEvent={addClock}
        />
        <ActionLog entries={logs} />
      </main>

      <ClockPopup clocks={clocks} onClose={removeClock} onUpdate={updateClock} />

      <footer className="mt-5 space-y-0">
        <AgentResponse text={agentText} speakingWords={speakingWords} status={status} />
        <ScreenshotViewer shots={screenshots} />
      </footer>
    </div>
  );
}
