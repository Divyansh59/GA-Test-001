import { BookOpen, LayoutGrid, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import type { GameSource } from '../../shared/types';
import type { PlayShelfClientSnapshot } from '../api/client';
import { Duration } from '../components/Duration';
import { GameCase } from '../components/GameCase';
import { getGameSourceLabel, getGameToneIndex, getOfficialCoverUrl } from '../utils/artwork-display';
import { aggregateByGame, mergeSessions } from '../utils/sessions';

interface LibraryViewProps {
  snapshot: PlayShelfClientSnapshot;
  nowMs: number;
  focusSearchTrigger: number;
  onSelectGame: (gameId: string) => void;
  onRescan: () => Promise<number>;
  onScanArtwork: () => Promise<void>;
  onAddCustomGame: (title: string, executablePath: string) => void;
}

const SOURCE_FILTERS: Array<{ id: 'all' | GameSource; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'steam', label: 'Steam' },
  { id: 'gog', label: 'GOG' },
  { id: 'epic', label: 'Epic' },
  { id: 'xbox', label: 'Xbox' },
  { id: 'custom', label: 'Standalone' },
];

type SortKey = 'recent' | 'most-played' | 'title';

/**
 * Library — switches fluidly between the upright Cover Wall and the physical Spine View.
 * Preserves search, store filter, sort, library rescan, official artwork refresh, and custom game add.
 */
export function LibraryView({
  snapshot,
  focusSearchTrigger,
  onSelectGame,
  onRescan,
  onScanArtwork,
  onAddCustomGame,
}: LibraryViewProps) {
  const { database, tracker } = snapshot;
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | GameSource>('all');
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customExe, setCustomExe] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (focusSearchTrigger > 0) {
      searchRef.current?.focus();
    }
  }, [focusSearchTrigger]);

  const allSessions = useMemo(
    () => mergeSessions(database.sessions, tracker.activeSession),
    [database.sessions, tracker.activeSession],
  );
  const statsMap = useMemo(() => aggregateByGame(allSessions), [allSessions]);

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = database.games
      .filter((game) => {
        if (sourceFilter !== 'all' && game.source !== sourceFilter) {
          return false;
        }
        if (q.length > 0 && !game.title.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .map((game) => {
        const stats = statsMap.get(game.id);
        return {
          game,
          activeMs: stats?.activeMs ?? 0,
          lastPlayedMs: stats?.lastPlayedMs ?? 0,
        };
      });

    list.sort((a, b) => {
      if (sortBy === 'title') {
        return a.game.title.localeCompare(b.game.title);
      }
      if (sortBy === 'most-played') {
        return b.activeMs - a.activeMs;
      }
      return b.lastPlayedMs - a.lastPlayedMs;
    });
    return list;
  }, [database.games, query, sourceFilter, sortBy, statsMap]);

  const handleRescan = async () => {
    setIsScanning(true);
    setStatusMessage('Scanning installed launchers…');
    try {
      const count = await onRescan();
      await onScanArtwork();
      setStatusMessage(`Scan complete — ${count} games checked.`);
    } catch {
      setStatusMessage('Scan could not finish. Check launcher permissions and retry.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleAddSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = customTitle.trim();
    const exe = customExe.trim();
    if (!title || !exe) {
      setFormError('Enter both a game title and executable path.');
      return;
    }
    onAddCustomGame(title, exe);
    setCustomTitle('');
    setCustomExe('');
    setFormError(null);
    setShowAddModal(false);
  };

  return (
    <div className="page-container" data-testid="library-view">
      <header className="editorial-header">
        <div>
          <span className="editorial-kicker">Your collection</span>
          <h1 className="editorial-title">Library</h1>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="collector-btn collector-btn-ghost"
            data-testid="rescan-library-btn"
            disabled={isScanning}
            onClick={() => {
              void handleRescan();
            }}
          >
            <RefreshCw size={14} className={isScanning ? 'spin-icon' : undefined} aria-hidden="true" />
            <span>{isScanning ? 'Scanning…' : 'Rescan games'}</span>
          </button>
          <button
            type="button"
            className="collector-btn collector-btn-primary"
            data-testid="add-custom-game-btn"
            onClick={() => {
              setShowAddModal(true);
            }}
          >
            <Plus size={14} aria-hidden="true" />
            <span>Add game</span>
          </button>
        </div>
      </header>

      {statusMessage ? (
        <p className="quiet-status-line" data-testid="rescan-status">
          {statusMessage}
        </p>
      ) : null}

      <div className="library-toolbar">
        <div className="library-search-wrap">
          <Search size={14} className="library-search-icon" aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            className="library-search-input"
            data-testid="library-search"
            placeholder="Find a title on the shelf…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          {query ? (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => {
                setQuery('');
              }}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>

        <div className="filter-tabs" role="tablist" aria-label="Filter by launcher">
          {SOURCE_FILTERS.map((item) => {
            const active = sourceFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`filter-source-${item.id}`}
                className={`filter-tab${active ? ' filter-tab-active' : ''}`}
                onClick={() => {
                  setSourceFilter(item.id);
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="library-right-controls">
          <select
            aria-label="Sort games"
            className="quiet-select"
            data-testid="library-sort"
            value={sortBy}
            onChange={(event) => {
              setSortBy(event.target.value as SortKey);
            }}
          >
            <option value="recent">Recently played</option>
            <option value="most-played">Most played</option>
            <option value="title">Title A–Z</option>
          </select>

          <div className="mode-switch" role="group" aria-label="Library view mode">
            <button
              type="button"
              data-testid="library-view-grid"
              className={`mode-btn${viewMode === 'grid' ? ' mode-btn-active' : ''}`}
              aria-pressed={viewMode === 'grid'}
              onClick={() => {
                setViewMode('grid');
              }}
              title="Cover wall"
            >
              <LayoutGrid size={14} aria-hidden="true" />
              <span>Wall</span>
            </button>
            <button
              type="button"
              data-testid="library-view-list"
              className={`mode-btn${viewMode === 'list' ? ' mode-btn-active' : ''}`}
              aria-pressed={viewMode === 'list'}
              onClick={() => {
                setViewMode('list');
              }}
              title="Spine shelf"
            >
              <BookOpen size={14} aria-hidden="true" />
              <span>Spines</span>
            </button>
          </div>
        </div>
      </div>

      {filteredGames.length === 0 ? (
        <div className="shelf-empty">
          <p className="shelf-empty-title">Nothing matches that filter.</p>
          <p className="shelf-empty-desc">Try clearing the search or rescanning your installed launchers.</p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="cover-wall" data-testid="library-items" data-view-mode="grid">
          {filteredGames.map(({ game, activeMs }, idx) => (
            <GameCase
              key={game.id}
              game={game}
              activeMs={activeMs}
              isLive={tracker.activeGame?.id === game.id && tracker.state === 'active'}
              testId={`library-game-${game.id}`}
              variant="wall"
              rankIndex={idx}
              onClick={() => {
                onSelectGame(game.id);
              }}
            />
          ))}
        </div>
      ) : (
        <div className="spine-shelf-wrap">
          <div className="spine-shelf" data-testid="library-items" data-view-mode="list">
            {filteredGames.map(({ game, activeMs }) => {
              const tone = getGameToneIndex(game.id);
              const coverUrl = getOfficialCoverUrl(game);
              return (
                <button
                  key={game.id}
                  type="button"
                  data-testid={`library-game-${game.id}`}
                  className={`game-spine sleeve-tone-${tone}`}
                  onClick={() => {
                    onSelectGame(game.id);
                  }}
                >
                  <span className="spine-source">{getGameSourceLabel(game.source)}</span>
                  <span className="spine-title">{game.title}</span>
                  <span className="spine-time tabular">
                    <Duration ms={activeMs} />
                  </span>
                  {coverUrl ? <img src={coverUrl} alt="" className="spine-peek-cover" loading="lazy" /> : null}
                </button>
              );
            })}
          </div>
          <div className="walnut-ledge" aria-hidden="true">
            <div className="walnut-ledge-top" />
            <div className="walnut-ledge-face" />
          </div>
        </div>
      )}

      {showAddModal ? (
        <div
          className="modal-backdrop"
          data-testid="add-game-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-game-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setShowAddModal(false);
            }
          }}
        >
          <form className="collector-modal" onSubmit={handleAddSubmit}>
            <h2 id="add-game-title" className="editorial-subtitle">
              Add standalone game
            </h2>
            <label className="field-label">
              <span>Title</span>
              <input
                type="text"
                className="collector-input"
                data-testid="custom-game-title"
                value={customTitle}
                onChange={(event) => {
                  setCustomTitle(event.target.value);
                }}
                placeholder="e.g. Factorio"
              />
            </label>
            <label className="field-label">
              <span>Executable path</span>
              <input
                type="text"
                className="collector-input mono-input"
                data-testid="custom-game-exe"
                value={customExe}
                onChange={(event) => {
                  setCustomExe(event.target.value);
                }}
                placeholder="C:\Games\Factorio\bin\x64\factorio.exe"
              />
            </label>
            {formError ? <p className="field-error">{formError}</p> : null}
            <div className="modal-actions">
              <button
                type="button"
                className="collector-btn collector-btn-ghost"
                onClick={() => {
                  setShowAddModal(false);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="collector-btn collector-btn-primary"
                data-testid="add-game-submit"
              >
                Add to shelf
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
