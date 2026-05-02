const notifier = require('node-notifier');

const tasks = [];

function parseDate(dueDateStr) {
  if (!dueDateStr || dueDateStr === 'No due date') return null;
  const date = new Date(dueDateStr);
  return isNaN(date.getTime()) ? null : date;
}

function scheduleReminder(task) {
  const due = parseDate(task.due_date);
  if (!due) return; // No valid date to schedule

  const delay = due.getTime() - Date.now();

  if (delay > 0) {
    // Schedule the reminder for the future
    task.timeoutId = setTimeout(() => {
      const currentTask = tasks.find(t => t.id === task.id);
      if (currentTask && !currentTask.completed) {
        notifier.notify({
          title: 'Voice Agent Reminder!',
          message: currentTask.title,
          sound: true,
          wait: false
        });
      }
    }, delay);
  } else {
    // If the due date has already passed, remind immediately
    if (!task.completed) {
      notifier.notify({
        title: 'Task Overdue!',
        message: task.title,
        sound: true,
        wait: false
      });
    }
  }
}

async function createTask({ title, due_date }) {
  const task = {
    id: Date.now(),
    title,
    due_date: due_date || 'No due date',
    completed: false,
    created_at: new Date().toISOString(),
  };

  tasks.push(task);
  scheduleReminder(task);

  return { success: true, message: `Task created: "${title}"`, task };
}

async function listTasks() {
  const pending = tasks.filter(t => !t.completed);
  if (pending.length === 0) {
    return { success: true, tasks: [], message: 'No pending tasks.' };
  }
  // Strip out the internal timeout IDs before returning to the LLM
  const safeTasks = pending.map(({ timeoutId, ...rest }) => rest);
  return { success: true, tasks: safeTasks };
}

async function completeTask({ id }) {
  const task = tasks.find(t => t.id === Number(id));
  if (!task) {
    return { success: false, message: `Task with id ${id} not found.` };
  }

  task.completed = true;

  // Clean up the timeout so it doesn't trigger if marked complete early
  if (task.timeoutId) {
    clearTimeout(task.timeoutId);
    delete task.timeoutId;
  }

  return { success: true, message: `Task "${task.title}" marked as complete!` };
}

module.exports = { createTask, listTasks, completeTask };

