const { getWeather } = require('./tools/weather');
const { orderBlinkit } = require('./tools/blinkit');

async function runTool(name, input) {
  switch (name) {
    case 'get_weather':
      return getWeather(input || {});
    case 'order_blinkit':
      return orderBlinkit(input || {});
    default:
      return { success: false, message: `Unknown tool "${name}"` };
  }
}

module.exports = { runTool };
