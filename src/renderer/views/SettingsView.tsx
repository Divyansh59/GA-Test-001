import { Download, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { PlayShelfClientSnapshot } from '../api/client';
import { ConfirmDangerDialog } from '../components/ConfirmDangerDialog';
import { PlayShelfMark } from '../components/PlayShelfMark';

interface SettingsViewProps {
  snapshot: PlayShelfClientSnapshot;
  developerMode: boolean;
  onToggleDeveloperMode: (enabled: boolean) => void;
  onUpdateSettings: (patch: Partial<PlayShelfClientSnapshot['database']['settings']>) => void;
  onExportData: (format: 'json' | 'csv') => string;
  onScanArtwork: () => Promise<void>;
  onClearAllData: () => void;
  onStartDemoGame: (gameId: string) => void;
  onToggleDemoIdle: () => void;
  onStopDemoSession: () => void;
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Settings — quiet, generous, single-column hairline-ruled rows.
 * Keeps Demo Mode / Simulate tools tucked cleanly behind an explicit Developer Mode switch.
 */
export function SettingsView({
  snapshot,
  developerMode,
  onToggleDeveloperMode,
  onUpdateSettings,
  onExportData,
  onScanArtwork,
  onClearAllData,
  onStartDemoGame,
  onToggleDemoIdle,
  onStopDemoSession,
}: SettingsViewProps) {
  const { database, adapterMode, isSimulatingIdle } = snapshot;
  const { settings } = database;
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [artStatus, setArtStatus] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const idleMinutes = Math.max(1, Math.round(settings.idleThresholdMs / 60_000));

  const handleExport = (format: 'json' | 'csv') => {
    const content = onExportData(format);
    const mime = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8';
    triggerDownload(`playshelf-export.${format}`, content, mime);
    setExportStatus(`Exported ${format.toUpperCase()} (${database.sessions.length} sessions)`);
  };

  const handleRefreshArt = async () => {
    setArtStatus('Checking local caches and official store art…');
    try {
      await onScanArtwork();
      setArtStatus('Artwork check complete.');
    } catch {
      setArtStatus('Artwork check could not finish.');
    }
  };

  return (
    <div className="page-container settings-container" data-testid="settings-view">
      <header className="editorial-header">
        <div>
          <span className="editorial-kicker">Preferences</span>
          <h1 className="editorial-title">Settings</h1>
        </div>
      </header>

      {/* Tracking */}
      <section className="settings-section">
        <h2 className="settings-section-title">Tracking</h2>

        <div className="settings-row">
          <div>
            <span className="settings-label">Idle timeout (minutes)</span>
            <span className="settings-desc">Pause counting after this many minutes without input.</span>
          </div>
          <input
            type="number"
            min={1}
            max={30}
            className="collector-input settings-num-input tabular"
            data-testid="setting-idle-minutes"
            value={idleMinutes}
            onChange={(event) => {
              const parsed = Number(event.target.value);
              if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 30) {
                onUpdateSettings({ idleThresholdMs: Math.round(parsed) * 60_000 });
              }
            }}
          />
        </div>

        <div className="settings-row">
          <div>
            <span className="settings-label">Launch on Windows startup</span>
            <span className="settings-desc">Start quietly in the background when you sign in.</span>
          </div>
          <input
            type="checkbox"
            className="quiet-toggle"
            data-testid="setting-launch-startup"
            checked={settings.launchOnStartup}
            onChange={(event) => {
              onUpdateSettings({ launchOnStartup: event.target.checked });
            }}
          />
        </div>

        <div className="settings-row">
          <div>
            <span className="settings-label">Minimize to tray on close</span>
            <span className="settings-desc">Keep tracking active when closing the window.</span>
          </div>
          <input
            type="checkbox"
            className="quiet-toggle"
            checked={settings.minimizeToTray}
            onChange={(event) => {
              onUpdateSettings({ minimizeToTray: event.target.checked });
            }}
          />
        </div>
      </section>

      {/* Artwork */}
      <section className="settings-section">
        <h2 className="settings-section-title">Official Artwork</h2>
        <div className="settings-row">
          <div>
            <span className="settings-label">Refresh cached covers &amp; logos</span>
            <span className="settings-desc">
              Checks local launcher caches first, then official store sources. Manual overrides stay locked.
            </span>
            {artStatus ? <p className="quiet-status-line">{artStatus}</p> : null}
          </div>
          <button
            type="button"
            className="collector-btn collector-btn-ghost"
            onClick={() => {
              void handleRefreshArt();
            }}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {/* Data & Export */}
      <section className="settings-section">
        <h2 className="settings-section-title">Your Data</h2>
        <div className="settings-row">
          <div>
            <span className="settings-label">Export playtime archive</span>
            <span className="settings-desc">
              Everything stays local on your machine. Download a portable JSON or CSV copy anytime.
            </span>
            {exportStatus ? (
              <p className="quiet-status-line" data-testid="export-status">
                {exportStatus}
              </p>
            ) : null}
          </div>
          <div className="settings-btn-group">
            <button
              type="button"
              className="collector-btn collector-btn-ghost"
              data-testid="export-json-btn"
              onClick={() => {
                handleExport('json');
              }}
            >
              <Download size={14} aria-hidden="true" />
              <span>JSON</span>
            </button>
            <button
              type="button"
              className="collector-btn collector-btn-ghost"
              data-testid="export-csv-btn"
              onClick={() => {
                handleExport('csv');
              }}
            >
              <Download size={14} aria-hidden="true" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <span className="settings-label">Clear all saved data</span>
            <span className="settings-desc">
              Removes every game and session from this device while preserving your settings.
            </span>
          </div>
          <button
            type="button"
            className="collector-btn collector-btn-danger-quiet"
            data-testid="clear-all-data-btn"
            onClick={() => {
              setConfirmClear(true);
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>Clear data</span>
          </button>
        </div>
      </section>

      {/* Developer Mode (keeps demo/Simulate buttons out of the main Collector's Shelf hero) */}
      <section className="settings-section">
        <h2 className="settings-section-title">Developer</h2>
        <div className="settings-row">
          <div>
            <span className="settings-label">Developer &amp; simulation controls</span>
            <span className="settings-desc">
              Active runtime: {adapterMode === 'windows-live' ? 'Windows Live Tracker' : 'Demo Mode'}.
              Show simulation buttons on Home when testing without launching a game.
            </span>
          </div>
          <input
            type="checkbox"
            className="quiet-toggle"
            data-testid="setting-developer-mode"
            checked={developerMode}
            onChange={(event) => {
              onToggleDeveloperMode(event.target.checked);
            }}
          />
        </div>

        {adapterMode === 'demo' && developerMode && database.games[0] ? (
          <div className="settings-row">
            <div>
              <span className="settings-label">Quick demo session</span>
              <span className="settings-desc">Simulates foreground play and AFK detection deterministically.</span>
            </div>
            <div className="settings-btn-group">
              <button
                type="button"
                className="collector-btn collector-btn-ghost"
                onClick={() => {
                  const first = database.games[0];
                  if (first) {
                    onStartDemoGame(first.id);
                  }
                }}
              >
                Start
              </button>
              <button
                type="button"
                className="collector-btn collector-btn-ghost"
                onClick={onToggleDemoIdle}
              >
                {isSimulatingIdle ? 'Resume' : 'Idle'}
              </button>
              <button
                type="button"
                className="collector-btn collector-btn-ghost"
                onClick={onStopDemoSession}
              >
                Stop
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <footer className="settings-about-footer">
        <PlayShelfMark size={36} badge />
        <div>
          <span className="settings-about-title">PlayShelf</span>
          <span className="settings-about-sub">
            Local-first Windows active playtime tracker · Offline &amp; zero telemetry
          </span>
        </div>
      </footer>

      <ConfirmDangerDialog
        open={confirmClear}
        title="Clear all PlayShelf data?"
        description="This permanently deletes every tracked game and session history while keeping your preferences."
        confirmLabel="Clear all data"
        onCancel={() => {
          setConfirmClear(false);
        }}
        onConfirm={() => {
          onClearAllData();
          setConfirmClear(false);
        }}
      />
    </div>
  );
}
