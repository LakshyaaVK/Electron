# Voice Agent Desktop — AI Handoff Document

This file documents the Voice Agentic Desktop Application (`voice-agent/`) so any model or developer can continue without losing context.

## START HERE

Begin with **PHASE 1** in the main product spec. Current implementation status is noted in **Implementation status** below.

- **Phase 1 Step 1 (done when present):** Electron + Vite + React + Tailwind UI, Express on `PORT` (default `3001`), Electron window loading the Vite dev URL when unpackaged / `dist` when packaged.
- **Phase 1 Step 2:** Mic → `MediaRecorder` (webm) → `POST /api/transcribe` → OpenAI Whisper (`server/whisper.js`).
- **Phase 1 Step 3:** Gemini (or Groq) tool loop + SSE from `POST /api/agent` (`server/agent.js`).
- **Phase 1 Step 4:** Weather tool + DEMO 1.

After each phase, run `npm install`, `npx playwright install chromium` (when Playwright is used), configure `.env`, then `npm start` (starts server + Vite + Electron per `package.json`).

## Project purpose

Local-first Electron app: user speaks → Whisper STT → **Google Gemini** (or Groq) with function calling → parallel tool execution (REST + Playwright) → SSE action log → Web Speech API TTS. Bookings stop before payment/OTP; personal data from `.env` only.

## Tech stack

| Layer | Choice |
|--------|--------|
| Shell | Electron (main: `electron/main.js`) |
| UI | React 18, TypeScript, Tailwind, Vite |
| API | Express (`server/index.js`, port `3001`) |
| LLM | `@google/generative-ai` (Gemini, default `gemini-2.0-flash`) or Groq OpenAI-compatible chat |
| STT | OpenAI `whisper-1` |
| TTS | Renderer `speechSynthesis` |
| Automation | Playwright + playwright-extra + stealth plugin |
| Google | `googleapis` + OAuth refresh token (Gmail, Calendar, Tasks) |
| Reminders | `node-cron` + `node-notifier` |

## Folder structure (contract)

```
voice-agent/
├── electron/main.js
├── server/
│   ├── index.js
│   ├── whisper.js
│   ├── agent.js
│   ├── tools-registry.js
│   ├── session-manager.js
│   └── tools/*.js
├── src/  (React)
├── data/sessions/, tasks.json, reminders.json
├── .env
├── package.json
└── vite.config.ts
```

## Environment variables

See `.env` in repo root. Agent LLM: **`GEMINI_API_KEY`** (preferred) or **`GROQ_API_KEY`**. STT: **`GROQ_API_KEY`** / **`OPENAI_API_KEY`**. Optional Google OAuth trio, `AMADEUS_*`, `OPENWEATHER_API_KEY`, `USER_*`, `PORT`.

## Runtime flow

1. **Transcribe:** Renderer posts `multipart/form-data` field `audio` to `/api/transcribe`; `server/whisper.js` prefers **Groq Whisper** when `GROQ_API_KEY` is set (model `GROQ_WHISPER_MODEL`), else OpenAI `whisper-1`.
2. **Agent:** Renderer posts `POST /api/agent` with `{ transcript }`; server streams SSE (`tool_start`, `tool_done`, `screenshot`, `response`, `error`) using Gemini function calling or Groq tools.
3. **Tools:** Defined in `tools-registry.js`; implementations in `server/tools/`; Playwright tools use `session-manager.js` (single persistent context, `./data/sessions`, `headless: false`, `slowMo: 300`).
4. **Parallelism:** Independent `tool_use` blocks should run via `Promise.all` in `agent.js`.
5. **Context:** Keep last 10 user/assistant turns in memory on the server for follow-ups.

## UI contract

- Layout: header (title, status pill, settings), three columns (Transcript | Mic | Action log), footer (Agent response + screenshot strip).
- Status: `idle` | `listening` | `thinking` | `speaking`.
- Action log lines: emoji + message + timestamp; colors: in-progress (cyan/blue), done (green), failed (red); slide-in animation.
- On load: call `speechSynthesis.getVoices()` to warm TTS.

## Playwright rules

- Shared browser/context; `getPage(name)`, `takeScreenshot`, `saveSessions`.
- Each automation returns `{ success, message, data?, screenshot? }`; retry once on selector miss; multiple fallback selectors; never hardcode user PII (use `process.env`).
- Visible browser for demo; screenshots to UI when possible.

## Google APIs

OAuth2 client with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`. Gmail: `users.messages.send`, list/read. Calendar: insert + list events. Tasks: optional sync in `tasks.js`.

## Implementation status

| Area | Status |
|------|--------|
| AI_README | Initial version |
| Phase 1 Step 1–2 | Electron + UI + **`GROQ_API_KEY`** Groq Whisper (`POST /api/transcribe`; OpenAI fallback if Groq fails and `OPENAI_API_KEY` set) |
| Free STT fallback | Browser `SpeechRecognition` only when neither Groq nor OpenAI STT keys (`GET /api/config`) |
| Phase 1 Step 3 | Gemini (`GEMINI_API_KEY`, `GEMINI_MODEL`) **or** Groq tools (`GROQ_API_KEY`) |
| Weather tool | `get_weather` — wttr.in by default (no key); optional OpenWeather |
| Other tools | Still stubs under `server/tools/*` |
| Session manager | Stub (`session-manager.js`) |

**Free demo keys:** add **`GROQ_API_KEY`** from [Groq Console](https://console.groq.com/) — powers **both** the agent (Llama tool calling) and **Groq Whisper** transcription. Weather uses **wttr.in** unless `OPENWEATHER_API_KEY` is set.

## Commands

- `npm start` — concurrently: API server, Vite dev server, Electron (waits for `http://localhost:5173` via `wait-on` so the window loads reliably).
- **Tailwind:** pinned to `^3.4.x` because Tailwind v4 expects `@tailwindcss/postcss`; upgrading later requires PostCSS config changes.
- `npm run server` — API only.
- `npm run dev` — Vite only.
- `npm run electron` — Electron only (expects UI URL reachable).

## Continuation checklist for a new AI

1. Read this file and the user’s original spec (demos, tool list, system prompt).
2. Do not remove SSE event shapes the frontend depends on.
3. Match existing code style; avoid drive-by refactors.
4. Add tools incrementally; verify with the listed DEMO commands.
5. Keep payment flows stopped one step before OTP/pay.

## System prompt (JARVIS)

Same behavioral rules as the original product spec (tools, parallel calls when independent, ≤2 sentences for spoken reply, assume reasonable defaults, report completed actions).

---

*Last updated: Gemini agent primary path + Groq fallback + Groq Whisper STT.*
