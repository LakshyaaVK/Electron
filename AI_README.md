# Voice Agent Desktop — AI Handoff Document

This file documents the Voice Agent desktop app (`voice-agent/`) so any model or developer can continue without losing context.

## START HERE

- **Implemented:** Electron + Vite + React + TypeScript + Tailwind, Express on **`PORT`** (default **`3001`**), Electron loads the Vite dev URL (`http://localhost:5173`) when unpackaged (`electron/main.js`); production builds use **`dist`** when you wire packaged loading accordingly.
- **Mic path:** **`MediaRecorder`** → `multipart/form-data` (`audio`) → **`POST /api/transcribe`** → **`server/whisper.js`** (Groq Whisper first, OpenAI Whisper fallback).
- **Agent path:** Renderer **`POST /api/agent`** `{ transcript }` → **`server/agent.js`** — **Gemini** function calling when **`GEMINI_API_KEY`** is set, else **Groq** chat + tools → SSE to UI → **`speechSynthesis`** TTS.

Setup: copy **`.env.example`** → **`.env`**, `npm install`, then **`npm start`** (API + Vite + Electron via `concurrently`; Electron waits on port **5173** with `wait-on`).

Optional: `npx playwright install chromium` when Playwright-backed tools are implemented beyond stubs.

## Project purpose

Local-first Electron app: user speaks → STT → **Gemini or Groq** with tool calls → SSE action log → browser TTS. Bookings and sensitive flows stop before payment/OTP; configurable personal hints live in `.env` only — do not hardcode PII.

## Tech stack

| Layer | Choice |
|--------|--------|
| Shell | Electron (`electron/main.js`) |
| UI | React 18, TypeScript, Tailwind, Vite |
| API | Express (`server/index.js`) |
| LLM | `@google/generative-ai` (**Gemini**, `GEMINI_MODEL` default `gemini-2.0-flash`) or Groq OpenAI-compatible chat (`GROQ_MODEL`) |
| STT | **Groq Whisper** (`GROQ_WHISPER_MODEL`, default `whisper-large-v3`) via OpenAI SDK + `baseURL` `https://api.groq.com/openai/v1`; **`OPENAI_API_KEY`** enables OpenAI **`whisper-1`** fallback if Groq errors |
| STT (no keys) | Web Speech **`SpeechRecognition`** when `/api/config` reports `transcriptionMode: browser` (fragile in Electron — prefer **`GROQ_API_KEY`)** |
| TTS | Renderer `speechSynthesis` (warm voices on load in `App.tsx`) |
| Automation | Playwright + playwright-extra + stealth (present in deps; most tool files still stubs) |
| Google | `googleapis` + OAuth env vars (`tools/gmail.js`, `calendar.js`, etc. — largely stubs) |
| Reminders | `node-cron` + `node-notifier` (wired for future use) |

Renderer API base: `import.meta.env.VITE_API_URL` or **`http://localhost:3001`** (`MicButton.tsx`).

## Folder structure (contract)

```
voice-agent/
├── electron/main.js
├── server/
│   ├── index.js           # Express, multer uploads, /health, /api/config, /api/transcribe, /api/agent
│   ├── whisper.js        # transcribeFromPath — Groq first, OpenAI fallback
│   ├── agent.js          # Gemini / Groq SSE stream
│   ├── tools-registry.js
│   ├── tool-router.js
│   ├── session-manager.js
│   └── tools/*.js        # weather real; others mostly stubs
├── src/
├── data/sessions/        # gitignored runtime (Playwright persistence when used)
├── .env                  # gitignored — use .env.example
├── package.json
└── vite.config.ts
```

## Environment variables

Prefer **`.env.example`** as the checklist. Highlights:

| Variable | Role |
|---------|------|
| `GEMINI_API_KEY` | Primary agent backend when set |
| `GEMINI_MODEL` | e.g. `gemini-2.0-flash` |
| `GROQ_API_KEY` | Groq Whisper (STT) + agent fallback when no Gemini |
| `GROQ_WHISPER_MODEL` | Default `whisper-large-v3` |
| `GROQ_MODEL` | e.g. `llama-3.3-70b-versatile` |
| `OPENAI_API_KEY` | OpenAI Whisper if Groq STT fails, or sole STT if no Groq |
| `OPENWEATHER_API_KEY` | Else weather uses **wttr.in** |
| `PORT` | API port, default **3001** |

Google OAuth trio, `AMADEUS_*`, `USER_*`: for future/live tools — see stubs under `server/tools/`.

## Runtime flow

1. **`GET /api/config`** — `transcriptionMode` (`whisper` \| `browser`), `transcriptionBackend` (`groq` \| `openai` \| implied browser), `agentBackend` (`gemini` \| `groq` \| `none`), `weatherSource` (`openweather` \| `wttr`). **Groq STT precedence matches `whisper.js`:** if **`GROQ_API_KEY`** is set, Whisper path is Groq even if OpenAI is also configured.
2. **`POST /api/transcribe`** — field **`audio`**; Multer saves to OS temp **`voice-agent/`** dir with **`crypto.randomUUID()`** + extension derived from MIME / original name (`.webm`, `.ogg`, `.m4a`).
3. **`server/whisper.js`** — reads file into buffer, **`OpenAI.toFile(buffer, basename, { type })`** with explicit MIME (`audio/webm`, `audio/ogg`, `audio/mp4`) for stable multipart to Groq; rejects uploads **\< ~400 bytes** server-side with a friendly error.
4. **`POST /api/agent`** — SSE: `tool_start`, `tool_done`, `screenshot`, `response`, `error`; **Gemini** or **Groq** tool loop; in-memory Gemini `contents` / Groq turns trimmed (**~40** content items helper in agent).
5. **`get_weather`** — implemented (`server/tools/weather.js`); router dispatches via `tool-router.js`.
6. **Session manager** — stub for shared Playwright context (`session-manager.js`).

Do not remove or rename SSE **`type`** values the frontend parses without updating `MicButton.tsx` / consumers.

## Recording & Groq Whisper reliability

Intermittent **Groq `400 ... valid media file`** was addressed end-to-end:

| Layer | Behavior |
|--------|-----------|
| **Client** (`MicButton.tsx`) | **`MediaRecorder.start()`** with **no timeslice** — one `dataavailable`/blob on **`stop`** (concatenating timesliced chunks produced bad WebM for Groq). **On `stop`:** copy chunks → build **`Blob`** → stop tracks → clear recorder refs → **`stopVisual()`** (close `AudioContext`) **after** blob assembly — avoids truncating encoded audio. **`AudioContext.resume()`** after creation. Mime preference order: **`audio/webm;codecs=opus`**, **`audio/webm`**, **`audio/mp4`**, **`audio/ogg;codecs=opus`**. Client skips upload if **\< 512 bytes**. |
| **Server** (`index.js`) | Unique temp filenames **`${uuid}${ext}`** so concurrent uploads cannot clobber paths. |
| **Server** (`whisper.js`) | Buffer + **`toFile`** instead of streaming the file handle only. |

If STT still fails occasionally, log **`fs.stat`** size on failing paths and verify the user speaks **1–2+ seconds** before stop.

## UI contract

- Status: **`idle`** | **`listening`** | **`thinking`** | **`speaking`**.
- Mic hint line reflects **`/api/config`**: Whisper vs browser STT and agent backend.
- Action log: emoji + message + timestamp; variants **`progress`** / **`done`** / **`failed`** (Tailwind cues).
- Screenshots from SSE **`screenshot`** events when automation returns base64 images.

## Playwright rules (when implemented)

Shared browser/context; **`getPage`**, **`takeScreenshot`**, **`saveSessions`**. Prefer env-driven selectors; retries and fallbacks; visible browser acceptable for demos.

## Implementation status

| Area | Status |
|------|--------|
| Shell + UI + mic + SSE + TTS | Working |
| **STT** | Groq Whisper + OpenAI fallback; browser STT when no Whisper keys |
| **Agent** | Gemini primary; Groq fallback |
| **Weather** | `get_weather` — wttr.in default; OpenWeather optional |
| **Other `server/tools/*`** | Mostly stubs (Amazon, Blinkit, calendar, gmail, …) |
| **Session manager** | Stub |

**Practical demo keys:** **`GROQ_API_KEY`** from [Groq Console](https://console.groq.com/) covers **Groq Whisper** and the **Groq** agent path. Add **`GEMINI_API_KEY`** for the preferred Gemini agent.

## Commands

| Command | Purpose |
|---------|---------|
| `npm start` | API (**3001**) + Vite (**5173**) + Electron |
| `npm run server` | Express only |
| `npm run dev` | Vite only |
| `npm run electron` | Electron only (UI must be reachable) |
| `npm run build` | Vite production build to **`dist`** |

Tailwind is pinned to **`^3.4.x`** — v4 would need PostCSS/`@tailwindcss/postcss` changes.

## Continuation checklist for a new AI

1. Read this file and the product spec (demos, full tool list, system prompt tweaks).
2. Preserve SSE shapes and `/api/config` fields unless the frontend is updated in lockstep.
3. Match existing code style; avoid unrelated refactors in the same PR.
4. Flesh out tools incrementally via **`tools-registry.js`** / **`tool-router.js`** / **`server/tools/`**.
5. Keep payment-sensitive flows gated before OTP/payment.

## System prompt (JARVIS)

Defined in **`server/agent.js`** (`SYSTEM` constant): concise spoken replies (**≤ ~2 sentences**), parallel independent tools where applicable, weather and future tools wired through the same SSE pattern.

---

*Last updated: May 2026 — Gemini/SSE agent + Groq Whisper/OpenAI STT buffer uploads, Multer UUID temp files, single-blob `MediaRecorder` + safe `AudioContext` teardown on `stop`.*
