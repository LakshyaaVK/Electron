const { GoogleGenerativeAI, SchemaType } = require('@google/generative-ai');
const { openAiTools } = require('./tools-registry');
const { runTool } = require('./tool-router');

const sseWrite = (res, obj) => {
  res.write(`data: ${JSON.stringify(obj)}\n\n`);
};

const SYSTEM = `You are JARVIS — a voice-controlled personal assistant.

CRITICAL RULES:
1. ONLY use a tool if the user's request explicitly requires it (e.g., asking for weather, groceries, SMS, WhatsApp, calls, or emails).
2. For general knowledge questions (e.g., history, sports, facts), answer directly using your internal knowledge. DO NOT call tools like 'get_weather' for these questions.
3. If the user's request does not match any tool, just answer the question normally.
4. Keep spoken responses under 2 sentences.
5. For Blinkit: Always confirm the item list before ordering.
6. For SMS/WhatsApp/Calls/Emails: Confirm the recipient and content before proceeding.
7. Report facts from tools succinctly.`;

/** Gemini expects FunctionDeclaration objects with SchemaType enums. */
function geminiTools() {
  return [
    {
      functionDeclarations: [
        {
          name: 'get_weather',
          description:
            'Get current weather conditions for a city. Use when the user asks about weather, temperature, rain, or what to wear.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              city: {
                type: SchemaType.STRING,
                description: 'City name (e.g. Delhi, Bengaluru, Mumbai)',
              },
            },
            required: ['city'],
          },
        },
        {
          name: 'order_blinkit',
          description:
            'Order groceries from Blinkit. Searches for each item, adds to cart, and proceeds to checkout. Returns the order summary. Does NOT auto-confirm payment.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              items: {
                type: SchemaType.ARRAY,
                items: { type: SchemaType.STRING },
                description: 'List of grocery item names to order (e.g. ["milk", "bread", "eggs"])',
              },
            },
            required: ['items'],
          },
        },
        {
          name: 'send_sms',
          description: 'Send an SMS message to a phone number using Twilio.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              to: {
                type: SchemaType.STRING,
                description: 'Recipient phone number in E.164 format (e.g., +1234567890) or a Twilio Friendly Name (e.g., "lakshya").',
              },
              body: {
                type: SchemaType.STRING,
                description: 'The content of the SMS message.',
              },
            },
            required: ['to', 'body'],
          },
        },
        {
          name: 'make_call',
          description: 'Initiate a voice call and speak a message using Twilio.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              to: {
                type: SchemaType.STRING,
                description: 'Recipient phone number in E.164 format (e.g., +1234567890) or a Twilio Friendly Name (e.g., "lakshya").',
              },
              message: {
                type: SchemaType.STRING,
                description: 'The message to be spoken during the call.',
              },
            },
            required: ['to', 'message'],
          },
        },
        {
          name: 'send_whatsapp',
          description: 'Send a WhatsApp message to a phone number using Twilio.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              to: {
                type: SchemaType.STRING,
                description: 'Recipient phone number in E.164 format (e.g., +1234567890) or a Twilio Friendly Name (e.g., "lakshya").',
              },
              body: {
                type: SchemaType.STRING,
                description: 'The content of the WhatsApp message.',
              },
            },
            required: ['to', 'body'],
          },
        },
        {
          name: 'send_email',
          description: 'Send an email using the Gmail API.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              to: {
                type: SchemaType.STRING,
                description: 'Recipient email address (e.g., recipient@example.com)',
              },
              subject: {
                type: SchemaType.STRING,
                description: 'The subject line of the email.',
              },
              body: {
                type: SchemaType.STRING,
                description: 'The body content of the email (HTML supported).',
              },
            },
            required: ['to', 'subject', 'body'],
          },
        },
        {
          name: 'read_emails',
          description: 'Read recent emails from Gmail. Use when user says check my email, read emails.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              count: {
                type: SchemaType.NUMBER,
                description: 'Number of emails to fetch, default 5',
              },
            },
          },
        },
        {
          name: 'list_emails',
          description: 'List the latest emails from the users inbox.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              maxResults: {
                type: SchemaType.NUMBER,
                description: 'Maximum number of emails to retrieve (default 5).',
              },
              query: {
                type: SchemaType.STRING,
                description: 'Search query to filter emails (Gmail search syntax).',
              },
            },
          },
        },
        {
          name: 'set_alarm',
          description: 'Set an alarm for a specific time or in a relative duration.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              time: {
                type: SchemaType.STRING,
                description: 'The time for the alarm (e.g., "08:00 AM", "in 10 minutes").',
              },
              label: {
                type: SchemaType.STRING,
                description: 'Optional label for the alarm (e.g., "Wake up").',
              },
            },
            required: ['time'],
          },
        },
        {
          name: 'set_timer',
          description: 'Start a countdown timer.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              duration: {
                type: SchemaType.STRING,
                description: 'Duration for the timer (e.g., "5 minutes", "30 seconds").',
              },
              label: {
                type: SchemaType.STRING,
                description: 'Optional label for the timer (e.g., "Eggs").',
              },
            },
            required: ['duration'],
          },
        },
        {
          name: 'set_stopwatch',
          description: 'Start, stop, or reset the stopwatch.',
          parameters: {
            type: SchemaType.OBJECT,
            properties: {
              action: {
                type: SchemaType.STRING,
                enum: ['start', 'stop', 'reset'],
                description: 'Action to perform on the stopwatch.',
              },
            },
            required: ['action'],
          },
        },
      ],
    },
  ];
}

function trimContents(contents, maxItems = 40) {
  if (contents.length <= maxItems) return contents;
  return contents.slice(-maxItems);
}

/** @type {Array<{ role: string; parts: unknown[] }>} */
let geminiContents = [];

/** @type {unknown[]} groq-compatible chat messages */
let groqTurns = [];

async function runGeminiTools(functionCalls, res) {
  const pairs = await Promise.all(
    functionCalls.map(async (fc, idx) => {
      const name = fc.name;
      const args = fc.args || {};
      sseWrite(res, {
        type: 'tool_start',
        tool: name,
        params: args,
        timestamp: Date.now(),
      });
      let result;
      try {
        result = await runTool(name, args);
      } catch (e) {
        result = { success: false, error: String(e.message || e) };
      }
      sseWrite(res, {
        type: 'tool_done',
        tool: name,
        result,
        timestamp: Date.now(),
      });
      return {
        idx,
        part: {
          functionResponse: {
            name,
            response: result,
          },
        },
      };
    }),
  );
  pairs.sort((a, b) => a.idx - b.idx);
  return pairs.map((p) => p.part);
}

function responseText(candidate) {
  const parts = candidate?.content?.parts || [];
  let t = '';
  for (const p of parts) {
    if (p.text) t += p.text;
  }
  return t.trim();
}

function collectFunctionCalls(candidate) {
  const parts = candidate?.content?.parts || [];
  const out = [];
  for (const p of parts) {
    if (p.functionCall) out.push(p.functionCall);
  }
  return out;
}

async function streamWithGemini(transcript, res) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY missing');

  const modelId = process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash';
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: modelId,
    systemInstruction: SYSTEM,
    tools: geminiTools(),
  });

  geminiContents.push({ role: 'user', parts: [{ text: transcript }] });
  geminiContents = trimContents(geminiContents, 40);

  let contents = [...geminiContents];
  const maxLoops = 8;

  for (let loop = 0; loop < maxLoops; loop++) {
    const result = await model.generateContent({ contents });
    const cand = result.response.candidates?.[0];
    if (!cand?.content?.parts) {
      const msg = result.response.promptFeedback?.blockReason
        ? `Blocked: ${result.response.promptFeedback.blockReason}`
        : 'Empty Gemini response';
      throw new Error(msg);
    }

    const parts = cand.content.parts;
    const calls = collectFunctionCalls(cand);

    contents.push({ role: 'model', parts });
    geminiContents.push({ role: 'model', parts });

    if (!calls.length) {
      const text = responseText(cand) || 'Done.';
      sseWrite(res, {
        type: 'response',
        text,
        timestamp: Date.now(),
      });
      geminiContents = trimContents(geminiContents, 40);
      return;
    }

    const responseParts = await runGeminiTools(calls, res);
    const userFnTurn = { role: 'user', parts: responseParts };
    contents.push(userFnTurn);
    geminiContents.push(userFnTurn);
  }

  sseWrite(res, {
    type: 'response',
    text: 'Stopped after maximum tool loops — please simplify your request.',
    timestamp: Date.now(),
  });
  geminiContents = trimContents(geminiContents, 40);
}

async function runGroqTools(toolCalls, res) {
  const pairs = await Promise.all(
    toolCalls.map(async (tc, idx) => {
      let args = {};
      try {
        args = JSON.parse(tc.function.arguments || '{}');
      } catch {
        args = {};
      }
      sseWrite(res, {
        type: 'tool_start',
        tool: tc.function.name,
        params: args,
        timestamp: Date.now(),
      });
      let result;
      try {
        result = await runTool(tc.function.name, args);
      } catch (e) {
        result = { success: false, error: String(e.message || e) };
      }
      sseWrite(res, {
        type: 'tool_done',
        tool: tc.function.name,
        result,
        timestamp: Date.now(),
      });
      return { idx, tc, result };
    }),
  );
  pairs.sort((a, b) => a.idx - b.idx);
  return pairs;
}

async function streamWithGroq(transcript, res) {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) throw new Error('GROQ_API_KEY missing');
  const model = process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';

  groqTurns.push({ role: 'user', content: transcript });
  groqTurns = trimContents(groqTurns, 28);

  const maxLoops = 8;
  for (let loop = 0; loop < maxLoops; loop++) {
    const body = {
      model,
      messages: [{ role: 'system', content: SYSTEM }, ...groqTurns],
      tools: openAiTools(),
      tool_choice: 'auto',
      temperature: 0.2,
    };

    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = data?.error?.message || JSON.stringify(data).slice(0, 400);
      throw new Error(msg || `Groq HTTP ${r.status}`);
    }

    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error('Empty Groq response');

    groqTurns.push(msg);

    const toolCalls = msg.tool_calls || [];
    if (!toolCalls.length) {
      const text = (msg.content || '').trim();
      sseWrite(res, {
        type: 'response',
        text: text || 'Done.',
        timestamp: Date.now(),
      });
      groqTurns = trimContents(groqTurns, 28);
      return;
    }

    const ordered = await runGroqTools(toolCalls, res);
    for (const { tc, result } of ordered) {
      groqTurns.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(result),
      });
    }
  }

  sseWrite(res, {
    type: 'response',
    text: 'Stopped after maximum tool loops — please simplify your request.',
    timestamp: Date.now(),
  });
  groqTurns = trimContents(groqTurns, 28);
}

/**
 * @param {string} transcript
 * @param {unknown[]} _history reserved for client-provided memory later
 * @param {import('express').Response} res
 */
async function streamAgentResponse(transcript, _history, res) {
  const text = (transcript || '').trim();
  if (!text) {
    sseWrite(res, { type: 'error', message: 'Empty transcript', timestamp: Date.now() });
    return;
  }

  try {
    if (process.env.GEMINI_API_KEY?.trim()) {
      await streamWithGemini(text, res);
      return;
    }
    if (process.env.GROQ_API_KEY?.trim()) {
      await streamWithGroq(text, res);
      return;
    }
    sseWrite(res, {
      type: 'error',
      message:
        'No LLM key: add GEMINI_API_KEY (Google Gemini) or GROQ_API_KEY in .env.',
      timestamp: Date.now(),
    });
  } catch (e) {
    console.error('[agent]', e);
    sseWrite(res, {
      type: 'error',
      message: String(e.message || e),
      timestamp: Date.now(),
    });
  }
}

module.exports = { streamAgentResponse };
