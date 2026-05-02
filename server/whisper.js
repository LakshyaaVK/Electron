const fs = require('fs');
const path = require('path');
const OpenAI = require('openai');

function mimeForBasename(filename) {
  const n = filename.toLowerCase();
  if (n.endsWith('.m4a') || n.endsWith('.mp4')) return 'audio/mp4';
  if (n.endsWith('.ogg')) return 'audio/ogg';
  return 'audio/webm';
}

/** Buffer + filename helps Groq decode (stream-only uploads occasionally fail intermittently). */
async function uploadableFile(absPath) {
  const basename = path.basename(absPath);
  const buf = fs.readFileSync(absPath);
  return OpenAI.toFile(buf, basename, { type: mimeForBasename(basename) });
}

async function transcribeWithOpenAI(filePath, apiKey) {
  const client = new OpenAI({ apiKey });
  const file = await uploadableFile(filePath);
  const transcription = await client.audio.transcriptions.create({
    file,
    model: 'whisper-1',
    language: 'en',
  });
  return transcription.text || '';
}

/**
 * Groq OpenAI-compatible speech API (buffer multipart via OpenAI SDK `toFile`).
 */
async function transcribeWithGroq(filePath) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new Error('GROQ_API_KEY missing');

  const st = fs.statSync(filePath);
  if (st.size < 400) {
    throw new Error(
      'Recording is too short or empty — hold the mic, speak for 1–2 seconds, then stop.',
    );
  }

  const client = new OpenAI({
    apiKey,
    baseURL: 'https://api.groq.com/openai/v1',
  });

  const file = await uploadableFile(filePath);
  const transcription = await client.audio.transcriptions.create({
    file,
    model: process.env.GROQ_WHISPER_MODEL?.trim() || 'whisper-large-v3',
    language: 'en',
  });
  return transcription.text || '';
}

/**
 * @param {string} filePath Temp recording path
 */
async function transcribeFromPath(filePath) {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (groqKey) {
    try {
      return await transcribeWithGroq(filePath);
    } catch (groqErr) {
      if (openaiKey) {
        console.warn('[whisper] Groq failed, falling back to OpenAI:', groqErr.message || groqErr);
        try {
          return await transcribeWithOpenAI(filePath, openaiKey);
        } catch {
          throw groqErr;
        }
      }
      throw new Error(`Groq transcription failed: ${groqErr.message || groqErr}`);
    }
  }

  if (openaiKey) {
    return transcribeWithOpenAI(filePath, openaiKey);
  }

  throw new Error(
    'No STT backend: add GROQ_API_KEY (Groq Whisper) or OPENAI_API_KEY (OpenAI Whisper) in .env.',
  );
}

module.exports = { transcribeFromPath };
