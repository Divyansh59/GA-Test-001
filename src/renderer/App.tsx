import { Clock, LayoutGrid, Library, Settings, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PlaylogClient, type PlaylogClientSnapshot } from './api/client';
import { TitleBar } from './components/TitleBar';
import { RendererModuleRegistry } from './modules/registry';
import type { NavRouteId } from './modules/types';
import { GameDetailView } from './views/GameDetailView';
import { LibraryView } from './views/LibraryView';
import { OverviewView } from './views/OverviewView';
import { SettingsView } from './views/SettingsView';

function NavIcon({ id }: { id: NavRouteId }) {
  switch (id) {
    case 'overview':
      return <LayoutGrid size={16} strokeWidth={1.9} aria-hidden="true" />;
    case 'library':
      return <Library size={16} strokeWidth={1.9} aria-hidden="true" />;
    case 'sessions':
      return <Clock size={16} strokeWidth={1.9} aria-hidden="true" />;
    case 'settings':
      return <Settings size={16} strokeWidth={1.9} aria-hidden="true" />;
  }
}

export function App() {
  const registry = useMemo(() => new RendererModuleRegistry(), []);
  const client = useMemo(() => new PlaylogClient(), []);
  const navItems = useMemo(() => registry.getNavItems(), [registry]);

  const [activeRoute, setActiveRoute] = useState<NavRouteId>('overview');
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [focusSearchTrigger, setFocusSearchTrigger] = useState(0);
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
        setFocusSearchTrigger((n) => n + 1);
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
    <div className="app-frame" data-testid="app-shell">
      <TitleBar trackerState={snapshot.tracker.state} />

      <div className="app-layout">
        <aside className="sidebar" aria-label="Primary navigation">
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
                  <span className="nav-item-label">
                    <NavIcon id={item.id} />
                    <span>{item.label}</span>
                  </span>
                  {item.shortcutHint ? <span className="nav-shortcut">{item.shortcutHint}</span> : null}
                </button>
              );
            })}
          </nav>

          <div className="sidebar-footer" data-testid="runtime-status">
            <div className="sidebar-footer-title">
              <ShieldCheck size={14} className="icon-mint" aria-hidden="true" />
              <span>Local &amp; Private</span>
            </div>
            <div className="sidebar-footer-meta">
              <span
                className={`status-dot status-dot-${snapshot.tracker.state === 'active' ? 'active' : snapshot.tracker.state === 'stopped' ? 'stopped' : 'idle'}`}
                aria-hidden="true"
              />
              <span>{modeLabel}</span>
            </div>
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
          ) : null}

          {activeRoute === 'library' ? (
            <LibraryView
              snapshot={snapshot}
              nowMs={nowMs}
              focusSearchTrigger={focusSearchTrigger}
              onSelectGame={(gameId) => {
                setSelectedGameId(gameId);
                setActiveRoute('sessions');
              }}
              onRescan={() => client.rescanLibrary()}
              onAddCustomGame={(title, exePath) => {
                client.addCustomGame(title, exePath);
              }}
            />
          ) : null}

          {activeRoute === 'sessions' ? (
            <GameDetailView
              snapshot={snapshot}
              nowMs={nowMs}
              selectedGameId={selectedGameId}
              onSelectGame={(gameId) => {
                setSelectedGameId(gameId);
              }}
              onBackToLibrary={() => {
                setActiveRoute('library');
              }}
              onUpdateGame={(gameId, patch) => {
                client.updateGame(gameId, patch);
              }}
              onDeleteSession={(sessionId) => {
                client.deleteSession(sessionId);
              }}
              onRemoveGame={(gameId) => {
                client.removeGame(gameId);
                setSelectedGameId(null);
              }}
            />
          ) : null}

          {activeRoute === 'settings' ? (
            <SettingsView
              snapshot={snapshot}
              onUpdateSettings={(patch) => {
                client.updateSettings(patch);
              }}
              onExportData={(format) => client.exportData(format)}
              onClearAllData={() => {
                client.clearAllData();
                setSelectedGameId(null);
              }}
              onStartDemoGame={(gameId) => {
                void client.startDemoSession(gameId);
              }}
              onToggleDemoIdle={() => {
                void client.toggleDemoIdle();
              }}
              onStopDemoSession={() => {
                client.stopDemoSession();
              }}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}
