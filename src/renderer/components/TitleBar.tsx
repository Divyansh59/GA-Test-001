import { Copy, Minus, Square, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { TrackerState } from '../../shared/types';
import appIcon from '../assets/playlog-icon.png';

interface TitleBarProps {
  trackerState: TrackerState;
}

/** Custom frameless Fluent-inspired title bar replacing the default Electron menu bar. */
export function TitleBar({ trackerState }: TitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);
  const bridge = window.playlogApi;

  useEffect(() => {
    if (!bridge) {
      return;
    }
    let cancelled = false;
    void bridge.isWindowMaximized().then((maximized) => {
      if (!cancelled) {
        setIsMaximized(maximized);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bridge]);

  const statusTone =
    trackerState === 'active'
      ? 'active'
      : trackerState === 'stopped'
        ? 'stopped'
        : 'idle';
  const statusText =
    trackerState === 'active'
      ? 'Live'
      : trackerState === 'stopped'
        ? 'Idle'
        : 'Paused';

  return (
    <header className="titlebar" data-testid="custom-titlebar">
      <div className="titlebar-brand">
        <img src={appIcon} alt="" className="titlebar-icon" width={18} height={18} />
        <span className="titlebar-name">PlayLog</span>
        <span className="titlebar-sep" aria-hidden="true">
          •
        </span>
        <span className="titlebar-caption">Active Playtime Tracker</span>
      </div>

      <div className="titlebar-controls">
        <span
          className={`titlebar-status titlebar-status-${statusTone}`}
          data-testid="titlebar-status-pill"
        >
          <span className={`status-dot status-dot-${statusTone}`} aria-hidden="true" />
          <span>{statusText}</span>
        </span>

        {bridge ? (
          <div className="win-controls" role="group" aria-label="Window controls">
            <button
              type="button"
              id="win-minimize-btn"
              data-testid="win-minimize-btn"
              className="win-btn"
              aria-label="Minimize window"
              onClick={() => {
                void bridge.minimizeWindow();
              }}
            >
              <Minus size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              id="win-maximize-btn"
              data-testid="win-maximize-btn"
              className="win-btn"
              aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
              onClick={() => {
                void bridge.toggleMaximizeWindow().then((next) => {
                  setIsMaximized(next);
                });
              }}
            >
              {isMaximized ? (
                <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Square size={12} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              id="win-close-btn"
              data-testid="win-close-btn"
              className="win-btn win-btn-close"
              aria-label="Close window"
              onClick={() => {
                void bridge.closeWindow();
              }}
            >
              <X size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
