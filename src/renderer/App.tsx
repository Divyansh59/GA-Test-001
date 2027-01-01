import { useEffect, useState } from 'react';
import type { AppInfo } from '../shared/types';

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    const bridge = window.playlogApi;
    if (!bridge) {
      return;
    }
    let cancelled = false;
    void bridge.getAppInfo().then((result) => {
      if (!cancelled) {
        setInfo(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const modeLabel = info
    ? info.adapterMode === 'windows-live'
      ? 'Windows Live Tracker'
      : 'Simulated Demo Mode'
    : 'Browser Preview (Demo Ready)';

  return (
    <main className="scaffold-shell" data-testid="app-shell">
      <section className="scaffold-card" aria-labelledby="playlog-heading">
        <h1 id="playlog-heading" className="scaffold-title">
          Playlog
        </h1>
        <p className="scaffold-subtitle">
          Minimalistic, local-first active playtime tracking for installed games.
        </p>
        <div className="scaffold-status" data-testid="runtime-status">
          <span className="status-dot" aria-hidden="true" />
          <span>{modeLabel}</span>
          {info ? <span className="tabular">v{info.version}</span> : null}
        </div>
      </section>
    </main>
  );
}
