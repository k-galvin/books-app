import React from 'react';
import { Star } from 'lucide-react';
import { FORMAT_LABELS, OWNERSHIP_LABELS, STATUS_LABELS, type BookEntry } from '../types/book';
import { BookCover } from './BookCover';
import { StarRating } from './StarRating';

interface BookCardProps {
  book: BookEntry;
  onSelect: (book: BookEntry) => void;
  onToggleFavorite: (book: BookEntry, e: React.MouseEvent) => void;
}

export const BookCard: React.FC<BookCardProps> = ({
  book,
  onSelect,
  onToggleFavorite,
}) => {
  const finishedYear = book.date_finished ? book.date_finished.slice(0, 4) : null;

  return (
    <article
      className="bks-card"
      onClick={() => onSelect(book)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(book);
        }
      }}
    >
      <div className="bks-card-media">
        <BookCover
          coverUrl={book.cover_url}
          title={book.title}
          author={book.author}
          year={book.publish_year}
        />

        <span className={`bks-status-badge bks-status-badge--${book.status}`}>
          {STATUS_LABELS[book.status]}
        </span>

        <button
          type="button"
          className={`bks-fav-btn${book.favorite ? ' bks-fav-btn--active' : ''}`}
          onClick={(e) => onToggleFavorite(book, e)}
          aria-label={book.favorite ? 'Remove from favorites' : 'Mark as favorite'}
          title={book.favorite ? 'Remove from favorites' : 'Favorite'}
        >
          <Star size={13} fill={book.favorite ? 'currentColor' : 'none'} strokeWidth={1.75} />
        </button>
      </div>

      <div className="bks-card-body">
        <h3 className="bks-card-title">{book.title}</h3>
        {book.author && <div className="bks-card-author">{book.author}</div>}

        <div className="bks-card-meta">
          <div className="bks-card-meta-left">
            <span>{book.publish_year ?? '—'}</span>
            {book.page_count ? (
              <>
                <span className="bks-dot">·</span>
                <span>{book.page_count}p</span>
              </>
            ) : null}
            <span className="bks-dot">·</span>
            <span>{FORMAT_LABELS[book.format]}</span>
            {finishedYear && book.status === 'read' && (
              <>
                <span className="bks-dot">·</span>
                <span className="bks-meta-finished">’{finishedYear.slice(2)}</span>
              </>
            )}
          </div>
          {book.ownership && (
            <span className={`bks-ownership-tag bks-ownership-tag--${book.ownership}`}>
              {OWNERSHIP_LABELS[book.ownership]}
            </span>
          )}
        </div>

        {book.rating !== null && (
          <div className="bks-card-rating">
            <StarRating value={book.rating} size="sm" showNumeric />
          </div>
        )}
      </div>
    </article>
  );
};
