export type AgentStatus = 'idle' | 'listening' | 'thinking' | 'speaking';

export type LogVariant = 'progress' | 'done' | 'failed';

export interface LogEntry {
  id: string;
  emoji: string;
  text: string;
  variant: LogVariant;
  ts: number;
}

export interface ClockItem {
  id: string;
  label: string;
  type: 'alarm' | 'timer' | 'stopwatch';
  targetTime?: number;
  startTime?: number;
  originalDuration?: number;
  laps?: number[];
}
