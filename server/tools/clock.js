const notifier = require('node-notifier');
const path = require('path');

/**
 * Parses time strings like "in 5 minutes", "in 10 seconds", or "08:00 AM"
 * For this simplified version, we'll focus on relative durations.
 */
function parseToMs(timeStr) {
  const lower = timeStr.toLowerCase();
  const match = lower.match(/in\s+(\d+)\s+(second|minute|hour)s?/);
  if (match) {
    const num = parseInt(match[1], 10);
    const unit = match[2];
    if (unit === 'second') return num * 1000;
    if (unit === 'minute') return num * 60 * 1000;
    if (unit === 'hour') return num * 60 * 60 * 1000;
  }

  // Fallback for absolute time: Very basic parser for "HH:MM AM/PM"
  // In a real app, use a library like chrono-node or moment
  const timeMatch = lower.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/);
  if (timeMatch) {
    let hours = parseInt(timeMatch[1], 10);
    const minutes = parseInt(timeMatch[2], 10);
    const ampm = timeMatch[3];

    if (ampm === 'pm' && hours < 12) hours += 12;
    if (ampm === 'am' && hours === 12) hours = 0;

    const now = new Date();
    const target = new Date();
    target.setHours(hours, minutes, 0, 0);

    if (target < now) {
      target.setDate(target.getDate() + 1); // Tomorrow
    }
    return target.getTime() - now.getTime();
  }

  return null;
}

async function setAlarm({ time, label = 'Alarm' }) {
  const ms = parseToMs(time);
  if (!ms) {
    return { success: false, message: `Could not parse time: ${time}` };
  }

  setTimeout(() => {
    notifier.notify({
      title: 'VOXA Alarm',
      message: label,
      sound: true,
      wait: true,
    });
  }, ms);

  return { success: true, message: `Alarm set for ${time} (${label})`, ms };
}

async function setTimer({ duration, label = 'Timer' }) {
  const ms = parseToMs(`in ${duration}`); // Re-use parser
  if (!ms) {
    return { success: false, message: `Could not parse duration: ${duration}` };
  }

  setTimeout(() => {
    notifier.notify({
      title: 'VOXA Timer',
      message: `${label} is up!`,
      sound: true,
      wait: true,
    });
  }, ms);

  return { success: true, message: `Timer set for ${duration} (${label})`, ms };
}

let stopwatchStartTime = null;

async function setStopwatch({ action }) {
  if (action === 'start') {
    stopwatchStartTime = Date.now();
    return { success: true, message: 'Stopwatch started.' };
  }
  if (action === 'stop') {
    if (!stopwatchStartTime) return { success: false, message: 'Stopwatch not running.' };
    const elapsed = (Date.now() - stopwatchStartTime) / 1000;
    stopwatchStartTime = null;
    return { success: true, message: `Stopwatch stopped. Elapsed: ${elapsed.toFixed(2)} seconds.` };
  }
  if (action === 'reset') {
    stopwatchStartTime = null;
    return { success: true, message: 'Stopwatch reset.' };
  }
  return { success: false, message: `Unknown action: ${action}` };
}

async function setReminder() {
  return { success: false, message: 'Please use set_alarm or set_timer for now.' };
}

async function listReminders() {
  return { success: false, message: 'Listing reminders not yet implemented.' };
}

module.exports = { setAlarm, setTimer, setStopwatch, setReminder, listReminders };
