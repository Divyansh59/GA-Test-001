import { useEffect, useMemo, useState } from 'react';
import { PlaylogClient, type PlaylogClientSnapshot } from './api/client';
import { EmptyState } from './components/EmptyState';
import { RendererModuleRegistry } from './modules/registry';
import type { NavRouteId } from './modules/types';
import { OverviewView } from './views/OverviewView';

export function App() {
  const registry = useMemo(() => new RendererModuleRegistry(), []);
  const client = useMemo(() => new PlaylogClient(), []);
  const navItems = useMemo(() => registry.getNavItems(), [registry]);

  const [activeRoute, setActiveRoute] = useState<NavRouteId>('overview');
  const [, setSelectedGameId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<PlaylogClientSnapshot>(() => client.getSnapshot());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const unsubscribe = client.subscribe(() => {
      setSnapshot(client.getSnapshot());
      setNowMs(Date.now());
    });
    client.startPolling();
    return () => {
      client.stopPolling();
      unsubscribe();
    };
  }, [client]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setActiveRoute('library');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const modeLabel =
    snapshot.adapterMode === 'windows-live' ? 'Windows Live Tracker' : 'Simulated Demo Mode';

  return (
    <div className="app-layout" data-testid="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Playlog</span>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`nav-${item.id}`}
                data-testid={`nav-${item.id}`}
                className={`nav-item${isActive ? ' nav-item-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  setActiveRoute(item.id);
                }}
              >
                <span>{item.label}</span>
                {item.shortcutHint ? <span className="nav-shortcut">{item.shortcutHint}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer" data-testid="runtime-status">
          <span
            className={`status-dot status-dot-${snapshot.tracker.state === 'active' ? 'active' : snapshot.tracker.state === 'stopped' ? 'stopped' : 'idle'}`}
            aria-hidden="true"
          />
          <span>{modeLabel}</span>
        </div>
      </aside>

      <main className="main-canvas">
        {activeRoute === 'overview' ? (
          <OverviewView
            snapshot={snapshot}
            nowMs={nowMs}
            onTogglePause={() => {
              void client.togglePauseTracking();
            }}
            onOpenLibrary={() => {
              setActiveRoute('library');
            }}
            onSelectGame={(gameId) => {
              setSelectedGameId(gameId);
              setActiveRoute('sessions');
            }}
            onQuickStartDemo={(gameId) => {
              void client.startDemoSession(gameId);
            }}
            onStopDemo={() => {
              client.stopDemoSession();
            }}
            onToggleDemoIdle={() => {
              void client.toggleDemoIdle();
            }}
          />
        ) : (
          <section className="surface route-placeholder" data-testid={`${activeRoute}-placeholder`}>
            <h1 className="view-title">
              {navItems.find((item) => item.id === activeRoute)?.label ?? 'Playlog'}
            </h1>
            <EmptyState
              title="Coming in PR #6b"
              description="Library, Game Detail & Sessions, Settings, and ConfirmDangerDialog plug in here next."
              actionLabel="Back to Overview"
              actionTestId="back-to-overview-btn"
              onAction={() => {
                setActiveRoute('overview');
              }}
            />
          </section>
        )}
      </main>
    </div>
  );
}
