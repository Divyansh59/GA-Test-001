import { useEffect, useState } from 'react';
import type { TrackerState } from '../../shared/types';

/**
 * Coordinates the app's motion budget (60fps target, minimal GPU while gaming):
 * Pauses parallax & decorative motion when a game is running, the window is hidden/minimized,
 * or the user prefers reduced motion.
 */
export function useMotionBudget(trackerState: TrackerState): boolean {
  const [hidden, setHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const onVisibility = () => {
      setHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibility);

    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMedia = (event: MediaQueryListEvent) => {
      setReduced(event.matches);
    };
    media.addEventListener('change', onMedia);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      media.removeEventListener('change', onMedia);
    };
  }, []);

  const isPaused = trackerState === 'active' || hidden || reduced;

  useEffect(() => {
    document.documentElement.dataset['motion'] = isPaused ? 'paused' : 'active';
  }, [isPaused]);

  return isPaused;
}
