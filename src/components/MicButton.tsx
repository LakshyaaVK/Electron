import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentStatus, LogVariant } from '../types';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001';

type TxMode = 'whisper' | 'browser';

function pickMimeType(): string | undefined {
  /** Prefer mp4/aac on some Chromium builds — fewer invalid-container issues for STT APIs. */
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c;
  }
  return undefined;
}

async function parseSSE(
  body: ReadableStream<Uint8Array> | null,
  handlers: {
    onJson: (obj: Record<string, unknown>) => void;
  },
) {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const chunk of parts) {
      const lines = chunk.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const raw = line.replace(/^data:\s*/, '').trim();
        if (!raw) continue;
        try {
          const obj = JSON.parse(raw) as Record<string, unknown>;
          handlers.onJson(obj);
        } catch {
          /* ignore partial */
        }
      }
    }
  }
}

interface MicButtonProps {
  status: AgentStatus;
  setStatus: (s: AgentStatus) => void;
  pushLog: (emoji: string, text: string, variant: LogVariant) => void;
  setTranscript: (t: string) => void;
  setAgentText: (t: string) => void;
  setSpeakingWords: (words: string[]) => void;
  addScreenshot: (b64: string) => void;
  getPreferredVoice: () => SpeechSynthesisVoice | null;
  onClockEvent?: (type: 'alarm' | 'timer' | 'stopwatch', label: string, ms?: number) => void;
}

export function MicButton({
  status,
  setStatus,
  pushLog,
  setTranscript,
  setAgentText,
  setSpeakingWords,
  addScreenshot,
  getPreferredVoice,
  onClockEvent,
}: MicButtonProps) {
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: 40 }, () => 4));
  const [txMode, setTxMode] = useState<TxMode>('whisper');
  const [agentBackend, setAgentBackend] = useState<string>('unknown');
  const [sttBackend, setSttBackend] = useState<string>('unknown');
  const [inputText, setInputText] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>();

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const browserWaveTimerRef = useRef<number>();
  const browserGotResultRef = useRef(false);
  const suppressBrowserEndWarningRef = useRef(false);

  useEffect(() => {
    fetch(`${API_BASE}/api/config`)
      .then((r) => r.json())
      .then(
        (d: {
          transcriptionMode?: string;
          agentBackend?: string;
          transcriptionBackend?: string;
        }) => {
          setTxMode(d.transcriptionMode === 'browser' ? 'browser' : 'whisper');
          if (d.agentBackend) setAgentBackend(d.agentBackend);
          if (d.transcriptionBackend) setSttBackend(d.transcriptionBackend);
        },
      )
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (status !== 'listening' || txMode !== 'browser') return;
    browserWaveTimerRef.current = window.setInterval(() => {
      setBars(Array.from({ length: 40 }, () => 6 + Math.random() * 46));
    }, 72);
    return () => {
      if (browserWaveTimerRef.current) clearInterval(browserWaveTimerRef.current);
    };
  }, [status, txMode]);

  const stopVisual = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    analyserRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => undefined);
    }
    audioCtxRef.current = null;
    setBars(Array.from({ length: 40 }, () => 4));
  }, []);

  const loopWaveform = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      analyser.getByteFrequencyData(data);
      const step = Math.floor(data.length / 40);
      const next = Array.from({ length: 40 }, (_, i) => {
        let sum = 0;
        for (let j = 0; j < step; j++) sum += data[i * step + j] ?? 0;
        const avg = sum / Math.max(step, 1);
        return Math.max(4, (avg / 255) * 56);
      });
      setBars(next);
      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
  }, []);

  const speak = useCallback(
    (text: string) => {
      const utter = new SpeechSynthesisUtterance(text);
      const v = getPreferredVoice();
      if (v) utter.voice = v;
      utter.rate = 1.02;
      utter.pitch = 1;
      const words = text.split(/\s+/).filter(Boolean);
      let idx = 0;
      utter.onboundary = (ev) => {
        if (ev.name === 'word') {
          idx = Math.min(idx + 1, words.length);
          setSpeakingWords(words.slice(0, idx));
        }
      };
      utter.onstart = () => {
        setStatus('speaking');
        setSpeakingWords([]);
      };
      utter.onend = () => {
        setSpeakingWords(words);
        setStatus('idle');
      };
      utter.onerror = () => {
        setStatus('idle');
      };
      speechSynthesis.cancel();
      speechSynthesis.speak(utter);
    },
    [getPreferredVoice, setSpeakingWords, setStatus],
  );

  const runAgent = useCallback(
    async (transcript: string) => {
      setStatus('thinking');
      setAgentText('');
      try {
        const res = await fetch(`${API_BASE}/api/agent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transcript }),
        });
        if (!res.ok) {
          pushLog('❌', `Agent HTTP ${res.status}`, 'failed');
          setStatus('idle');
          return;
        }
        let finalText = '';
        await parseSSE(res.body, {
          onJson: (evt) => {
            const type = evt.type as string;
            if (type === 'tool_start') {
              const tool = String(evt.tool ?? 'tool');
              pushLog('🔍', `${tool} started…`, 'progress');
            }
            if (type === 'tool_done') {
              const tool = String(evt.tool ?? 'tool');
              const resObj = (evt.result ?? {}) as any;
              pushLog('✅', `${tool} completed`, 'done');

              if (onClockEvent) {
                if (tool === 'set_timer') onClockEvent('timer', resObj.label || 'Timer', resObj.ms);
                if (tool === 'set_alarm') onClockEvent('alarm', resObj.label || 'Alarm', resObj.ms);
                if (tool === 'set_stopwatch' && resObj.message?.includes('started')) {
                  onClockEvent('stopwatch', 'Stopwatch');
                }
              }
            }
            if (type === 'screenshot' && typeof evt.image === 'string') {
              addScreenshot(evt.image);
            }
            if (type === 'response' && typeof evt.text === 'string') {
              finalText = evt.text;
              setAgentText(finalText);
            }
            if (type === 'error') {
              pushLog('❌', String(evt.message ?? 'Agent error'), 'failed');
            }
          },
        });
        if (finalText) speak(finalText);
        else setStatus('idle');
      } catch (e) {
        pushLog('❌', String(e), 'failed');
        setStatus('idle');
      }
    },
    [addScreenshot, pushLog, setAgentText, setStatus, speak],
  );

  const startBrowserRecognition = useCallback(() => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      pushLog('❌', 'Browser speech recognition is not available.', 'failed');
      setStatus('idle');
      return;
    }
    browserGotResultRef.current = false;
    suppressBrowserEndWarningRef.current = false;

    const speechErrorHint = (code: string) => {
      switch (code) {
        case 'network':
          return 'Web Speech failed (often in Electron). Use GROQ_API_KEY for Groq Whisper instead.';
        case 'not-allowed':
          return 'Microphone permission denied for speech recognition.';
        case 'no-speech':
          return 'No speech detected — try again.';
        case 'audio-capture':
          return 'No microphone — check system input.';
        default:
          return `Speech recognition error: ${code}`;
      }
    };

    const rec = new Ctor();
    recognitionRef.current = rec;
    rec.lang = 'en-US';
    rec.continuous = false;
    rec.interimResults = false;

    rec.onresult = (event: SpeechRecognitionEvent) => {
      browserGotResultRef.current = true;
      const t = event.results[0]?.[0]?.transcript?.trim() ?? '';
      setTranscript(t);
      pushLog('✅', 'Browser transcription ready', 'done');
      if (t) void runAgent(t);
      else {
        pushLog('❌', 'Empty transcription', 'failed');
        setStatus('idle');
      }
    };

    rec.onerror = (event: SpeechRecognitionErrorEvent) => {
      suppressBrowserEndWarningRef.current = true;
      if (event.error === 'aborted') {
        setStatus('idle');
        return;
      }
      pushLog('❌', speechErrorHint(event.error), 'failed');
      setStatus('idle');
    };

    rec.onend = () => {
      recognitionRef.current = null;
      const suppress = suppressBrowserEndWarningRef.current;
      suppressBrowserEndWarningRef.current = false;
      if (!browserGotResultRef.current && !suppress) {
        pushLog('⚠️', 'No speech captured — try again.', 'failed');
        setStatus('idle');
      }
    };

    try {
      setStatus('listening');
      rec.start();
    } catch (e) {
      suppressBrowserEndWarningRef.current = true;
      pushLog('❌', String(e), 'failed');
      setStatus('idle');
    }
  }, [pushLog, runAgent, setStatus, setTranscript]);

  const stopRecording = useCallback(async () => {
    if (txMode === 'browser') {
      suppressBrowserEndWarningRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
      browserGotResultRef.current = false;
      setStatus('idle');
      return;
    }
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') return;
    rec.stop();
  }, [setStatus, txMode]);

  const startRecording = useCallback(async () => {
    if (txMode === 'browser') {
      startBrowserRecognition();
      return;
    }

    try {
      chunksRef.current = [];
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        /** Build Blob before touching WebAudio/tracks — closing AudioContext first can sporadically
         * truncate MediaRecorder output on Electron/Chromium. */
        const mime = rec.mimeType || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const snapshot = [...chunksRef.current];
        chunksRef.current = [];
        const blob = new Blob(snapshot, { type: mime });

        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        mediaRecorderRef.current = null;

        stopVisual();
        setStatus('thinking');

        if (blob.size < 512) {
          pushLog('❌', 'Recording too short — speak for 1–2 seconds, then tap stop.', 'failed');
          setStatus('idle');
          return;
        }
        pushLog('🎙️', 'Sending audio to Groq Whisper…', 'progress');
        try {
          const fd = new FormData();
          fd.append('audio', blob, `recording.${ext}`);
          const tr = await fetch(`${API_BASE}/api/transcribe`, {
            method: 'POST',
            body: fd,
          });
          const json = (await tr.json()) as { transcript?: string; error?: string };
          if (!tr.ok) {
            pushLog('❌', json.error || 'Transcription failed', 'failed');
            setStatus('idle');
            return;
          }
          const transcript = (json.transcript || '').trim();
          setTranscript(transcript);
          pushLog('✅', 'Transcription ready', 'done');
          await runAgent(transcript);
        } catch (e) {
          pushLog('❌', String(e), 'failed');
          setStatus('idle');
        }
      };
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      await ctx.resume().catch(() => undefined);
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.65;
      src.connect(analyser);
      analyserRef.current = analyser;
      setStatus('listening');
      /** Single container on stop (no timeslice) — concatenated blobs were intermittently rejected by Groq. */
      rec.start();
      loopWaveform();
    } catch (e) {
      pushLog('❌', `Microphone: ${String(e)}`, 'failed');
      setStatus('idle');
    }
  }, [
    loopWaveform,
    pushLog,
    runAgent,
    setStatus,
    setTranscript,
    startBrowserRecognition,
    stopVisual,
    txMode,
  ]);

  const onOrbClick = () => {
    if (status === 'thinking' || status === 'speaking') return;
    if (status === 'listening') {
      void stopRecording();
      return;
    }
    void startRecording();
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || status === 'thinking' || status === 'speaking') return;
    const text = inputText.trim();
    setInputText('');
    setTranscript(text);
    pushLog('⌨️', 'Text command received', 'progress');
    void runAgent(text);
  };

  useEffect(
    () => () => {
      stopVisual();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }
    },
    [stopVisual],
  );

  const orbClass =
    status === 'idle'
      ? 'from-white/10 via-slate-900 to-black shadow-[inset_0_0_40px_rgba(0,212,255,0.08)]'
      : status === 'listening'
        ? 'from-jarvis-cyan/35 via-slate-900 to-black glow-cyan'
        : status === 'thinking'
          ? 'from-jarvis-violet/45 via-slate-900 to-black glow-violet'
          : 'from-jarvis-success/35 via-slate-900 to-black glow-green';

  const label =
    status === 'idle'
      ? 'Click to speak'
      : status === 'listening'
        ? 'Listening… tap to stop'
        : status === 'thinking'
          ? 'Processing…'
          : 'Speaking…';

  const sttLabel =
    sttBackend === 'groq'
      ? 'Groq Whisper'
      : sttBackend === 'openai'
        ? 'OpenAI Whisper'
        : 'server Whisper';

  const pipelineHint =
    txMode === 'browser'
      ? `Browser STT • Agent: ${agentBackend}`
      : `Mic → ${sttLabel} • Agent: ${agentBackend}`;

  return (
    <div className="glass-panel flex h-full min-h-[320px] flex-col items-center justify-center gap-8 p-6">
      <button
        type="button"
        onClick={onOrbClick}
        disabled={status === 'thinking' || status === 'speaking'}
        className="group relative flex flex-col items-center gap-6 focus:outline-none"
        aria-label="Voice control"
      >
        {status === 'listening' && (
          <>
            <span className="absolute inline-flex h-48 w-48 rounded-full border border-jarvis-cyan/25 opacity-60 animate-pulse-ring" />
            <span className="absolute inline-flex h-56 w-56 rounded-full border border-jarvis-cyan/15 opacity-40 animate-pulse-ring [animation-delay:200ms]" />
          </>
        )}
        {status === 'thinking' && (
          <span
            className="pointer-events-none absolute h-56 w-56 rounded-full bg-[conic-gradient(from_0deg,rgba(124,58,237,0.95),transparent,rgba(0,212,255,0.85),rgba(124,58,237,0.95))] opacity-45 blur-[1px] animate-spin-slow"
            aria-hidden
          />
        )}
        <div
          className={`relative flex h-44 w-44 items-center justify-center rounded-full bg-gradient-to-br transition-all duration-500 ${orbClass} ${
            status === 'speaking' ? 'animate-pulse' : ''
          }`}
        >
          <div className="absolute inset-2 rounded-full border border-white/10 bg-black/50 backdrop-blur-md" />
          <div className="relative z-10 font-display text-xs font-semibold uppercase tracking-[0.35em] text-white/85">
            JARVIS
          </div>
        </div>
        <div className="text-center">
          <p className="font-display text-sm font-semibold text-white">{label}</p>
          <p className="mt-2 font-mono text-[10px] leading-relaxed text-jarvis-muted">
            {pipelineHint}
          </p>
        </div>
      </button>

      <div className="flex h-14 w-full max-w-xs items-end justify-center gap-1">
        {bars.map((h, i) => (
          <div
            key={i}
            className={`w-1.5 rounded-full transition-[height] duration-75 ${
              status === 'listening' ? 'bg-jarvis-cyan/90' : 'bg-white/15'
            }`}
            style={{ height: `${h}px` }}
          />
        ))}
      </div>

      <form onSubmit={handleTextSubmit} className="relative w-full max-w-sm mt-4">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Type a command..."
          className="w-full rounded-2xl border border-white/10 bg-white/5 py-3 pl-5 pr-12 font-mono text-xs text-white placeholder:text-white/20 focus:border-jarvis-cyan/40 focus:bg-white/10 focus:outline-none focus:ring-1 focus:ring-jarvis-cyan/40 transition-all"
          disabled={status === 'thinking' || status === 'speaking'}
        />
        <button
          type="submit"
          className="absolute right-2 top-1.5 flex h-9 w-9 items-center justify-center rounded-xl bg-jarvis-cyan/10 text-jarvis-cyan hover:bg-jarvis-cyan/20 transition-colors disabled:opacity-30"
          disabled={!inputText.trim() || status === 'thinking' || status === 'speaking'}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 12 7-7 7 7" />
            <path d="M12 19V5" />
          </svg>
        </button>
      </form>
    </div>
  );
}
