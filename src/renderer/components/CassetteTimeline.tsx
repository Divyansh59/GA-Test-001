import { useState } from 'react';
import { formatDurationCompact } from '../utils/format';

export interface TapeDayDatum {
  key: string;
  label: string;
  valueMs: number;
  isToday?: boolean;
}

interface CassetteTimelineProps {
  data: TapeDayDatum[];
  testId?: string;
}

/**
 * Tactile retro-modern cassette tape timeline visualizing 7-day active playtime.
 * Built with clean semantic HTML/SVG — zero heavy chart libraries, zero neon glows.
 */
export function CassetteTimeline({ data, testId }: CassetteTimelineProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const maxMs = Math.max(...data.map((d) => d.valueMs), 1);
  const totalMs = data.reduce((sum, d) => sum + d.valueMs, 0);
  const activeDatum = data.find((d) => d.key === selectedKey) ?? data[data.length - 1] ?? null;

  return (
    <div className="cassette-shell" data-testid={testId}>
      <div className="cassette-screw cassette-screw-tl" aria-hidden="true" />
      <div className="cassette-screw cassette-screw-tr" aria-hidden="true" />

      <div className="cassette-label">
        <div className="cassette-label-top">
          <span className="cassette-side">Side A · 7-Day Mix</span>
          <span className="cassette-total tabular">{formatDurationCompact(totalMs)} total</span>
        </div>
        <div className="cassette-rule" aria-hidden="true" />
        <div className="cassette-window">
          <div className="cassette-reel" aria-hidden="true">
            <span className="reel-hub" />
          </div>

          <div className="cassette-tape-grid" role="list" aria-label="Daily active playtime">
            {data.map((day) => {
              const ratio = Math.max(day.valueMs > 0 ? 12 : 4, Math.round((day.valueMs / maxMs) * 100));
              const isSelected = activeDatum?.key === day.key;
              return (
                <button
                  key={day.key}
                  type="button"
                  role="listitem"
                  className={`tape-day-btn${isSelected ? ' tape-day-selected' : ''}${day.isToday ? ' tape-day-today' : ''}`}
                  onClick={() => {
                    setSelectedKey(day.key);
                  }}
                  onMouseEnter={() => {
                    setSelectedKey(day.key);
                  }}
                  aria-label={`${day.label}: ${formatDurationCompact(day.valueMs)}`}
                >
                  <span className="tape-meter-track" aria-hidden="true">
                    <span
                      className={`tape-meter-fill tape-level-${Math.round(ratio / 10) * 10}`}
                    />
                  </span>
                  <span className="tape-day-label">{day.label}</span>
                </button>
              );
            })}
          </div>

          <div className="cassette-reel" aria-hidden="true">
            <span className="reel-hub" />
          </div>
        </div>
      </div>

      <div className="cassette-readout">
        {totalMs === 0 ? (
          <span>Blank tape — launch a game and this week&apos;s runs will spool here.</span>
        ) : activeDatum ? (
          <>
            <span className="cassette-readout-day">{activeDatum.label}</span>
            <span className="cassette-readout-val tabular">
              {formatDurationCompact(activeDatum.valueMs)} active
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}
