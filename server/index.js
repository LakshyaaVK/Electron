require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const { transcribeFromPath } = require('./whisper');
const { streamAgentResponse } = require('./agent');

const PORT = Number(process.env.PORT) || 3001;
const app = express();

const uploadDir = path.join(require('os').tmpdir(), 'voice-agent');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

function extForUpload(file) {
  const m = (file.mimetype || '').toLowerCase();
  const fromName = path.extname(file.originalname || '');
  if (fromName && fromName !== '.') return fromName;
  if (m.includes('mp4') || m.includes('m4a')) return '.m4a';
  if (m.includes('ogg')) return '.ogg';
  return '.webm';
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    /** Unique name avoids clashes when two uploads land in the same millisecond (corrupted STT reads). */
    filename: (_req, file, cb) =>
      cb(null, `${crypto.randomUUID()}${extForUpload(file)}`),
  }),
});

app.use(
  cors({
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
  }),
);
app.use(express.json({ limit: '2mb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, port: PORT });
});

app.get('/api/config', (_req, res) => {
  const openai = Boolean(process.env.OPENAI_API_KEY?.trim());
  const groq = Boolean(process.env.GROQ_API_KEY?.trim());

  let agentBackend = 'none';
  if (process.env.GEMINI_API_KEY?.trim()) agentBackend = 'gemini';
  else if (groq) agentBackend = 'groq';

  /** Groq Whisper takes precedence when both keys exist (matches server/whisper.js). */
  let transcriptionBackend = 'browser';
  let transcriptionMode = 'browser';
  if (groq) {
    transcriptionBackend = 'groq';
    transcriptionMode = 'whisper';
  } else if (openai) {
    transcriptionBackend = 'openai';
    transcriptionMode = 'whisper';
  }

  res.json({
    transcriptionMode,
    transcriptionBackend,
    agentBackend,
    weatherSource: process.env.OPENWEATHER_API_KEY?.trim() ? 'openweather' : 'wttr',
  });
});

app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
  const tmpPath = req.file?.path;
  if (!tmpPath) {
    return res.status(400).json({ error: 'Missing audio file (field: audio)' });
  }
  try {
    const transcript = await transcribeFromPath(tmpPath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      /* ignore */
    }
    return res.json({ transcript });
  } catch (err) {
    try {
      if (tmpPath) fs.unlinkSync(tmpPath);
    } catch {
      /* ignore */
    }
    console.error('[transcribe]', err);
    return res.status(500).json({ error: err.message || 'Transcription failed' });
  }
});

app.post('/api/agent', async (req, res) => {
  const transcript = req.body?.transcript ?? req.body?.message ?? '';
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  try {
    await streamAgentResponse(transcript, req.body?.history ?? [], res);
  } catch (e) {
    res.write(`data: ${JSON.stringify({ type: 'error', message: String(e.message || e) })}\n\n`);
  }
  res.end();
});

app.listen(PORT, () => {
  console.log(`[voice-agent] API http://localhost:${PORT}`);
});
