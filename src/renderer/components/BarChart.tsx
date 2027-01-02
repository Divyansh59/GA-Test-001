import { BarChart3 } from 'lucide-react';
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
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}

/**
 * Minimal violet/mint SVG vertical bar chart with:
 * - Separate HTML CSS-grid day label row (zero clipped labels at any width/DPR)
 * - Friendly empty state when all values are zero
 * - Strict CSP compliance (zero inline CSS style attributes)
 */
export function BarChart({
  data,
  height = 152,
  testId,
  ariaLabel,
  emptyTitle = 'No playtime recorded yet',
  emptyDescription = 'Launch any installed game and PlayShelf will chart your active daily sessions here.',
  emptyActionLabel,
  onEmptyAction,
}: BarChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const hasAnyData = data.some((item) => item.valueMs > 0);
  const maxVal = Math.max(1, ...data.map((d) => d.valueMs));
  const hovered = hoveredKey ? data.find((d) => d.key === hoveredKey) : undefined;

  if (!hasAnyData) {
    return (
      <div className="chart-empty" data-testid={testId ? `${testId}-empty` : undefined}>
        <div className="chart-empty-icon" aria-hidden="true">
          <BarChart3 size={20} strokeWidth={1.8} />
        </div>
        <p className="chart-empty-title">{emptyTitle}</p>
        <p className="chart-empty-desc">{emptyDescription}</p>
        {emptyActionLabel && onEmptyAction ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid={testId ? `${testId}-empty-cta` : undefined}
            onClick={onEmptyAction}
          >
            {emptyActionLabel}
          </button>
        ) : null}
      </div>
    );
  }

  const colWidth = 100 / Math.max(1, data.length);
  const barWidth = Math.min(7.5, colWidth * 0.56);
  const chartBottom = 96;
  const maxBarHeight = 88;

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
          <span className="bar-chart-hint">Hover any day for exact active playtime</span>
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
            item.valueMs > 0 ? Math.max(5, (item.valueMs / maxVal) * maxBarHeight) : 1.5;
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
              rx="1.6"
              className={fillClass}
            />
          );
        })}
      </svg>

      {/* Separate HTML label row prevents SVG text clipping at every viewport size */}
      <div className="bar-chart-labels">
        {data.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`bar-label-btn${hoveredKey === item.key ? ' bar-label-btn-active' : ''}`}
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
