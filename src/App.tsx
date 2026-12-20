import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Layers,
  LayoutGrid,
  List,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  type BookEntry,
  type BookOwnership,
  type BookStatus,
} from './types/book';
import { SAMPLE_BOOKS } from './data/sampleBooks';
import {
  deleteCachedBook,
  getCachedBooks,
  saveCachedBooks,
  upsertCachedBook,
} from './lib/idb';
import {
  deleteBookEntry,
  fetchBookEntries,
  getCloudSession,
  isCloudConfigured,
  onCloudAuthChange,
  upsertBookEntries,
  upsertBookEntry,
} from './lib/supabase';
import { BookCard } from './components/BookCard';
import { BookIndexTable } from './components/BookIndexTable';
import { BookStackView } from './components/BookStackView';
import { BookStatsView } from './components/BookStatsView';
import { BookDetailModal } from './components/BookDetailModal';
import { BookFormModal } from './components/BookFormModal';
import { AuthModal } from './components/AuthModal';
import './styles/books.scss';

export interface BooksAppProps {
  embedded?: boolean;
}

type StatusFilter = 'all' | BookStatus | 'stats';
type OwnershipFilter = 'all' | BookOwnership;
type ViewMode = 'grid' | 'index' | 'stack';
type SortBy = 'publish_year' | 'date_finished' | 'rating';

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'reading', label: 'Reading' },
  { key: 'want', label: 'Want to Read' },
  { key: 'read', label: 'Read' },
  { key: 'stats', label: 'Stats' },
];

export const App: React.FC<BooksAppProps> = ({ embedded = false }) => {
  const [books, setBooks] = useState<BookEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Filters & view state
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortBy>('publish_year');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  // Modals
  const [viewingBook, setViewingBook] = useState<BookEntry | null>(null);
  const [editingBook, setEditingBook] = useState<BookEntry | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  const isAuthenticated = !!userEmail;

  const lastAuthUserIdRef = React.useRef<string | null | undefined>(undefined);
  const hydrateSeqRef = React.useRef(0);

  const hydrateFromCloud = useCallback(async (knownSession?: Awaited<ReturnType<typeof getCloudSession>>) => {
    const seq = ++hydrateSeqRef.current;
    const session = knownSession !== undefined ? knownSession : await getCloudSession();
    if (seq !== hydrateSeqRef.current) return;

    const userId = session?.user?.id ?? null;
    lastAuthUserIdRef.current = userId;
    const authed = !!userId;
    setUserEmail(session?.user?.email ?? null);

    if (authed) {
      const cached = await getCachedBooks();
      if (seq !== hydrateSeqRef.current) return;
      if (cached.length > 0) {
        setBooks(cached);
        setLoading(false);
      }

      const remote = await fetchBookEntries();
      if (seq !== hydrateSeqRef.current) return;
      if (remote !== null) {
        setBooks(remote);
        await saveCachedBooks(remote);
      } else if (cached.length === 0) {
        setBooks([]);
      }
      setLoading(false);
    } else {
      setBooks(SAMPLE_BOOKS);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void hydrateFromCloud();

    if (!isCloudConfigured()) return;
    const unsubscribe = onCloudAuthChange((session) => {
      const nextUserId = session?.user?.id ?? null;
      setUserEmail(session?.user?.email ?? null);
      // Only re-hydrate if auth user actually changed (skip duplicate INITIAL_SESSION / TOKEN_REFRESHED)
      if (lastAuthUserIdRef.current !== undefined && nextUserId === lastAuthUserIdRef.current) {
        return;
      }
      void hydrateFromCloud(session);
    });
    return unsubscribe;
  }, [hydrateFromCloud]);

  // Lock body scroll when any modal is open
  useEffect(() => {
    const anyModalOpen = !!viewingBook || isFormOpen || isAuthOpen;
    if (!anyModalOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [viewingBook, isFormOpen, isAuthOpen]);

  // Reading years auto-populated from date_finished
  const readingYears = useMemo(() => {
    const set = new Set<string>();
    for (const b of books) {
      if (b.date_finished && /^\d{4}/.test(b.date_finished)) {
        set.add(b.date_finished.slice(0, 4));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [books]);

  // Reset year filter if selected year no longer exists
  useEffect(() => {
    if (yearFilter !== 'all' && !readingYears.includes(yearFilter)) {
      setYearFilter('all');
    }
  }, [readingYears, yearFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: books.length,
      reading: 0,
      want: 0,
      read: 0,
      stats: 0,
    };
    for (const b of books) {
      counts[b.status] += 1;
    }
    return counts;
  }, [books]);

  const ownershipCounts = useMemo(() => {
    let owned = 0;
    let wantToOwn = 0;
    for (const b of books) {
      if (b.ownership === 'owned') owned += 1;
      else if (b.ownership === 'want_to_own') wantToOwn += 1;
    }
    return { owned, wantToOwn };
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return books
      .filter((book) => {
        if (statusFilter !== 'all' && book.status !== statusFilter) return false;
        if (ownershipFilter !== 'all' && book.ownership !== ownershipFilter) return false;
        if (favoritesOnly && !book.favorite) return false;
        if (yearFilter !== 'all') {
          if (!book.date_finished || !book.date_finished.startsWith(yearFilter)) {
            return false;
          }
        }
        if (q) {
          const haystack = [book.title, book.author, book.notes, book.quotes]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Currently reading first on All
        if (statusFilter === 'all') {
          const rankA = a.status === 'reading' ? 0 : 1;
          const rankB = b.status === 'reading' ? 0 : 1;
          if (rankA !== rankB) return rankA - rankB;
        }
        if (sortBy === 'rating' && (statusFilter === 'read' || statusFilter === 'all')) {
          const ratingA = a.rating ?? -1;
          const ratingB = b.rating ?? -1;
          if (ratingA !== ratingB) return ratingB - ratingA;
        }
        if (sortBy === 'date_finished' && (statusFilter === 'read' || statusFilter === 'all')) {
          const dateA = a.date_finished || '';
          const dateB = b.date_finished || '';
          if (dateA !== dateB) {
            if (!dateA) return 1;
            if (!dateB) return -1;
            return dateB.localeCompare(dateA);
          }
        }
        const yearA = a.publish_year ?? -Infinity;
        const yearB = b.publish_year ?? -Infinity;
        if (yearA !== yearB) return yearB - yearA;
        return a.title.localeCompare(b.title);
      });
  }, [books, statusFilter, ownershipFilter, favoritesOnly, yearFilter, sortBy, searchQuery]);

  const readingStackBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return books
      .filter((book) => {
        if (book.status !== 'reading') return false;
        if (ownershipFilter !== 'all' && book.ownership !== ownershipFilter) return false;
        if (favoritesOnly && !book.favorite) return false;
        if (q) {
          const haystack = [book.title, book.author, book.notes, book.quotes]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [books, ownershipFilter, favoritesOnly, searchQuery]);

  const wantStackBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return books
      .filter((book) => {
        if (book.status !== 'want') return false;
        if (ownershipFilter !== 'all' && book.ownership !== ownershipFilter) return false;
        if (favoritesOnly && !book.favorite) return false;
        if (q) {
          const haystack = [book.title, book.author, book.notes, book.quotes]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const orderA = a.want_order ?? Number.MAX_SAFE_INTEGER;
        const orderB = b.want_order ?? Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) return orderA - orderB;
        const yearA = a.publish_year ?? -Infinity;
        const yearB = b.publish_year ?? -Infinity;
        if (yearA !== yearB) return yearB - yearA;
        return a.title.localeCompare(b.title);
      });
  }, [books, ownershipFilter, favoritesOnly, searchQuery]);

  async function handleReorderWantStack(orderedVisibleIds: string[]) {
    setSyncError(null);
    const now = new Date().toISOString();

    // Build full ordered list of all `want` books (visible reordered first, any hidden/filtered after)
    const allWant = books
      .filter((b) => b.status === 'want')
      .sort((a, b) => (a.want_order ?? Number.MAX_SAFE_INTEGER) - (b.want_order ?? Number.MAX_SAFE_INTEGER));

    const visibleSet = new Set(orderedVisibleIds);
    const hiddenWantIds = allWant.filter((b) => !visibleSet.has(b.id)).map((b) => b.id);
    const finalOrderIds = [...orderedVisibleIds, ...hiddenWantIds];

    const orderMap = new Map<string, number>();
    finalOrderIds.forEach((id, idx) => orderMap.set(id, idx));

    const changedBooks: BookEntry[] = [];
    const nextBooks = books.map((b) => {
      if (b.status !== 'want') return b;
      const nextOrder = orderMap.get(b.id);
      if (nextOrder === undefined || b.want_order === nextOrder) return b;
      const updated: BookEntry = {
        ...b,
        want_order: nextOrder,
        updated_at: now,
      };
      changedBooks.push(updated);
      return updated;
    });

    if (changedBooks.length === 0) return;

    setBooks(nextBooks);
    if (isAuthenticated) {
      await saveCachedBooks(nextBooks);
      const { error } = await upsertBookEntries(changedBooks);
      if (error) setSyncError(`Sync warning: ${error}`);
    }
  }

  async function handleSaveBook(entry: BookEntry) {
    setSyncError(null);
    const existing = books.find((b) => b.id === entry.id);
    const coverChanged = existing && existing.cover_url !== entry.cover_url;
    const normalizedEntry: BookEntry = {
      ...entry,
      spine_style: coverChanged ? null : entry.spine_style ?? existing?.spine_style ?? null,
      want_order:
        entry.want_order !== undefined
          ? entry.want_order
          : existing?.want_order ?? (entry.status === 'want' ? 0 : null),
    };

    setBooks((prev) => {
      const exists = prev.some((b) => b.id === normalizedEntry.id);
      return exists
        ? prev.map((b) => (b.id === normalizedEntry.id ? normalizedEntry : b))
        : [normalizedEntry, ...prev];
    });

    if (viewingBook?.id === normalizedEntry.id) {
      setViewingBook(normalizedEntry);
    }
    setIsFormOpen(false);
    setEditingBook(null);

    if (isAuthenticated) {
      await upsertCachedBook(normalizedEntry);
      const { error } = await upsertBookEntry(normalizedEntry);
      if (error) setSyncError(`Sync warning: ${error}`);
    }
  }

  async function handleQuickUpdate(entry: BookEntry) {
    setSyncError(null);
    setBooks((prev) => prev.map((b) => (b.id === entry.id ? entry : b)));
    if (viewingBook?.id === entry.id) {
      setViewingBook(entry);
    }
    if (isAuthenticated) {
      await upsertCachedBook(entry);
      const { error } = await upsertBookEntry(entry);
      if (error) setSyncError(`Sync warning: ${error}`);
    }
  }

  function handleToggleFavorite(book: BookEntry, e: React.MouseEvent) {
    e.stopPropagation();
    const updated: BookEntry = {
      ...book,
      favorite: !book.favorite,
      updated_at: new Date().toISOString(),
    };
    void handleQuickUpdate(updated);
  }

  async function handleDeleteBook(id: string) {
    setSyncError(null);
    setBooks((prev) => prev.filter((b) => b.id !== id));
    if (viewingBook?.id === id) {
      setViewingBook(null);
    }
    if (isAuthenticated) {
      await deleteCachedBook(id);
      const { error } = await deleteBookEntry(id);
      if (error) setSyncError(`Delete warning: ${error}`);
    }
  }

  function openNewBookModal() {
    setEditingBook(null);
    setIsFormOpen(true);
  }

  function openEditBookModal(book: BookEntry) {
    setViewingBook(null);
    setEditingBook(book);
    setIsFormOpen(true);
  }

  function clearAllFilters() {
    setStatusFilter('all');
    setOwnershipFilter('all');
    setFavoritesOnly(false);
    setYearFilter('all');
    setSearchQuery('');
  }

  const hasActiveFilters =
    statusFilter !== 'all' ||
    ownershipFilter !== 'all' ||
    favoritesOnly ||
    yearFilter !== 'all' ||
    searchQuery.trim().length > 0;

  return (
    <div className={`books-app${embedded ? ' books-app--embedded' : ''}`}>
      {/* Top Bar */}
      <header className="bks-topbar">
        <div className="bks-topbar-inner">
          <div className="bks-brand">
            <span className="bks-brand-dot" aria-hidden="true" />
            <span className="bks-brand-name">ARCHIVAL</span>
            <span className="bks-brand-sep" aria-hidden="true">//</span>
            <span className="bks-brand-sub">BOOKS</span>
          </div>

          <div className="bks-topbar-actions">
            {!embedded && (
              <button
                type="button"
                className={`bks-sync-btn${isAuthenticated ? ' bks-sync-btn--connected' : ''}`}
                onClick={() => setIsAuthOpen(true)}
                title={isAuthenticated ? `Synced as ${userEmail}` : 'Sign in to sync archive'}
              >
                {isAuthenticated ? (
                  <Cloud size={14} strokeWidth={1.75} />
                ) : (
                  <CloudOff size={14} strokeWidth={1.75} />
                )}
                <span className="bks-sync-label">
                  {isAuthenticated ? 'Synced' : 'Sign In'}
                </span>
              </button>
            )}

            <button
              type="button"
              className="bks-btn bks-btn--primary"
              onClick={openNewBookModal}
            >
              <Plus size={15} strokeWidth={2} />
              <span>Log Book</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="bks-main">
        {/* Status Tabs + View Toggle */}
        <section className="bks-controls" aria-label="Library filters">
          <div className="bks-controls-row bks-controls-row--tabs">
            <nav className="bks-tabs" aria-label="Reading status">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  className={`bks-tab${statusFilter === tab.key ? ' bks-tab--active' : ''}`}
                  onClick={() => {
                    setStatusFilter(tab.key);
                    if (tab.key === 'want') {
                      setViewMode('stack');
                    } else if (tab.key !== 'reading' && viewMode === 'stack') {
                      setViewMode('grid');
                    }
                  }}
                >
                  <span>{tab.label}</span>
                  {tab.key !== 'stats' && (
                    <span className="bks-tab-count">{statusCounts[tab.key]}</span>
                  )}
                </button>
              ))}
            </nav>

            {statusFilter !== 'stats' && (
            <div className="bks-view-toggle" role="group" aria-label="View mode">
              <button
                type="button"
                className={`bks-view-btn${viewMode === 'grid' ? ' bks-view-btn--active' : ''}`}
                onClick={() => setViewMode('grid')}
                aria-label="Cover Grid"
                title="Cover Grid"
              >
                <LayoutGrid size={15} strokeWidth={1.75} />
                <span className="bks-view-label">Grid</span>
              </button>
              <button
                type="button"
                className={`bks-view-btn${viewMode === 'index' ? ' bks-view-btn--active' : ''}`}
                onClick={() => setViewMode('index')}
                aria-label="Compact Index"
                title="Compact Index"
              >
                <List size={15} strokeWidth={1.75} />
                <span className="bks-view-label">Index</span>
              </button>
              {(statusFilter === 'want' || statusFilter === 'reading') && (
                <button
                  type="button"
                  className={`bks-view-btn${viewMode === 'stack' ? ' bks-view-btn--active' : ''}`}
                  onClick={() => setViewMode('stack')}
                  aria-label="Reading Stack"
                  title="Reading Stack"
                >
                  <Layers size={15} strokeWidth={1.75} />
                  <span className="bks-view-label">Stack</span>
                </button>
              )}
            </div>
            )}
          </div>

          {/* Search, Favorites, Year Filter (hidden on Stats page) */}
          {statusFilter !== 'stats' && (
          <div className="bks-controls-row bks-controls-row--filters">
            <div className="bks-search-wrap">
              <Search size={14} className="bks-search-icon" />
              <input
                type="text"
                className="bks-search-input"
                placeholder="Search title, author, notes, quotes…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search books"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="bks-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="bks-filter-group">
              <button
                type="button"
                className={`bks-pill bks-pill--fav${favoritesOnly ? ' bks-pill--active' : ''}`}
                onClick={() => setFavoritesOnly((prev) => !prev)}
                aria-pressed={favoritesOnly}
                title="Show favorites only"
              >
                <Star size={12} fill={favoritesOnly ? 'currentColor' : 'none'} strokeWidth={1.75} />
                <span>Favorites</span>
              </button>

              <select
                className="bks-year-select"
                value={ownershipFilter}
                onChange={(e) => setOwnershipFilter(e.target.value as OwnershipFilter)}
                aria-label="Filter by ownership"
              >
                <option value="all">All Copies</option>
                <option value="owned">
                  Owned{ownershipCounts.owned > 0 ? ` (${ownershipCounts.owned})` : ''}
                </option>
                <option value="want_to_own">
                  Want to Own{ownershipCounts.wantToOwn > 0 ? ` (${ownershipCounts.wantToOwn})` : ''}
                </option>
              </select>

              {(statusFilter === 'read' || statusFilter === 'all') && viewMode !== 'stack' && (
                <select
                  className="bks-year-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  aria-label="Sort books by"
                >
                  <option value="publish_year">Sort: Publish Year</option>
                  <option value="date_finished">Sort: Date Read</option>
                  <option value="rating">Sort: Rating</option>
                </select>
              )}

              {readingYears.length > 0 && statusFilter !== 'want' && viewMode !== 'stack' && (
                <select
                  className="bks-year-select"
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  aria-label="Filter by reading year"
                >
                  <option value="all">All Years</option>
                  {readingYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          )}
        </section>

        {!isAuthenticated && !loading && (
          <div className="bks-notice-bar">
            <span>Showing sample reading archive.</span>
            {!embedded && (
              <button
                type="button"
                className="bks-text-btn"
                onClick={() => setIsAuthOpen(true)}
              >
                Sign in to sync your library
              </button>
            )}
          </div>
        )}

        {syncError && <div className="bks-alert-error">{syncError}</div>}

        {/* Library Content */}
        {loading ? (
          <div className="bks-empty">
            <p className="bks-mono bks-muted">Loading library…</p>
          </div>
        ) : statusFilter === 'stats' ? (
          <BookStatsView books={books} onSelect={setViewingBook} />
        ) : filteredBooks.length === 0 ? (
          <div className="bks-empty">
            <h2 className="bks-empty-title">No books match your filters</h2>
            <p className="bks-empty-sub">
              {hasActiveFilters
                ? 'Try clearing a filter or broadening your search.'
                : 'Log your first book to begin your reading archive.'}
            </p>
            <div className="bks-empty-actions">
              {hasActiveFilters && (
                <button
                  type="button"
                  className="bks-btn bks-btn--outline"
                  onClick={clearAllFilters}
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                className="bks-btn bks-btn--primary"
                onClick={openNewBookModal}
              >
                <Plus size={14} strokeWidth={2} />
                <span>Log Book</span>
              </button>
            </div>
          </div>
        ) : viewMode === 'stack' ? (
          readingStackBooks.length === 0 && wantStackBooks.length === 0 ? (
            <div className="bks-empty">
              <h2 className="bks-empty-title">No books in your reading stack</h2>
              <p className="bks-empty-sub">
                {hasActiveFilters
                  ? 'Try clearing a filter or broadening your search.'
                  : 'Add books to Reading or Want to Read to plan your stack.'}
              </p>
              <div className="bks-empty-actions">
                {hasActiveFilters && (
                  <button
                    type="button"
                    className="bks-btn bks-btn--outline"
                    onClick={clearAllFilters}
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <BookStackView
              readingBooks={readingStackBooks}
              books={wantStackBooks}
              onReorder={(ids) => void handleReorderWantStack(ids)}
              onSelect={setViewingBook}
            />
          )
        ) : viewMode === 'grid' ? (
          <section className="bks-grid" aria-label="Book covers">
            {filteredBooks.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                onSelect={setViewingBook}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </section>
        ) : (
          <section aria-label="Reading index">
            <BookIndexTable
              books={filteredBooks}
              onSelect={setViewingBook}
              onToggleFavorite={handleToggleFavorite}
            />
          </section>
        )}
      </main>

      {/* Modals */}
      {viewingBook && (
        <BookDetailModal
          book={viewingBook}
          onClose={() => setViewingBook(null)}
          onEdit={openEditBookModal}
          onDelete={(id) => void handleDeleteBook(id)}
          onQuickUpdate={(updated) => void handleQuickUpdate(updated)}
        />
      )}

      {isFormOpen && (
        <BookFormModal
          initialBook={editingBook}
          isAuthenticated={isAuthenticated}
          onClose={() => {
            setIsFormOpen(false);
            setEditingBook(null);
          }}
          onSave={(entry) => void handleSaveBook(entry)}
        />
      )}

      {isAuthOpen && (
        <AuthModal
          userEmail={userEmail}
          onClose={() => setIsAuthOpen(false)}
          onAuthSuccess={() => void hydrateFromCloud()}
        />
      )}
    </div>
  );
};

export default App;
