import { useState } from 'react';
import { formatDurationCompact } from '../utils/format';

export interface BarChartDatum {
  key: string;
  label: string;
  valueMs: number;
  isToday?: boolean;
}

interface BarChartProps {
  data: readonly BarChartDatum[];
  height?: number;
  testId?: string;
  ariaLabel: string;
}

/** Calm, minimal SVG vertical bar chart with hover/focus exact duration tooltip (CSP-safe: zero inline styles). */
export function BarChart({ data, height = 148, testId, ariaLabel }: BarChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.valueMs));
  const hovered = hoveredKey ? data.find((d) => d.key === hoveredKey) : undefined;

  const colWidth = 100 / Math.max(1, data.length);
  const barWidth = Math.min(8, colWidth * 0.56);
  const chartBottom = 86;
  const maxBarHeight = 76;

  return (
    <div className="bar-chart" data-testid={testId} role="img" aria-label={ariaLabel}>
      <div className="bar-chart-tooltip-row">
        {hovered ? (
          <span className="bar-chart-tooltip">
            <span>{hovered.label}</span>
            <span className="tabular bar-chart-tooltip-value">
              {formatDurationCompact(hovered.valueMs)}
            </span>
          </span>
        ) : (
          <span className="bar-chart-hint">Hover a day for exact active time</span>
        )}
      </div>

      <svg
        className="bar-chart-svg"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        height={height}
        aria-hidden="true"
      >
        <line x1="0" y1={chartBottom} x2="100" y2={chartBottom} className="bar-baseline" />
        {data.map((item, index) => {
          const x = index * colWidth + (colWidth - barWidth) / 2;
          const barHeight =
            item.valueMs > 0 ? Math.max(4, (item.valueMs / maxVal) * maxBarHeight) : 1.2;
          const y = chartBottom - barHeight;
          const isHovered = hoveredKey === item.key;
          const fillClass =
            item.valueMs <= 0
              ? 'bar-svg-empty'
              : isHovered
                ? 'bar-svg-active'
                : item.isToday
                  ? 'bar-svg-today'
                  : 'bar-svg-default';
          return (
            <rect
              key={item.key}
              x={x}
              y={y}
              width={barWidth}
              height={barHeight}
              rx="1.2"
              className={fillClass}
            />
          );
        })}
      </svg>

      <div className="bar-chart-labels">
        {data.map((item) => (
          <button
            key={item.key}
            type="button"
            className="bar-label-btn"
            data-testid={testId ? `${testId}-bar-${item.key}` : undefined}
            onMouseEnter={() => {
              setHoveredKey(item.key);
            }}
            onMouseLeave={() => {
              setHoveredKey(null);
            }}
            onFocus={() => {
              setHoveredKey(item.key);
            }}
            onBlur={() => {
              setHoveredKey(null);
            }}
            aria-label={`${item.label}: ${formatDurationCompact(item.valueMs)}`}
          >
            <span className={`bar-label${item.isToday ? ' bar-label-today' : ''}`}>
              {item.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
