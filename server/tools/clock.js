async function setReminder() {
  return { success: false, message: 'Clock/reminders not wired (Phase 2 Step 7)' };
}

async function setAlarm() {
  return { success: false, message: 'Alarm not wired (Phase 2 Step 7)' };
}

async function listReminders() {
  return { success: false, reminders: [], message: 'Clock not wired (Phase 2 Step 7)' };
}

module.exports = { setReminder, setAlarm, listReminders };
