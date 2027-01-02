import { Minus, Square, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { TrackerState } from '../../shared/types';
import playshelfIcon from '../assets/playshelf-icon.png';
import type { NavModuleDescriptor, NavRouteId } from '../modules/types';

interface TitleBarProps {
  trackerState: TrackerState;
  navItems: readonly NavModuleDescriptor[];
  activeRoute: NavRouteId;
  onNavigate: (route: NavRouteId) => void;
  hasActiveGame: boolean;
}

/**
 * Quiet, frameless top navigation bar for The Collector's Shelf.
 * Floats cleanly above edge-to-edge hero art with drag region and minimal window controls.
 */
export function TitleBar({
  trackerState,
  navItems,
  activeRoute,
  onNavigate,
  hasActiveGame,
}: TitleBarProps) {
  const bridge = window.playshelfApi;
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!bridge) {
      return;
    }
    void bridge.isWindowMaximized().then((maximized) => {
      setIsMaximized(maximized);
    }).catch(() => undefined);
  }, [bridge]);

  const statusTone =
    trackerState === 'active'
      ? 'active'
      : trackerState === 'stopped'
        ? 'stopped'
        : 'idle';

  const statusLabel =
    trackerState === 'active'
      ? 'Live'
      : trackerState === 'idle-paused' || trackerState === 'manual-paused' || trackerState === 'focus-lost-grace'
        ? 'Paused'
        : 'Quiet';

  return (
    <header className="collector-topbar" data-testid="custom-titlebar">
      <div className="topbar-left">
        <button
          type="button"
          className="wordmark-btn"
          onClick={() => {
            onNavigate('overview');
          }}
          aria-label="PlayShelf home"
        >
          <img src={playshelfIcon} alt="" className="wordmark-icon" width="24" height="24" />
          <span className="wordmark-text">PlayShelf</span>
        </button>

        <nav className="topbar-nav" aria-label="Primary navigation">
          {navItems.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`nav-${item.id}`}
                data-testid={`nav-${item.id}`}
                className={`topbar-link${isActive ? ' topbar-link-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  onNavigate(item.id);
                }}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="topbar-right">
        <span
          className={`topbar-status topbar-status-${statusTone}`}
          data-testid="titlebar-status-pill"
        >
          <span className={`live-dot live-dot-${statusTone}`} aria-hidden="true" />
          <span>{hasActiveGame && trackerState === 'active' ? 'Playing' : statusLabel}</span>
        </span>

        {bridge ? (
          <div className="window-controls" role="group" aria-label="Window controls">
            <button
              type="button"
              className="win-control-btn"
              aria-label="Minimize window"
              onClick={() => {
                void bridge.minimizeWindow();
              }}
            >
              <Minus size={13} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className="win-control-btn"
              aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
              onClick={() => {
                void bridge.toggleMaximizeWindow().then((next) => {
                  setIsMaximized(next);
                });
              }}
            >
              <Square size={11} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className="win-control-btn win-control-close"
              aria-label="Close window"
              onClick={() => {
                void bridge.closeWindow();
              }}
            >
              <X size={13} strokeWidth={1.8} />
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
