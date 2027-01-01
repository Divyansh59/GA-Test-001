import { Disc3, Gamepad2, HardDrive } from 'lucide-react';
import type { GameSource } from '../../shared/types';
import { formatSourceLabel } from '../utils/format';

interface PlatformBadgeProps {
  source: GameSource;
  compact?: boolean;
}

function SteamMark() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-9.95 9.04l5.37 2.22a2.83 2.83 0 0 1 1.6-.5l2.39-3.47v-.05a3.77 3.77 0 1 1 3.77 3.77h-.09l-3.42 2.44a2.84 2.84 0 0 1-5.62.45l-3.85-1.59A10 10 0 1 0 12 2Z" />
    </svg>
  );
}

function XboxMark() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M7.5 6.8c2.6 1.5 6.4 5.3 9 10.4" strokeLinecap="round" />
      <path d="M16.5 6.8c-2.6 1.5-6.4 5.3-9 10.4" strokeLinecap="round" />
    </svg>
  );
}

/** Platform badge with dedicated iconography for Steam, Xbox, Epic, GOG, and Standalone. */
export function PlatformBadge({ source, compact = false }: PlatformBadgeProps) {
  return (
    <span className={`platform-badge platform-badge-${source}${compact ? ' platform-badge-compact' : ''}`}>
      {source === 'steam' ? (
        <SteamMark />
      ) : source === 'xbox' ? (
        <XboxMark />
      ) : source === 'gog' ? (
        <Disc3 size={12} aria-hidden="true" />
      ) : source === 'epic' ? (
        <Gamepad2 size={12} aria-hidden="true" />
      ) : (
        <HardDrive size={12} aria-hidden="true" />
      )}
      <span>{formatSourceLabel(source)}</span>
    </span>
  );
}
