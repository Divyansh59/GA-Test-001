import { useEffect, useMemo, useState } from 'react';
import { PlayShelfClient, type PlayShelfClientSnapshot } from './api/client';
import { TitleBar } from './components/TitleBar';
import { useMotionBudget } from './hooks/useMotionBudget';
import { RendererModuleRegistry } from './modules/registry';
import type { NavRouteId } from './modules/types';
import { getGameAccentColor } from './utils/artwork-display';
import { GameDetailView } from './views/GameDetailView';
import { LibraryView } from './views/LibraryView';
import { OverviewView } from './views/OverviewView';
import { SessionsView } from './views/SessionsView';
import { SettingsView } from './views/SettingsView';
import { StatsView } from './views/StatsView';

type ActiveScreen = NavRouteId | 'detail';

const DEV_MODE_STORAGE_KEY = 'playshelf:developer-mode:v1';

function readInitialDevMode(): boolean {
  try {
    return window.localStorage.getItem(DEV_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function runViewTransition(update: () => void): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (typeof doc.startViewTransition === 'function' && document.documentElement.dataset['motion'] !== 'paused') {
    doc.startViewTransition(update);
    return;
  }
  update();
}

export function App() {
  const registry = useMemo(() => new RendererModuleRegistry(), []);
  const client = useMemo(() => new PlayShelfClient(), []);
  const navItems = useMemo(() => registry.getNavItems(), [registry]);

  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('overview');
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [focusSearchTrigger, setFocusSearchTrigger] = useState(0);
  const [developerMode, setDeveloperMode] = useState<boolean>(readInitialDevMode);
  const [snapshot, setSnapshot] = useState<PlayShelfClientSnapshot>(() => client.getSnapshot());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const motionPaused = useMotionBudget(snapshot.tracker.state);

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
        setActiveScreen('library');
        setFocusSearchTrigger((n) => n + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Shift ambient room accent subtly to match the active/selected game's palette.
  useEffect(() => {
    const targetGame =
      (activeScreen === 'detail' && selectedGameId
        ? snapshot.database.games.find((g) => g.id === selectedGameId)
        : null) ??
      snapshot.tracker.activeGame ??
      snapshot.database.games[0] ??
      null;
    document.documentElement.style.setProperty('--accent', getGameAccentColor(targetGame));
  }, [activeScreen, selectedGameId, snapshot.database.games, snapshot.tracker.activeGame]);

  const handleToggleDeveloperMode = (enabled: boolean) => {
    setDeveloperMode(enabled);
    try {
      window.localStorage.setItem(DEV_MODE_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage errors gracefully.
    }
  };

  const navigateTo = (route: NavRouteId) => {
    runViewTransition(() => {
      setActiveScreen(route);
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const openGameDetail = (gameId: string) => {
    runViewTransition(() => {
      setSelectedGameId(gameId);
      setActiveScreen('detail');
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const activeNavId: NavRouteId = activeScreen === 'detail' ? 'library' : activeScreen;
  const isLightPage = activeScreen === 'stats' || activeScreen === 'sessions';

  return (
    <div
      className="collector-shell"
      data-testid="app-shell"
      data-page-tone={isLightPage ? 'light' : 'dark'}
    >
      <TitleBar
        trackerState={snapshot.tracker.state}
        navItems={navItems}
        activeRoute={activeNavId}
        onNavigate={navigateTo}
        hasActiveGame={snapshot.tracker.activeGame !== null}
      />

      <main className="collector-main">
        {activeScreen === 'overview' ? (
          <OverviewView
            snapshot={snapshot}
            nowMs={nowMs}
            motionPaused={motionPaused}
            showDevControls={developerMode}
            onTogglePause={() => {
              void client.togglePauseTracking();
            }}
            onOpenLibrary={() => {
              navigateTo('library');
            }}
            onOpenStats={() => {
              navigateTo('stats');
            }}
            onSelectGame={openGameDetail}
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

        {activeScreen === 'library' ? (
          <LibraryView
            snapshot={snapshot}
            nowMs={nowMs}
            focusSearchTrigger={focusSearchTrigger}
            onSelectGame={openGameDetail}
            onRescan={() => client.rescanLibrary()}
            onScanArtwork={async () => {
              await client.scanAllArtwork(false);
            }}
            onAddCustomGame={(title, exePath) => {
              client.addCustomGame(title, exePath);
            }}
          />
        ) : null}

        {activeScreen === 'stats' ? (
          <StatsView snapshot={snapshot} nowMs={nowMs} onSelectGame={openGameDetail} />
        ) : null}

        {activeScreen === 'sessions' ? (
          <SessionsView
            snapshot={snapshot}
            nowMs={nowMs}
            onSelectGame={openGameDetail}
            onDeleteSession={(sessionId) => {
              client.deleteSession(sessionId);
            }}
          />
        ) : null}

        {activeScreen === 'detail' ? (
          <GameDetailView
            snapshot={snapshot}
            nowMs={nowMs}
            selectedGameId={selectedGameId}
            onBackToLibrary={() => {
              navigateTo('library');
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
            onSetManualArtworkMatch={async (gameId, source, storeId) => {
              await client.setManualArtworkMatch(gameId, source, storeId);
            }}
            onOverrideArtworkSlotFile={(gameId, slot) =>
              client.overrideArtworkSlotFile(gameId, slot)
            }
          />
        ) : null}

        {activeScreen === 'settings' ? (
          <SettingsView
            snapshot={snapshot}
            developerMode={developerMode}
            onToggleDeveloperMode={handleToggleDeveloperMode}
            onUpdateSettings={(patch) => {
              client.updateSettings(patch);
            }}
            onExportData={(format) => client.exportData(format)}
            onScanArtwork={async () => {
              await client.scanAllArtwork(true);
            }}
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
  );
}
