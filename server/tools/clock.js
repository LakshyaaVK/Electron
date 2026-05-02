const reminders = [];

async function setReminder({ title, time }) {
  const now = new Date();
  const reminderTime = new Date();
  const [timePart, modifier] = time.split(' ');
  let [hours, minutes] = timePart.split(':').map(Number);
  if (modifier === 'PM' && hours !== 12) hours += 12;
  if (modifier === 'AM' && hours === 12) hours = 0;
  reminderTime.setHours(hours, minutes || 0, 0, 0);
  const delay = reminderTime - now;
  if (delay <= 0) {
    return { success: false, message: 'That time has already passed today!' };
  }
  setTimeout(() => {
    console.log('REMINDER: ' + title);
    const { exec } = require('child_process');
    exec('powershell -c "[console]::beep(1000,2000)"');
  }, delay);
  reminders.push({ title, time });
  return { success: true, message: 'Reminder set for ' + time + ': ' + title };
}

async function setAlarm({ time, label }) {
  return setReminder({ title: label || 'Alarm', time });
}

async function listReminders() {
  if (reminders.length === 0) {
    return { success: true, reminders: [], message: 'No reminders set.' };
  }
  return { success: true, reminders };
}

module.exports = { setReminder, setAlarm, listReminders };
