import React from 'react';
import { Star } from 'lucide-react';
import { FORMAT_LABELS, OWNERSHIP_LABELS, STATUS_LABELS, type BookEntry } from '../types/book';
import { StarRating } from './StarRating';

interface BookIndexTableProps {
  books: BookEntry[];
  onSelect: (book: BookEntry) => void;
  onToggleFavorite: (book: BookEntry, e: React.MouseEvent) => void;
}

export const BookIndexTable: React.FC<BookIndexTableProps> = ({
  books,
  onSelect,
  onToggleFavorite,
}) => {
  return (
    <div className="bks-index-wrap">
      <table className="bks-index-table">
        <thead>
          <tr>
            <th className="bks-col-fav" aria-label="Favorite" />
            <th className="bks-col-title">Title</th>
            <th className="bks-col-author">Author</th>
            <th className="bks-col-format">Format</th>
            <th className="bks-col-year">Finished</th>
            <th className="bks-col-pages">Pages</th>
            <th className="bks-col-rating">Rating</th>
            <th className="bks-col-status">Status</th>
          </tr>
        </thead>
        <tbody>
          {books.map((book) => {
            const finishedYear = book.date_finished ? book.date_finished.slice(0, 4) : '—';
            return (
              <tr
                key={book.id}
                className="bks-index-row"
                onClick={() => onSelect(book)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(book);
                  }
                }}
              >
                <td className="bks-col-fav">
                  <button
                    type="button"
                    className={`bks-index-fav${book.favorite ? ' bks-index-fav--active' : ''}`}
                    onClick={(e) => onToggleFavorite(book, e)}
                    aria-label={book.favorite ? 'Unfavorite' : 'Favorite'}
                  >
                    <Star size={13} fill={book.favorite ? 'currentColor' : 'none'} strokeWidth={1.75} />
                  </button>
                </td>
                <td className="bks-col-title">
                  <span className="bks-index-title">{book.title}</span>
                  {book.publish_year && (
                    <span className="bks-index-pubyear">{book.publish_year}</span>
                  )}
                  {book.ownership && (
                    <span className={`bks-ownership-tag bks-ownership-tag--${book.ownership}`}>
                      {OWNERSHIP_LABELS[book.ownership]}
                    </span>
                  )}
                </td>
                <td className="bks-col-author">
                  <span className="bks-index-author">{book.author || '—'}</span>
                </td>
                <td className="bks-col-format">
                  <span className="bks-mono">{FORMAT_LABELS[book.format]}</span>
                </td>
                <td className="bks-col-year">
                  <span className="bks-mono">{finishedYear}</span>
                </td>
                <td className="bks-col-pages">
                  <span className="bks-mono">{book.page_count ?? '—'}</span>
                </td>
                <td className="bks-col-rating">
                  {book.rating !== null ? (
                    <StarRating value={book.rating} size="sm" />
                  ) : (
                    <span className="bks-mono bks-muted">—</span>
                  )}
                </td>
                <td className="bks-col-status">
                  <span className={`bks-status-pill bks-status-pill--${book.status}`}>
                    {STATUS_LABELS[book.status]}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
