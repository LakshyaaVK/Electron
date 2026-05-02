const fs = require('fs');
const OpenAI = require('openai');

async function transcribeWithOpenAI(filePath, apiKey) {
  const client = new OpenAI({ apiKey });
  const transcription = await client.audio.transcriptions.create({
    file: fs.createReadStream(filePath),
    model: 'whisper-1',
    language: 'en',
  });
  return transcription.text || '';
}

/**
 * Groq OpenAI-compatible speech API.
 * Uses the official OpenAI SDK with baseURL — Node `fetch`+`Blob` multipart was causing
 * "could not process file - is it a valid media file?" for many WebM captures.
 */
async function transcribeWithGroq(filePath) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) throw new Error('GROQ_API_KEY missing');

  const st = fs.statSync(filePath);
  if (st.size < 300) {
    throw new Error(
      'Recording is too short or empty — hold the mic, speak for 1–2 seconds, then stop.',
    );
  }

  const client = new OpenAI({
    apiKey,
    baseURL: 'https://api.groq.com/openai/v1',
  });

  const transcription = await client.audio.transcriptions.create({
    file: fs.createReadStream(filePath),
    model: process.env.GROQ_WHISPER_MODEL?.trim() || 'whisper-large-v3',
    language: 'en',
  });
  return transcription.text || '';
}

/**
 * @param {string} filePath Temp path to webm/opus recording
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
