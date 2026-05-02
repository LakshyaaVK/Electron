const { getWeather } = require('./tools/weather');
const { orderBlinkit } = require('./tools/blinkit');
const { sendSMS, makeCall, sendWhatsApp } = require('./tools/twilio');
const { setAlarm } = require('./tools/clock');
const { createTask, listTasks } = require('./tools/tasks');
const { sendEmail, readEmails, listEmails } = require('./tools/gmail');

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
    case 'set_alarm':
      return setAlarm(input || {});
    case 'create_task':
      return createTask(input || {});
    case 'list_tasks':
      return listTasks();
    case 'set_reminder':
      return setReminder(input || {});
    case 'list_reminders':
      return listReminders();
    case 'send_email':
      return sendEmail(input || {});
    case 'read_emails':
      return readEmails(input || {});
    case 'list_emails':
      return listEmails(input || {});
    default:
      return { success: false, message: "Unknown tool: " + name };
  }
}

module.exports = { runTool };
