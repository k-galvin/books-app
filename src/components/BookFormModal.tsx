import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Search, Upload, X } from 'lucide-react';
import {
  FORMAT_LABELS,
  OWNERSHIP_LABELS,
  STATUS_LABELS,
  type BookEntry,
  type BookFormat,
  type BookOwnership,
  type BookSearchResult,
  type BookStatus,
} from '../types/book';
import { searchBooks } from '../lib/bookSearch';
import { compressCoverImage } from '../lib/imageUtils';
import { uploadBookCover } from '../lib/supabase';
import { BookCover } from './BookCover';
import { StarRating } from './StarRating';

interface BookFormModalProps {
  initialBook: BookEntry | null;
  isAuthenticated: boolean;
  onClose: () => void;
  onSave: (book: BookEntry) => void;
}

const FORMATS: BookFormat[] = ['print', 'ebook', 'audio'];
const STATUSES: BookStatus[] = ['want', 'reading', 'read'];
const OWNERSHIP_OPTIONS: Array<{ value: BookOwnership | null; label: string }> = [
  { value: null, label: 'Library / None' },
  { value: 'want_to_own', label: OWNERSHIP_LABELS.want_to_own },
  { value: 'owned', label: OWNERSHIP_LABELS.owned },
];

function generateBookId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `book-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const BookFormModal: React.FC<BookFormModalProps> = ({
  initialBook,
  isAuthenticated,
  onClose,
  onSave,
}) => {
  const isEditing = !!initialBook;
  const [bookId] = useState<string>(() => initialBook?.id || generateBookId());

  // Live book search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BookSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchDone, setSearchDone] = useState(false);

  // Form fields
  const [externalId, setExternalId] = useState<string | null>(initialBook?.external_id ?? null);
  const [title, setTitle] = useState(initialBook?.title ?? '');
  const [author, setAuthor] = useState(initialBook?.author ?? '');
  const [publishYear, setPublishYear] = useState(
    initialBook?.publish_year ? String(initialBook.publish_year) : ''
  );
  const [pageCount, setPageCount] = useState(
    initialBook?.page_count ? String(initialBook.page_count) : ''
  );
  const [coverUrl, setCoverUrl] = useState(initialBook?.cover_url ?? '');
  const [format, setFormat] = useState<BookFormat>(initialBook?.format ?? 'print');
  const [status, setStatus] = useState<BookStatus>(initialBook?.status ?? 'want');
  const [rating, setRating] = useState<number | null>(initialBook?.rating ?? null);
  const [dateStarted, setDateStarted] = useState(initialBook?.date_started ?? '');
  const [dateFinished, setDateFinished] = useState(initialBook?.date_finished ?? '');
  const [favorite, setFavorite] = useState(initialBook?.favorite ?? false);
  const [ownership, setOwnership] = useState<BookOwnership | null>(initialBook?.ownership ?? null);
  const [notes, setNotes] = useState(initialBook?.notes ?? '');
  const [quotes, setQuotes] = useState(initialBook?.quotes ?? '');

  // Cover upload state
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Debounced live search when typing
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearchDone(false);
      setSearching(false);
      return;
    }

    const timer = window.setTimeout(() => {
      void runSearch(q);
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  async function runSearch(q: string) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setSearchDone(false);
    try {
      const results = await searchBooks(q, controller.signal);
      if (!controller.signal.aborted) {
        setSearchResults(results);
        setSearchDone(true);
      }
    } catch {
      if (!controller.signal.aborted) {
        setSearchResults([]);
        setSearchDone(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        setSearching(false);
      }
    }
  }

  function applySearchResult(result: BookSearchResult) {
    setExternalId(result.external_id);
    setTitle(result.title);
    setAuthor(result.author);
    setPublishYear(result.publish_year ? String(result.publish_year) : '');
    setPageCount(result.page_count ? String(result.page_count) : '');
    if (result.cover_url) {
      setCoverUrl(result.cover_url);
    }
    setSearchResults([]);
    setSearchDone(false);
    setSearchQuery('');
    setFormError(null);
  }

  async function handleCoverFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    if (!isAuthenticated) {
      setUploadError('Sign in to upload custom cover images, or paste an HTTPS cover URL below.');
      e.target.value = '';
      return;
    }

    setUploadingCover(true);
    try {
      const compressedBlob = await compressCoverImage(file, 900, 0.82);
      const { url, error } = await uploadBookCover(bookId, compressedBlob);
      if (error || !url) {
        setUploadError(error || 'Cover upload failed.');
      } else {
        setCoverUrl(url);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Title is required.');
      return;
    }

    const trimmedCover = coverUrl.trim();
    if (trimmedCover.startsWith('data:')) {
      setFormError('Inline data URLs are not supported. Upload an image or paste an HTTPS URL.');
      return;
    }

    const parsedYear = publishYear.trim() ? Number(publishYear.trim()) : null;
    const parsedPages = pageCount.trim() ? Number(pageCount.trim()) : null;
    const now = new Date().toISOString();

    const entry: BookEntry = {
      id: bookId,
      user_id: initialBook?.user_id || '',
      external_id: externalId,
      title: trimmedTitle,
      author: author.trim(),
      publish_year: parsedYear && Number.isFinite(parsedYear) ? parsedYear : null,
      page_count: parsedPages && Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : null,
      cover_url: trimmedCover || null,
      format,
      status,
      rating,
      date_started: dateStarted.trim() || null,
      date_finished: dateFinished.trim() || null,
      favorite,
      ownership,
      notes: notes.trim(),
      quotes: quotes.trim(),
      created_at: initialBook?.created_at || now,
      updated_at: now,
    };

    onSave(entry);
  }

  return (
    <div
      className="bks-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit book' : 'Log book'}
    >
      <div className="bks-modal bks-modal--form" onClick={(e) => e.stopPropagation()}>
        <header className="bks-modal-header">
          <div className="bks-modal-overline">
            {isEditing ? 'EDIT ENTRY' : 'LOG BOOK'}
          </div>
          <button
            type="button"
            className="bks-icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </header>

        <form className="bks-form" onSubmit={handleSubmit}>
          <div className="bks-modal-body bks-form-body">
            {/* Quick Search & Auto-Fill */}
            <div className="bks-lookup-box">
              <label className="bks-field-label" htmlFor="bks-lookup-input">
                Quick Search &amp; Auto-Fill
              </label>
              <div className="bks-lookup-input-wrap">
                <Search size={15} className="bks-lookup-icon" />
                <input
                  id="bks-lookup-input"
                  type="text"
                  className="bks-input bks-input--with-icon"
                  placeholder="Search by title, author, or ISBN…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoComplete="off"
                />
                {searching && <Loader2 size={15} className="bks-spin bks-lookup-spinner" />}
                {searchQuery && !searching && (
                  <button
                    type="button"
                    className="bks-lookup-clear"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults([]);
                      setSearchDone(false);
                    }}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {searchResults.length > 0 && (
                <ul className="bks-lookup-results" role="listbox">
                  {searchResults.map((item) => (
                    <li key={`${item.source}-${item.external_id}`}>
                      <button
                        type="button"
                        className="bks-lookup-item"
                        onClick={() => applySearchResult(item)}
                      >
                        <div className="bks-lookup-thumb">
                          <BookCover
                            coverUrl={item.cover_url}
                            title={item.title}
                            author={item.author}
                            compact
                          />
                        </div>
                        <div className="bks-lookup-meta">
                          <div className="bks-lookup-title">{item.title}</div>
                          <div className="bks-lookup-author">{item.author || 'Unknown author'}</div>
                          <div className="bks-lookup-sub">
                            {item.publish_year ?? '—'}
                            {item.page_count ? ` · ${item.page_count}p` : ''}
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {searchDone && !searching && searchResults.length === 0 && (
                <div className="bks-lookup-empty">
                  No catalog matches found — enter details manually below.
                </div>
              )}
            </div>

            {formError && <div className="bks-alert-error">{formError}</div>}

            {/* Cover preview + core metadata */}
            <div className="bks-form-top-grid">
              <div className="bks-form-cover-col">
                <div className="bks-form-cover-preview">
                  <BookCover
                    coverUrl={coverUrl.trim() || null}
                    title={title.trim() || 'Untitled'}
                    author={author.trim()}
                    year={publishYear ? Number(publishYear) : null}
                  />
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCoverFileChange}
                  className="bks-hidden-input"
                />
                <button
                  type="button"
                  className="bks-btn bks-btn--outline bks-btn--full"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingCover}
                >
                  {uploadingCover ? (
                    <Loader2 size={13} className="bks-spin" />
                  ) : (
                    <Upload size={13} strokeWidth={1.75} />
                  )}
                  <span>{uploadingCover ? 'Uploading…' : 'Upload Cover'}</span>
                </button>
                {uploadError && <div className="bks-field-error">{uploadError}</div>}
              </div>

              <div className="bks-form-fields-col">
                <div className="bks-field">
                  <label className="bks-field-label" htmlFor="bks-title">
                    Title *
                  </label>
                  <input
                    id="bks-title"
                    type="text"
                    className="bks-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Real Estate"
                    required
                  />
                </div>

                <div className="bks-field">
                  <label className="bks-field-label" htmlFor="bks-author">
                    Author
                  </label>
                  <input
                    id="bks-author"
                    type="text"
                    className="bks-input"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="e.g. Deborah Levy"
                  />
                </div>

                <div className="bks-field-row-2">
                  <div className="bks-field">
                    <label className="bks-field-label" htmlFor="bks-year">
                      Publish Year
                    </label>
                    <input
                      id="bks-year"
                      type="number"
                      inputMode="numeric"
                      className="bks-input bks-mono"
                      value={publishYear}
                      onChange={(e) => setPublishYear(e.target.value)}
                      placeholder="2021"
                    />
                  </div>

                  <div className="bks-field">
                    <label className="bks-field-label" htmlFor="bks-pages">
                      Pages
                    </label>
                    <input
                      id="bks-pages"
                      type="number"
                      inputMode="numeric"
                      className="bks-input bks-mono"
                      value={pageCount}
                      onChange={(e) => setPageCount(e.target.value)}
                      placeholder="304"
                    />
                  </div>
                </div>

                <div className="bks-field">
                  <label className="bks-field-label" htmlFor="bks-cover-url">
                    Cover Image URL
                  </label>
                  <input
                    id="bks-cover-url"
                    type="url"
                    className="bks-input bks-mono"
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    placeholder="https://covers.openlibrary.org/..."
                  />
                </div>
              </div>
            </div>

            {/* Status & Format */}
            <div className="bks-field-row-2">
              <div className="bks-field">
                <span className="bks-field-label">Status</span>
                <div className="bks-status-switcher">
                  {STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`bks-seg-btn${status === st ? ' bks-seg-btn--active' : ''}`}
                      onClick={() => setStatus(st)}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bks-field">
                <span className="bks-field-label">Format</span>
                <div className="bks-status-switcher">
                  {FORMATS.map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      className={`bks-seg-btn${format === fmt ? ' bks-seg-btn--active' : ''}`}
                      onClick={() => setFormat(fmt)}
                    >
                      {FORMAT_LABELS[fmt]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Ownership */}
            <div className="bks-field">
              <span className="bks-field-label">Copy Ownership</span>
              <div className="bks-status-switcher">
                {OWNERSHIP_OPTIONS.map((opt) => (
                  <button
                    key={opt.value ?? 'none'}
                    type="button"
                    className={`bks-seg-btn${ownership === opt.value ? ' bks-seg-btn--active' : ''}`}
                    onClick={() => setOwnership(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Rating & Favorite */}
            <div className="bks-field-row-2 bks-field-row-align">
              <div className="bks-field">
                <span className="bks-field-label">Rating (half-stars supported)</span>
                <div className="bks-detail-rating-row">
                  <StarRating value={rating} onChange={setRating} size="lg" showNumeric />
                  {rating !== null && (
                    <button
                      type="button"
                      className="bks-text-btn"
                      onClick={() => setRating(null)}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="bks-field">
                <span className="bks-field-label">Highlight</span>
                <label className="bks-checkbox-label">
                  <input
                    type="checkbox"
                    checked={favorite}
                    onChange={(e) => setFavorite(e.target.checked)}
                  />
                  <span>Mark as Favorite</span>
                </label>
              </div>
            </div>

            {/* Dates */}
            <div className="bks-field-row-2">
              <div className="bks-field">
                <label className="bks-field-label" htmlFor="bks-started">
                  Date Started
                </label>
                <input
                  id="bks-started"
                  type="date"
                  className="bks-input bks-mono"
                  value={dateStarted}
                  onChange={(e) => setDateStarted(e.target.value)}
                />
              </div>

              <div className="bks-field">
                <label className="bks-field-label" htmlFor="bks-finished">
                  Date Finished
                </label>
                <input
                  id="bks-finished"
                  type="date"
                  className="bks-input bks-mono"
                  value={dateFinished}
                  onChange={(e) => setDateFinished(e.target.value)}
                />
              </div>
            </div>

            {/* Notes */}
            <div className="bks-field">
              <label className="bks-field-label" htmlFor="bks-notes">
                Notes &amp; Review
              </label>
              <textarea
                id="bks-notes"
                className="bks-textarea"
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Impressions, themes, edition details, or who recommended it…"
              />
            </div>

            {/* Quotes */}
            <div className="bks-field">
              <label className="bks-field-label" htmlFor="bks-quotes">
                Quotes &amp; Passages (separate multiple with a blank line)
              </label>
              <textarea
                id="bks-quotes"
                className="bks-textarea bks-textarea--serif"
                rows={4}
                value={quotes}
                onChange={(e) => setQuotes(e.target.value)}
                placeholder="Paste memorable sentences or passages…"
              />
            </div>
          </div>

          <footer className="bks-modal-footer">
            <button type="button" className="bks-btn bks-btn--ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="bks-btn bks-btn--primary"
              disabled={uploadingCover}
            >
              {isEditing ? 'Save Changes' : 'Add to Library'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
