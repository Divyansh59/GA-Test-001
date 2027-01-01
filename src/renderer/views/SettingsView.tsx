import { useState } from 'react';
import type { AppSettings } from '../../shared/types';
import type { PlaylogClientSnapshot } from '../api/client';
import { ConfirmDangerDialog } from '../components/ConfirmDangerDialog';

interface SettingsViewProps {
  snapshot: PlaylogClientSnapshot;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportData: (format: 'json' | 'csv') => string;
  onClearAllData: () => void;
  onStartDemoGame: (gameId: string) => void;
  onToggleDemoIdle: () => void;
  onStopDemoSession: () => void;
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function SettingsView({
  snapshot,
  onUpdateSettings,
  onExportData,
  onClearAllData,
  onStartDemoGame,
  onToggleDemoIdle,
  onStopDemoSession,
}: SettingsViewProps) {
  const { database, tracker, adapterMode, isSimulatingIdle } = snapshot;
  const { settings } = database;
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [selectedDemoGameId, setSelectedDemoGameId] = useState<string>(
    database.games[0]?.id ?? '',
  );

  const handleExport = (format: 'json' | 'csv') => {
    const content = onExportData(format);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      `playlog-export-${stamp}.${format}`,
      content,
      format === 'json' ? 'application/json' : 'text/csv;charset=utf-8',
    );
    setExportMessage(`Exported ${format.toUpperCase()} (${content.length.toLocaleString()} bytes).`);
  };

  return (
    <div className="view-stack" data-testid="settings-view">
      <header className="view-header">
        <div>
          <h1 className="view-title">Settings</h1>
          <p className="view-subtitle">
            Local-only preferences saved automatically. Zero telemetry, zero keylogging.
          </p>
        </div>
      </header>

      <section className="surface section-panel">
        <h2 className="panel-title">Tracking</h2>

        <div className="settings-grid">
          <label className="field">
            <span className="field-label">Idle timeout (minutes)</span>
            <input
              id="setting-idle-minutes"
              data-testid="setting-idle-minutes"
              type="number"
              min={1}
              max={30}
              className="input tabular-input"
              value={Math.round(settings.idleThresholdMs / 60_000)}
              onChange={(event) => {
                const mins = Math.min(30, Math.max(1, Number(event.target.value) || 1));
                onUpdateSettings({ idleThresholdMs: mins * 60_000 });
              }}
            />
          </label>

          <label className="field">
            <span className="field-label">Poll interval (seconds)</span>
            <input
              id="setting-poll-seconds"
              data-testid="setting-poll-seconds"
              type="number"
              min={1}
              max={10}
              className="input tabular-input"
              value={Math.round(settings.pollIntervalMs / 1_000)}
              onChange={(event) => {
                const secs = Math.min(10, Math.max(1, Number(event.target.value) || 1));
                onUpdateSettings({ pollIntervalMs: secs * 1_000 });
              }}
            />
          </label>

          <label className="field">
            <span className="field-label">Minimum session (seconds)</span>
            <input
              id="setting-min-session"
              data-testid="setting-min-session"
              type="number"
              min={0}
              max={300}
              className="input tabular-input"
              value={Math.round(settings.minSessionMs / 1_000)}
              onChange={(event) => {
                const secs = Math.min(300, Math.max(0, Number(event.target.value) || 0));
                onUpdateSettings({ minSessionMs: secs * 1_000 });
              }}
            />
          </label>

          <label className="field">
            <span className="field-label">Alt-tab coalesce gap (seconds)</span>
            <input
              id="setting-coalesce-gap"
              data-testid="setting-coalesce-gap"
              type="number"
              min={0}
              max={600}
              className="input tabular-input"
              value={Math.round(settings.coalesceGapMs / 1_000)}
              onChange={(event) => {
                const secs = Math.min(600, Math.max(0, Number(event.target.value) || 0));
                onUpdateSettings({ coalesceGapMs: secs * 1_000 });
              }}
            />
          </label>
        </div>
      </section>

      <section className="surface section-panel">
        <h2 className="panel-title">System</h2>

        <label className="toggle-row">
          <span>
            <span className="toggle-label">Launch on Windows startup</span>
            <span className="toggle-hint">Active in the packaged Windows desktop app.</span>
          </span>
          <input
            id="setting-launch-startup"
            data-testid="setting-launch-startup"
            type="checkbox"
            checked={settings.launchOnStartup}
            onChange={(event) => {
              onUpdateSettings({ launchOnStartup: event.target.checked });
            }}
          />
        </label>

        <label className="toggle-row">
          <span>
            <span className="toggle-label">Minimize to system tray on close</span>
            <span className="toggle-hint">Keep background playtime tracking running quietly.</span>
          </span>
          <input
            id="setting-minimize-tray"
            data-testid="setting-minimize-tray"
            type="checkbox"
            checked={settings.minimizeToTray}
            onChange={(event) => {
              onUpdateSettings({ minimizeToTray: event.target.checked });
            }}
          />
        </label>
      </section>

      <section className="surface section-panel">
        <h2 className="panel-title">Data &amp; privacy</h2>
        <p className="view-subtitle">
          Playlog stores all data locally. Idle detection uses Windows last-input timestamps only —
          no keystrokes, mouse coordinates, clipboard, or screenshots are ever captured.
        </p>

        <div className="header-actions">
          <button
            type="button"
            id="export-json-btn"
            data-testid="export-json-btn"
            className="btn btn-secondary"
            onClick={() => {
              handleExport('json');
            }}
          >
            Export JSON
          </button>
          <button
            type="button"
            id="export-csv-btn"
            data-testid="export-csv-btn"
            className="btn btn-secondary"
            onClick={() => {
              handleExport('csv');
            }}
          >
            Export CSV
          </button>
          <button
            type="button"
            id="clear-all-data-btn"
            data-testid="clear-all-data-btn"
            className="btn btn-ghost-danger"
            onClick={() => {
              setConfirmClearOpen(true);
            }}
          >
            Clear all data
          </button>
        </div>

        {exportMessage ? (
          <div className="inline-banner" data-testid="export-status">
            {exportMessage}
          </div>
        ) : null}
      </section>

      <section className="surface section-panel">
        <div className="panel-header">
          <h2 className="panel-title">Environment</h2>
          <span className="source-tag">
            {adapterMode === 'windows-live' ? 'Windows Live Tracker' : 'Simulated Demo Mode'}
          </span>
        </div>

        {adapterMode === 'demo' ? (
          <div className="demo-controls-row">
            <select
              id="demo-game-select"
              data-testid="demo-game-select"
              className="select"
              aria-label="Game to simulate"
              value={selectedDemoGameId || (database.games[0]?.id ?? '')}
              onChange={(event) => {
                setSelectedDemoGameId(event.target.value);
              }}
            >
              {database.games.map((game) => (
                <option key={game.id} value={game.id}>
                  {game.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="settings-demo-start"
              className="btn btn-primary btn-sm"
              disabled={database.games.length === 0}
              onClick={() => {
                const target = selectedDemoGameId || database.games[0]?.id;
                if (target) {
                  onStartDemoGame(target);
                }
              }}
            >
              Start
            </button>
            <button
              type="button"
              data-testid="settings-demo-idle"
              className="btn btn-secondary btn-sm"
              disabled={!tracker.activeSession}
              onClick={onToggleDemoIdle}
            >
              {isSimulatingIdle ? 'Resume' : 'Go idle'}
            </button>
            <button
              type="button"
              data-testid="settings-demo-stop"
              className="btn btn-secondary btn-sm"
              disabled={!tracker.activeSession}
              onClick={onStopDemoSession}
            >
              Stop
            </button>
          </div>
        ) : (
          <p className="view-subtitle">
            Reading active foreground executable and global idle timestamp via Win32.
          </p>
        )}
      </section>

      <ConfirmDangerDialog
        open={confirmClearOpen}
        title="Clear all playtime data?"
        description="This permanently removes all games and recorded sessions from this device. Your tracking settings will be preserved."
        confirmLabel="Clear all data"
        onCancel={() => {
          setConfirmClearOpen(false);
        }}
        onConfirm={() => {
          onClearAllData();
          setConfirmClearOpen(false);
        }}
      />
    </div>
  );
}
