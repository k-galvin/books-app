import React, { useEffect, useState } from 'react';
import { Pencil, Star, Trash2, X } from 'lucide-react';
import {
  OWNERSHIP_LABELS,
  STATUS_LABELS,
  type BookEntry,
  type BookOwnership,
  type BookStatus,
} from '../types/book';
import { BookCover } from './BookCover';
import { StarRating } from './StarRating';

interface BookDetailModalProps {
  book: BookEntry;
  onClose: () => void;
  onEdit: (book: BookEntry) => void;
  onDelete: (id: string) => void;
  onQuickUpdate: (updated: BookEntry) => void;
}

const STATUSES: BookStatus[] = ['want', 'reading', 'read'];
const OWNERSHIP_OPTIONS: Array<{ value: BookOwnership | null; label: string }> = [
  { value: null, label: 'Library / None' },
  { value: 'want_to_own', label: OWNERSHIP_LABELS.want_to_own },
  { value: 'owned', label: OWNERSHIP_LABELS.owned },
];

function formatDisplayDate(iso: string | null): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const BookDetailModal: React.FC<BookDetailModalProps> = ({
  book,
  onClose,
  onEdit,
  onDelete,
  onQuickUpdate,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function handleStatusChange(nextStatus: BookStatus) {
    if (nextStatus === book.status) return;
    const today = todayIso();
    const updated: BookEntry = {
      ...book,
      status: nextStatus,
      date_started:
        nextStatus === 'reading' && !book.date_started ? today : book.date_started,
      date_finished:
        nextStatus === 'read' && !book.date_finished ? today : book.date_finished,
      updated_at: new Date().toISOString(),
    };
    onQuickUpdate(updated);
  }

  function handleRatingChange(nextRating: number | null) {
    onQuickUpdate({
      ...book,
      rating: nextRating,
      updated_at: new Date().toISOString(),
    });
  }

  function handleToggleFavorite() {
    onQuickUpdate({
      ...book,
      favorite: !book.favorite,
      updated_at: new Date().toISOString(),
    });
  }

  function handleOwnershipChange(nextOwnership: BookOwnership | null) {
    if ((book.ownership ?? null) === nextOwnership) return;
    onQuickUpdate({
      ...book,
      ownership: nextOwnership,
      updated_at: new Date().toISOString(),
    });
  }

  const quoteBlocks = book.quotes
    .split(/\n{2,}/)
    .map((q) => q.trim())
    .filter(Boolean);

  return (
    <div
      className="bks-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={book.title}
    >
      <div className="bks-modal bks-modal--detail" onClick={(e) => e.stopPropagation()}>
        <header className="bks-modal-header">
          <div className="bks-modal-overline">
            {book.publish_year && <span>{book.publish_year}</span>}
            {book.publish_year && book.page_count && <span className="bks-dot">·</span>}
            {book.page_count && <span>{book.page_count} pages</span>}
            {book.ownership && (
              <>
                {(book.publish_year || book.page_count) && <span className="bks-dot">·</span>}
                <span>{OWNERSHIP_LABELS[book.ownership]}</span>
              </>
            )}
          </div>

          <div className="bks-modal-header-actions">
            <button
              type="button"
              className={`bks-icon-btn${book.favorite ? ' bks-icon-btn--active' : ''}`}
              onClick={handleToggleFavorite}
              aria-label={book.favorite ? 'Remove from favorites' : 'Mark as favorite'}
              title={book.favorite ? 'Favorited' : 'Favorite'}
            >
              <Star size={16} fill={book.favorite ? 'currentColor' : 'none'} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="bks-icon-btn"
              onClick={() => onEdit(book)}
              aria-label="Edit book"
              title="Edit"
            >
              <Pencil size={15} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="bks-icon-btn"
              onClick={onClose}
              aria-label="Close"
              title="Close"
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>
        </header>

        <div className="bks-modal-body bks-detail-body">
          <div className="bks-detail-hero">
            <div className="bks-detail-cover">
              <BookCover
                coverUrl={book.cover_url}
                title={book.title}
                author={book.author}
                year={book.publish_year}
              />
            </div>

            <div className="bks-detail-info">
              <h2 className="bks-detail-title">{book.title}</h2>
              {book.author && <div className="bks-detail-author">{book.author}</div>}

              <div className="bks-detail-section">
                <span className="bks-field-label">Status</span>
                <div className="bks-status-switcher" role="group" aria-label="Reading status">
                  {STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`bks-seg-btn${book.status === st ? ' bks-seg-btn--active' : ''}`}
                      onClick={() => handleStatusChange(st)}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bks-detail-section">
                <span className="bks-field-label">Copy Ownership</span>
                <div className="bks-status-switcher" role="group" aria-label="Copy ownership">
                  {OWNERSHIP_OPTIONS.map((opt) => (
                    <button
                      key={opt.value ?? 'none'}
                      type="button"
                      className={`bks-seg-btn${(book.ownership ?? null) === opt.value ? ' bks-seg-btn--active' : ''}`}
                      onClick={() => handleOwnershipChange(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bks-detail-section">
                <span className="bks-field-label">Rating</span>
                <div className="bks-detail-rating-row">
                  <StarRating
                    value={book.rating}
                    onChange={handleRatingChange}
                    size="lg"
                    showNumeric
                  />
                  {book.rating !== null && (
                    <button
                      type="button"
                      className="bks-text-btn"
                      onClick={() => handleRatingChange(null)}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="bks-detail-dates">
                <div className="bks-date-cell">
                  <span className="bks-field-label">Started</span>
                  <span className="bks-mono">{formatDisplayDate(book.date_started)}</span>
                </div>
                <div className="bks-date-cell">
                  <span className="bks-field-label">Finished</span>
                  <span className="bks-mono">{formatDisplayDate(book.date_finished)}</span>
                </div>
                <div className="bks-date-cell">
                  <span className="bks-field-label">Copy</span>
                  <span className="bks-mono">
                    {book.ownership ? OWNERSHIP_LABELS[book.ownership] : 'Library'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {book.notes.trim() && (
            <section className="bks-detail-block">
              <h3 className="bks-section-heading">Notes &amp; Review</h3>
              <div className="bks-notes-text">{book.notes}</div>
            </section>
          )}

          {quoteBlocks.length > 0 && (
            <section className="bks-detail-block">
              <h3 className="bks-section-heading">Quotes &amp; Passages</h3>
              <div className="bks-quotes-list">
                {quoteBlocks.map((passage, idx) => (
                  <blockquote key={idx} className="bks-quote-item">
                    {passage}
                  </blockquote>
                ))}
              </div>
            </section>
          )}
        </div>

        <footer className="bks-modal-footer bks-detail-footer">
          {confirmDelete ? (
            <div className="bks-delete-confirm">
              <span className="bks-delete-confirm-text">Remove from archive?</span>
              <button
                type="button"
                className="bks-btn bks-btn--danger"
                onClick={() => onDelete(book.id)}
              >
                Confirm Delete
              </button>
              <button
                type="button"
                className="bks-btn bks-btn--ghost"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="bks-btn bks-btn--ghost bks-btn--danger-text"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={14} strokeWidth={1.75} />
              <span>Delete</span>
            </button>
          )}

          <button
            type="button"
            className="bks-btn bks-btn--primary"
            onClick={() => onEdit(book)}
          >
            <Pencil size={14} strokeWidth={1.75} />
            <span>Edit Entry</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
