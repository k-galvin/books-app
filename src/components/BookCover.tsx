import React, { useEffect, useState } from 'react';

interface BookCoverProps {
  coverUrl: string | null;
  title: string;
  author: string;
  year?: number | null;
  compact?: boolean;
}

export const BookCover: React.FC<BookCoverProps> = ({
  coverUrl,
  title,
  author,
  year,
  compact = false,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl]);

  const showImage = !!coverUrl && !failed;

  return (
    <div className={`bks-cover${compact ? ' bks-cover--compact' : ''}`}>
      {showImage ? (
        <img
          src={coverUrl}
          alt={`${title} cover`}
          className="bks-cover-img"
          loading="lazy"
          onError={() => setFailed(true)}
          onLoad={(e) => {
            // Open Library returns a 1x1 pixel GIF when a cover is unavailable
            if (e.currentTarget.naturalWidth <= 2 || e.currentTarget.naturalHeight <= 2) {
              setFailed(true);
            }
          }}
        />
      ) : (
        <div className="bks-cover-fallback" aria-label={title}>
          <div className="bks-cover-spine" aria-hidden="true" />
          <div className="bks-cover-fallback-inner">
            <div className="bks-cover-fallback-top">
              <span className="bks-cover-fallback-dot" aria-hidden="true" />
              {year && !compact && <span className="bks-cover-fallback-year">{year}</span>}
            </div>
            <div className="bks-cover-fallback-body">
              <div className="bks-cover-fallback-title">{title}</div>
              {author && <div className="bks-cover-fallback-author">{author}</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
