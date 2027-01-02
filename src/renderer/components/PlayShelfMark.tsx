import { useId } from 'react';

interface PlayShelfMarkProps {
  /** Pixel width and height of the square monogram mark. */
  size?: number;
  /** Renders the mark inside the obsidian-black rounded-squircle badge with marigold rim. */
  badge?: boolean;
  className?: string;
}

/**
 * Resolution-independent SVG brand mark for PlayShelf (intertwined P + S parallel ribbon monogram).
 * Uses `useId()` so gradient IDs never collide when rendered multiple times on the same screen.
 */
export function PlayShelfMark({ size = 24, badge = false, className }: PlayShelfMarkProps) {
  const uid = useId().replaceAll(':', '');
  const goldId = `ps-gold-${uid}`;
  const bgId = `ps-bg-${uid}`;
  const tuckTopId = `ps-tuck-top-${uid}`;
  const tuckBotId = `ps-tuck-bot-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={goldId} x1="27" y1="20" x2="101" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE07A" />
          <stop offset="48%" stopColor="#FFC233" />
          <stop offset="100%" stopColor="#E09B00" />
        </linearGradient>
        <linearGradient id={tuckTopId} x1="69" y1="49" x2="69" y2="54.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#050506" stopOpacity="0" />
          <stop offset="100%" stopColor="#050506" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={tuckBotId} x1="69" y1="64" x2="69" y2="70.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#050506" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#050506" stopOpacity="0" />
        </linearGradient>
        {badge ? (
          <radialGradient id={bgId} cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="#111115" />
            <stop offset="100%" stopColor="#050506" />
          </radialGradient>
        ) : null}
      </defs>
      {badge ? (
        <rect
          x="1.5"
          y="1.5"
          width="125"
          height="125"
          rx="27"
          fill={`url(#${bgId})`}
          stroke="#FFC233"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
      ) : null}
      <g transform="translate(64 64) scale(1.06) translate(-64 -64)">
        <path
          d="M 27 84.5 A 21 21 0 0 0 69 84.5 L 69 66.8"
          stroke={`url(#${goldId})`}
          strokeWidth="5.6"
          strokeLinecap="butt"
        />
        <rect x="66.1" y="66.8" width="5.8" height="4.2" fill={`url(#${tuckBotId})`} />
        <path
          d="M 69 51.7 L 69 43.5 A 11 11 0 1 1 80 54.5 L 56.7 54.5"
          stroke={`url(#${goldId})`}
          strokeWidth="5.6"
          strokeLinecap="butt"
          strokeLinejoin="miter"
        />
        <rect x="66.1" y="47.2" width="5.8" height="4.5" fill={`url(#${tuckTopId})`} />
        <path
          d="M 36.5 84.5 A 11.5 11.5 0 0 0 59.5 84.5 L 59.5 64 L 80 64 A 20.5 20.5 0 1 0 59.5 43.5 L 59.5 54.5"
          stroke={`url(#${goldId})`}
          strokeWidth="5.6"
          strokeLinecap="butt"
          strokeLinejoin="miter"
        />
      </g>
    </svg>
  );
}
