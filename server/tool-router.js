const { getWeather } = require('./tools/weather');
const { orderBlinkit } = require('./tools/blinkit');
const { sendSMS, makeCall, sendWhatsApp } = require('./tools/twilio');
const { sendEmail, readEmails, listEmails } = require('./tools/gmail');
const { setAlarm, setTimer, setStopwatch } = require('./tools/clock');

async function runTool(name, input) {
  switch (name) {
    case 'get_weather':
      return getWeather(input || {});
    case 'order_blinkit':
      return orderBlinkit(input || {});
    case 'send_sms':
      return sendSMS(input || {});
    case 'make_call':
      return makeCall(input || {});
    case 'send_whatsapp':
      return sendWhatsApp(input || {});
    case 'send_email':
      return sendEmail(input || {});
    case 'list_emails':
      return listEmails(input || {});
    case 'set_alarm':
      return setAlarm(input || {});
    case 'set_timer':
      return setTimer(input || {});
    case 'set_stopwatch':
      return setStopwatch(input || {});
    case "read_emails":
      return readEmails(input || {});
    default:
      return { success: false, message: `Unknown tool "${name}"` };
  }
}

module.exports = { runTool };
