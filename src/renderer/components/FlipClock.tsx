import { splitClockDigits } from '../utils/artwork-display';

interface FlipClockProps {
  ms: number;
  isLive?: boolean;
  isPaused?: boolean;
  testId?: string;
}

function FlipGroup({ value, label }: { value: string; label: string }) {
  return (
    <div className="flip-group" aria-label={`${value} ${label}`}>
      <div className="flip-digits">
        {value.split('').map((digit, index) => (
          <span key={`${index}-${digit}`} className="flip-card">
            <span className="flip-card-hinge" aria-hidden="true" />
            <span className="flip-card-digit">{digit}</span>
          </span>
        ))}
      </div>
      <span className="flip-unit">{label}</span>
    </div>
  );
}

/**
 * Tactile split-flap mechanical flip-clock timer for the Collector's Shelf hero.
 * Uses JetBrains Mono tabular numerals and subtle CSS hinge depth with zero neon glow.
 */
export function FlipClock({ ms, isLive = false, isPaused = false, testId }: FlipClockProps) {
  const [hours, minutes, seconds] = splitClockDigits(ms);
  const stateClass = isLive ? ' flip-clock-live' : isPaused ? ' flip-clock-paused' : '';

  return (
    <div
      className={`flip-clock${stateClass}`}
      data-testid={testId}
      role="timer"
      aria-live="off"
    >
      <FlipGroup value={hours} label="HRS" />
      <span className="flip-colon" aria-hidden="true">:</span>
      <FlipGroup value={minutes} label="MIN" />
      <span className="flip-colon" aria-hidden="true">:</span>
      <FlipGroup value={seconds} label="SEC" />
    </div>
  );
}
