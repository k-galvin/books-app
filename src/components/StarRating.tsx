import React, { useId } from 'react';

interface StarRatingProps {
  value: number | null;
  onChange?: (next: number | null) => void;
  size?: 'sm' | 'md' | 'lg';
  showNumeric?: boolean;
}

export const StarRating: React.FC<StarRatingProps> = ({
  value,
  onChange,
  size = 'sm',
  showNumeric = false,
}) => {
  const uid = useId();
  const interactive = typeof onChange === 'function';
  const current = value ?? 0;

  const pixelSize = size === 'lg' ? 20 : size === 'md' ? 15 : 12;

  function handleSelect(score: number) {
    if (!onChange) return;
    if (value === score) {
      onChange(null);
    } else {
      onChange(score);
    }
  }

  return (
    <div
      className={`bks-stars bks-stars--${size}${interactive ? ' bks-stars--interactive' : ''}`}
      aria-label={value ? `Rated ${value} out of 5` : 'Unrated'}
    >
      <div className="bks-stars-row">
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const filled = current >= starIndex;
          const half = !filled && current >= starIndex - 0.5;
          const clipId = `${uid}-half-${starIndex}`;

          return (
            <span key={starIndex} className="bks-star-unit" style={{ width: pixelSize, height: pixelSize }}>
              <svg
                width={pixelSize}
                height={pixelSize}
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <defs>
                  <clipPath id={clipId}>
                    <rect x="0" y="0" width="12" height="24" />
                  </clipPath>
                </defs>
                {/* Base outline star */}
                <path
                  d="M12 2.4l2.92 6.07 6.68.92-4.86 4.68 1.18 6.63L12 17.52 6.08 20.7l1.18-6.63L2.4 9.39l6.68-.92L12 2.4z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  fill={filled ? 'currentColor' : 'none'}
                  className={filled ? 'bks-star-filled' : 'bks-star-empty'}
                />
                {half && (
                  <path
                    d="M12 2.4l2.92 6.07 6.68.92-4.86 4.68 1.18 6.63L12 17.52 6.08 20.7l1.18-6.63L2.4 9.39l6.68-.92L12 2.4z"
                    fill="currentColor"
                    clipPath={`url(#${clipId})`}
                    className="bks-star-filled"
                  />
                )}
              </svg>

              {interactive && (
                <>
                  <button
                    type="button"
                    className="bks-star-hit bks-star-hit--left"
                    onClick={() => handleSelect(starIndex - 0.5)}
                    title={`Rate ${starIndex - 0.5} stars`}
                    aria-label={`Rate ${starIndex - 0.5} out of 5`}
                  />
                  <button
                    type="button"
                    className="bks-star-hit bks-star-hit--right"
                    onClick={() => handleSelect(starIndex)}
                    title={`Rate ${starIndex} stars`}
                    aria-label={`Rate ${starIndex} out of 5`}
                  />
                </>
              )}
            </span>
          );
        })}
      </div>

      {showNumeric && value !== null && (
        <span className="bks-stars-num">{value.toFixed(1)}</span>
      )}
    </div>
  );
};
