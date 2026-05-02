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
