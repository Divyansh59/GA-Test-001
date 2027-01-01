import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import type { GameSource } from '../../shared/types';
import type { PlaylogClientSnapshot } from '../api/client';
import { Duration } from '../components/Duration';
import { EmptyState } from '../components/EmptyState';
import { formatRelativeTime, formatSourceLabel } from '../utils/format';
import { aggregateByGame, mergeSessions } from '../utils/sessions';

type SourceFilter = 'all' | GameSource;
type SortOption = 'most-played' | 'recent' | 'title';
type ViewMode = 'grid' | 'list';

const SOURCE_FILTERS: readonly SourceFilter[] = ['all', 'steam', 'epic', 'gog', 'xbox', 'custom'];

interface LibraryViewProps {
  snapshot: PlaylogClientSnapshot;
  nowMs: number;
  focusSearchTrigger: number;
  onSelectGame: (gameId: string) => void;
  onRescan: () => Promise<number>;
  onAddCustomGame: (title: string, executablePath: string) => void;
}

export function LibraryView({
  snapshot,
  nowMs,
  focusSearchTrigger,
  onSelectGame,
  onRescan,
  onAddCustomGame,
}: LibraryViewProps) {
  const { database, tracker } = snapshot;
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('most-played');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customExe, setCustomExe] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (focusSearchTrigger > 0) {
      searchRef.current?.focus();
    }
  }, [focusSearchTrigger]);

  useEffect(() => {
    if (!addOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setAddOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [addOpen]);

  const allSessions = useMemo(
    () => mergeSessions(database.sessions, tracker.activeSession),
    [database.sessions, tracker.activeSession],
  );
  const statsMap = useMemo(() => aggregateByGame(allSessions), [allSessions]);

  const filteredGames = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const list = database.games
      .filter((game) => (sourceFilter === 'all' ? true : game.source === sourceFilter))
      .filter((game) =>
        normalizedQuery.length === 0 ? true : game.title.toLowerCase().includes(normalizedQuery),
      )
      .map((game) => {
        const stats = statsMap.get(game.id) ?? {
          activeMs: 0,
          idleExcludedMs: 0,
          sessionCount: 0,
          longestSessionMs: 0,
          lastPlayedMs: null,
        };
        return { game, stats };
      });

    list.sort((a, b) => {
      if (sortBy === 'title') {
        return a.game.title.localeCompare(b.game.title);
      }
      if (sortBy === 'recent') {
        return (b.stats.lastPlayedMs ?? 0) - (a.stats.lastPlayedMs ?? 0);
      }
      return b.stats.activeMs - a.stats.activeMs;
    });
    return list;
  }, [database.games, query, sourceFilter, sortBy, statsMap]);

  const handleRescan = async () => {
    setIsScanning(true);
    setScanMessage(null);
    try {
      const count = await onRescan();
      setScanMessage(`Scan complete — ${count} game${count === 1 ? '' : 's'} checked.`);
    } finally {
      setIsScanning(false);
    }
  };

  const handleSubmitCustomGame = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = customTitle.trim();
    const trimmedExe = customExe.trim();
    if (trimmedTitle.length === 0 || trimmedExe.length === 0) {
      setFormError('Enter both a game title and executable path.');
      return;
    }
    onAddCustomGame(trimmedTitle, trimmedExe);
    setCustomTitle('');
    setCustomExe('');
    setFormError(null);
    setAddOpen(false);
  };

  return (
    <div className="view-stack" data-testid="library-view">
      <header className="view-header">
        <div>
          <h1 className="view-title">Library</h1>
          <p className="view-subtitle">
            {database.games.length} installed or custom game{database.games.length === 1 ? '' : 's'}.
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            id="rescan-library-btn"
            data-testid="rescan-library-btn"
            className="btn btn-secondary"
            disabled={isScanning}
            onClick={() => {
              void handleRescan();
            }}
          >
            {isScanning ? 'Scanning…' : 'Rescan'}
          </button>
          <button
            type="button"
            id="add-custom-game-btn"
            data-testid="add-custom-game-btn"
            className="btn btn-primary"
            onClick={() => {
              setFormError(null);
              setAddOpen(true);
            }}
          >
            + Add game
          </button>
        </div>
      </header>

      {scanMessage ? (
        <div className="inline-banner" data-testid="rescan-status">
          {scanMessage}
        </div>
      ) : null}

      <section className="toolbar surface" aria-label="Library filters">
        <input
          ref={searchRef}
          id="library-search"
          data-testid="library-search"
          type="search"
          className="input search-input"
          placeholder="Search games…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />

        <div className="chip-row" role="group" aria-label="Filter by source">
          {SOURCE_FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              id={`filter-source-${filter}`}
              data-testid={`filter-source-${filter}`}
              className={`chip${sourceFilter === filter ? ' chip-active' : ''}`}
              aria-pressed={sourceFilter === filter}
              onClick={() => {
                setSourceFilter(filter);
              }}
            >
              {filter === 'all' ? 'All' : formatSourceLabel(filter)}
            </button>
          ))}
        </div>

        <div className="toolbar-right">
          <select
            id="library-sort"
            data-testid="library-sort"
            className="select"
            aria-label="Sort games"
            value={sortBy}
            onChange={(event) => {
              setSortBy(event.target.value as SortOption);
            }}
          >
            <option value="most-played">Most played</option>
            <option value="recent">Recently played</option>
            <option value="title">Title A–Z</option>
          </select>

          <div className="segmented" role="group" aria-label="View layout">
            <button
              type="button"
              id="library-view-grid"
              data-testid="library-view-grid"
              className={`seg-btn${viewMode === 'grid' ? ' seg-btn-active' : ''}`}
              aria-pressed={viewMode === 'grid'}
              onClick={() => {
                setViewMode('grid');
              }}
            >
              Grid
            </button>
            <button
              type="button"
              id="library-view-list"
              data-testid="library-view-list"
              className={`seg-btn${viewMode === 'list' ? ' seg-btn-active' : ''}`}
              aria-pressed={viewMode === 'list'}
              onClick={() => {
                setViewMode('list');
              }}
            >
              List
            </button>
          </div>
        </div>
      </section>

      {filteredGames.length === 0 ? (
        <div className="surface">
          <EmptyState
            title="No matching games"
            description="Try clearing your search filter, rescanning installed games, or adding a custom executable."
            actionLabel="Clear filters"
            actionTestId="library-clear-filters-btn"
            onAction={() => {
              setQuery('');
              setSourceFilter('all');
            }}
          />
        </div>
      ) : (
        <div
          className={viewMode === 'grid' ? 'library-grid' : 'library-list'}
          data-testid="library-items"
          data-view-mode={viewMode}
        >
          {filteredGames.map(({ game, stats }) => (
            <button
              key={game.id}
              type="button"
              data-testid={`library-game-${game.id}`}
              className={viewMode === 'grid' ? 'game-card surface' : 'game-row surface'}
              onClick={() => {
                onSelectGame(game.id);
              }}
            >
              <div className="game-card-top">
                <span className="game-card-title">{game.title}</span>
                <div className="tag-cluster">
                  {game.excluded ? <span className="source-tag tag-muted">Excluded</span> : null}
                  <span className="source-tag">{formatSourceLabel(game.source)}</span>
                </div>
              </div>
              <div className="game-card-meta">
                <span className="game-card-time">
                  <Duration ms={stats.activeMs} />
                </span>
                <span className="game-card-last">
                  {formatRelativeTime(stats.lastPlayedMs, nowMs)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {addOpen ? (
        <div
          className="modal-backdrop"
          data-testid="add-game-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-game-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setAddOpen(false);
            }
          }}
        >
          <form className="modal-panel surface" onSubmit={handleSubmitCustomGame}>
            <h2 id="add-game-title" className="modal-title">
              Add custom game
            </h2>
            <p className="modal-desc">Track any standalone Windows executable manually.</p>

            <label className="field">
              <span className="field-label">Game title</span>
              <input
                id="custom-game-title"
                data-testid="custom-game-title"
                type="text"
                className="input"
                placeholder="e.g. Factorio"
                maxLength={120}
                value={customTitle}
                onChange={(event) => {
                  setCustomTitle(event.target.value);
                  setFormError(null);
                }}
                autoFocus
              />
            </label>

            <label className="field">
              <span className="field-label">Executable path</span>
              <input
                id="custom-game-exe"
                data-testid="custom-game-exe"
                type="text"
                className="input tabular-input"
                placeholder="C:\Games\Factorio\bin\x64\factorio.exe"
                maxLength={500}
                value={customExe}
                onChange={(event) => {
                  setCustomExe(event.target.value);
                  setFormError(null);
                }}
              />
            </label>

            {formError ? (
              <p className="form-error" role="alert">
                {formError}
              </p>
            ) : null}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                data-testid="add-game-cancel"
                onClick={() => {
                  setAddOpen(false);
                }}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" data-testid="add-game-submit">
                Add game
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
