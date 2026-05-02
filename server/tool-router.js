const { getWeather } = require('./tools/weather');

async function runTool(name, input) {
  switch (name) {
    case 'get_weather':
      return getWeather(input || {});
    default:
      return { success: false, message: `Unknown tool "${name}"` };
  }
}

module.exports = { runTool };
