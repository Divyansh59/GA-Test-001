import { formatDurationCompact, formatTimerClock } from '../utils/format';

interface DurationProps {
  ms: number;
  mode?: 'compact' | 'clock';
  className?: string;
}

export function Duration({ ms, mode = 'compact', className }: DurationProps) {
  const formatted = mode === 'clock' ? formatTimerClock(ms) : formatDurationCompact(ms);
  const combined = className ? `tabular ${className}` : 'tabular';
  return <span className={combined}>{formatted}</span>;
}
