/** Tool specs in OpenAI/Groq function format (also mirrored for Gemini in server/agent.js). */
const anthropicToolSpecs = [
  {
    name: 'get_weather',
    description:
      'Get current weather conditions for a city. Use when the user asks about weather, temperature, rain, or what to wear.',
    input_schema: {
      type: 'object',
      properties: {
        city: {
          type: 'string',
          description: 'City name (e.g. Delhi, Bengaluru, Mumbai)',
        },
      },
      required: ['city'],
    },
  },
  {
    name: 'order_blinkit',
    description:
      'Order groceries from Blinkit. Searches for each item, adds to cart, and proceeds to checkout. Returns the order summary. Does NOT auto-confirm payment — the user must review and pay manually.',
    input_schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of grocery item names to order (e.g. ["milk", "bread", "eggs"])',
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'send_sms',
    description: 'Send an SMS message to a phone number using Twilio.',
    input_schema: {
      type: 'object',
      properties: {
        to: {
          type: 'string',
          description: 'Recipient phone number in E.164 format (e.g., +1234567890) or a Twilio Friendly Name (e.g., "lakshya").',
        },
        body: {
          type: 'string',
          description: 'The content of the SMS message.',
        },
      },
      required: ['to', 'body'],
    },
  },
  {
    name: 'make_call',
    description: 'Initiate a voice call and speak a message using Twilio.',
    input_schema: {
      type: 'object',
      properties: {
        to: {
          type: 'string',
          description: 'Recipient phone number in E.164 format (e.g., +1234567890) or a Twilio Friendly Name (e.g., "lakshya").',
        },
        message: {
          type: 'string',
          description: 'The message to be spoken during the call.',
        },
      },
      required: ['to', 'message'],
    },
  },
  {
    name: 'send_whatsapp',
    description: 'Send a WhatsApp message to a phone number using Twilio.',
    input_schema: {
      type: 'object',
      properties: {
        to: {
          type: 'string',
          description: 'Recipient phone number in E.164 format (e.g., +1234567890) or a Twilio Friendly Name (e.g., "lakshya").',
        },
        body: {
          type: 'string',
          description: 'The content of the WhatsApp message.',
        },
      },
      required: ['to', 'body'],
    },
  },
  {
    name: 'send_email',
    description: 'Send an email using the Gmail API.',
    input_schema: {
      type: 'object',
      properties: {
        to: {
          type: 'string',
          description: 'Recipient email address (e.g., recipient@example.com)',
        },
        subject: {
          type: 'string',
          description: 'The subject line of the email.',
        },
        body: {
          type: 'string',
          description: 'The body content of the email (HTML supported).',
        },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'list_emails',
    description: 'List the latest emails from the users inbox.',
    input_schema: {
      type: 'object',
      properties: {
        maxResults: {
          type: 'number',
          description: 'Maximum number of emails to retrieve (default 5).',
        },
        query: {
          type: 'string',
          description: 'Search query to filter emails (Gmail search syntax).',
        },
      },
    },
  },
  {
    name: "read_emails",
    description: "Read recent emails from Gmail. Use when user says check my email, read emails.",
    input_schema: {
      type: "object",
      properties: {
        count: {
          type: "number",
          description: "Number of emails to fetch, default 5"
        }
      }
    }
  },
  {
    name: 'set_alarm',
    description: 'Set an alarm for a specific time or in a relative duration.',
    input_schema: {
      type: 'object',
      properties: {
        time: {
          type: 'string',
          description: 'The time for the alarm (e.g., "08:00 AM", "in 10 minutes").',
        },
        label: {
          type: 'string',
          description: 'Optional label for the alarm (e.g., "Wake up").',
        },
      },
      required: ['time'],
    },
  },
  {
    name: 'set_timer',
    description: 'Start a countdown timer.',
    input_schema: {
      type: 'object',
      properties: {
        duration: {
          type: 'string',
          description: 'Duration for the timer (e.g., "5 minutes", "30 seconds").',
        },
        label: {
          type: 'string',
          description: 'Optional label for the timer (e.g., "Eggs").',
        },
      },
      required: ['duration'],
    },
  },
  {
    name: 'set_stopwatch',
    description: 'Start, stop, or reset the stopwatch.',
    input_schema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['start', 'stop', 'reset'],
          description: 'Action to perform on the stopwatch.',
        },
      },
      required: ['action'],
    },
  },
];

function openAiTools() {
  return anthropicToolSpecs.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.input_schema,
    },
  }));
}

module.exports = { anthropicToolSpecs, openAiTools };
