import React, { useMemo, useState } from 'react';
import type { BookEntry } from '../types/book';
import { BookCover } from './BookCover';

interface BookStatsViewProps {
  books: BookEntry[];
  onSelect: (book: BookEntry) => void;
}

interface TooltipState {
  book: BookEntry;
  x: number;
  y: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseReadDecimalYear(dateStr: string | null | undefined, seedId: string): number | null {
  if (!dateStr) return null;
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(dateStr.trim());
  if (!m) return null;
  const yr = Number(m[1]);
  const mo = m[2] ? Number(m[2]) : 1;
  const dy = m[3] ? Number(m[3]) : 1;
  if (yr < 1990 || yr > 2035) return null;

  // Placeholder Jan-01 dates get a tiny deterministic jitter so dots don't completely overlap
  if (mo === 1 && dy === 1) {
    let h = 0;
    for (let i = 0; i < seedId.length; i += 1) {
      h = (h * 31 + seedId.charCodeAt(i)) % 997;
    }
    const jitter = ((h % 19) - 9) * 0.014; // +-0.12 yr around Jan
    return yr + 0.06 + jitter;
  }

  const dayOfYear = (mo - 1) * 30.44 + (dy - 1);
  return yr + Math.min(0.99, dayOfYear / 365.25);
}

function hasExactDate(dateStr: string | null | undefined): boolean {
  if (!dateStr) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim()) && !dateStr.trim().endsWith('-01-01');
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

function hashOffset(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((Math.abs(h) % 1000) / 1000) - 0.5; // -0.5 .. +0.5
}

export const BookStatsView: React.FC<BookStatsViewProps> = ({ books, onSelect }) => {
  const [highlightFiveStar, setHighlightFiveStar] = useState(true);
  const [sizeByPages, setSizeByPages] = useState(false);
  const [showWantColumn, setShowWantColumn] = useState(true);
  const [cadenceMetric, setCadenceMetric] = useState<'books' | 'pages'>('books');
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const readBooks = useMemo(() => books.filter((b) => b.status === 'read'), [books]);
  const wantBooks = useMemo(() => books.filter((b) => b.status === 'want'), [books]);

  /* ---------------- 1. Published Year vs. Read Year ---------------- */
  const scatterData = useMemo(() => {
    const pts = readBooks
      .map((book) => {
        const rx = parseReadDecimalYear(book.date_finished, book.id);
        const py = book.publish_year;
        if (rx === null || !py || py < 1700) return null;
        return { book, rx, py };
      })
      .filter((p): p is { book: BookEntry; rx: number; py: number } => p !== null);

    const wantPts = wantBooks
      .filter((b) => b.publish_year && b.publish_year >= 1700)
      .map((book) => ({
        book,
        py: book.publish_year!,
        jx: hashOffset(book.id) * 0.42,
      }));

    const minReadYr = pts.length ? Math.floor(Math.min(...pts.map((p) => p.rx))) : 2012;
    const maxReadYr = pts.length ? Math.ceil(Math.max(...pts.map((p) => p.rx))) : 2027;
    const allPubYears = [...pts.map((p) => p.py), ...wantPts.map((p) => p.py)];
    const minPubYr = allPubYears.length
      ? Math.floor(Math.min(...allPubYears) / 20) * 20
      : 1800;
    const maxPubYr = Math.ceil((Math.max(2026, ...allPubYears) + 4) / 10) * 10;

    return { pts, wantPts, minReadYr, maxReadYr, minPubYr, maxPubYr };
  }, [readBooks, wantBooks]);

  /* ---------------- 2. Author Deep-Dives (3+ Read Books) ---------------- */
  const authorTimelines = useMemo(() => {
    const byAuthor = new Map<string, { book: BookEntry; rx: number }[]>();
    for (const b of readBooks) {
      const rx = parseReadDecimalYear(b.date_finished, b.id);
      if (rx === null) continue;
      const key = b.author.trim();
      if (!key) continue;
      const list = byAuthor.get(key) ?? [];
      list.push({ book: b, rx });
      byAuthor.set(key, list);
    }

    const rows = Array.from(byAuthor.entries())
      .filter(([, list]) => list.length >= 3)
      .map(([author, list]) => {
        const sorted = [...list].sort((a, b) => a.rx - b.rx);
        const fiveStars = sorted.filter((x) => (x.book.rating ?? 0) >= 5).length;
        return {
          author,
          items: sorted,
          count: sorted.length,
          fiveStars,
          minX: sorted[0].rx,
          maxX: sorted[sorted.length - 1].rx,
        };
      })
      .sort((a, b) => b.count - a.count || b.fiveStars - a.fiveStars || a.author.localeCompare(b.author));

    const minYr = rows.length ? Math.floor(Math.min(...rows.map((r) => r.minX))) : 2012;
    const maxYr = rows.length ? Math.ceil(Math.max(...rows.map((r) => r.maxX))) : 2027;
    return { rows, minYr, maxYr };
  }, [readBooks]);

  /* ---------------- 3. Length vs. Rating (Beeswarm) ---------------- */
  const lengthByRating = useMemo(() => {
    const buckets: { key: string; label: string; minR: number; maxR: number; items: BookEntry[] }[] = [
      { key: '5', label: '5 ★', minR: 4.5, maxR: 5.5, items: [] },
      { key: '4', label: '4 ★', minR: 3.75, maxR: 4.49, items: [] },
      { key: '3', label: '≤ 3.5 ★', minR: 0.5, maxR: 3.74, items: [] },
    ];

    let maxPages = 550;
    for (const b of readBooks) {
      if (!b.page_count || b.page_count <= 0 || !b.rating) continue;
      if (b.page_count > maxPages) maxPages = b.page_count;
      const bucket = buckets.find((bk) => b.rating! >= bk.minR && b.rating! <= bk.maxR);
      if (bucket) bucket.items.push(b);
    }

    const axisMax = Math.ceil(Math.min(720, maxPages) / 100) * 100;
    return {
      axisMax,
      buckets: buckets
        .filter((bk) => bk.items.length > 0)
        .map((bk) => ({
          ...bk,
          med: median(bk.items.map((b) => b.page_count!)),
        })),
    };
  }, [readBooks]);

  /* ---------------- 4. Seasonal Reading Cadence (Exact-Date Years) ---------------- */
  const seasonalCadence = useMemo(() => {
    const byYear = new Map<number, BookEntry[][]>();
    for (const b of readBooks) {
      if (!hasExactDate(b.date_finished)) continue;
      const yr = Number(b.date_finished!.slice(0, 4));
      const mo = Number(b.date_finished!.slice(5, 7)) - 1;
      if (yr < 2020 || mo < 0 || mo > 11) continue;
      if (!byYear.has(yr)) {
        byYear.set(yr, Array.from({ length: 12 }, () => []));
      }
      byYear.get(yr)![mo].push(b);
    }

    const years = Array.from(byYear.entries())
      .filter(([, months]) => months.reduce((s, m) => s + m.length, 0) >= 5)
      .sort((a, b) => b[0] - a[0])
      .map(([year, months]) => ({
        year,
        months,
        totalBooks: months.reduce((s, m) => s + m.length, 0),
        totalPages: months.reduce(
          (s, m) => s + m.reduce((ps, b) => ps + (b.page_count || 0), 0),
          0
        ),
      }));

    const maxMonthBooks = Math.max(
      1,
      ...years.flatMap((y) => y.months.map((m) => m.length))
    );
    const maxMonthPages = Math.max(
      1,
      ...years.flatMap((y) =>
        y.months.map((m) => m.reduce((ps, b) => ps + (b.page_count || 0), 0))
      )
    );

    return { years, maxMonthBooks, maxMonthPages };
  }, [readBooks]);

  function showTip(book: BookEntry, e: React.MouseEvent) {
    setTooltip({ book, x: e.clientX, y: e.clientY });
  }

  function moveTip(book: BookEntry, e: React.MouseEvent) {
    setTooltip({ book, x: e.clientX, y: e.clientY });
  }

  function hideTip() {
    setTooltip(null);
  }

  // Scatter SVG geometry (tall editorial ratio for crisp 2x2 card fit)
  const scW = 640;
  const scH = 440;
  const padL = 44;
  const padR = showWantColumn ? 72 : 18;
  const padT = 16;
  const padB = 28;
  const plotW = scW - padL - padR;
  const plotH = scH - padT - padB;

  const scX = (yr: number) =>
    padL +
    ((yr - scatterData.minReadYr) / Math.max(1, scatterData.maxReadYr - scatterData.minReadYr)) *
      plotW;
  const scY = (py: number) =>
    padT +
    plotH -
    ((py - scatterData.minPubYr) / Math.max(1, scatterData.maxPubYr - scatterData.minPubYr)) *
      plotH;

  const scYTicks: number[] = [];
  for (let y = scatterData.minPubYr; y <= scatterData.maxPubYr; y += 20) {
    scYTicks.push(y);
  }
  const scXTicks: number[] = [];
  for (let x = scatterData.minReadYr; x <= scatterData.maxReadYr; x += 1) {
    scXTicks.push(x);
  }

  // Diagonal line clipped to plot bounds (y = x)
  const diagStart = Math.max(scatterData.minReadYr, scatterData.minPubYr);
  const diagEnd = Math.min(scatterData.maxReadYr, scatterData.maxPubYr);

  // Author timeline SVG ticks
  const authTicks: number[] = [];
  for (let y = authorTimelines.minYr; y <= authorTimelines.maxYr; y += 2) {
    authTicks.push(y);
  }

  // Length beeswarm ticks
  const lenTicks: number[] = [];
  for (let p = 0; p <= lengthByRating.axisMax; p += 100) {
    lenTicks.push(p);
  }

  return (
    <div className="bks-stats">
      {/* 1. Published Year vs. Read Year */}
      <section className="bks-stat-card" aria-label="Published Year vs. Read Year">
        <div className="bks-stat-header">
          <div>
            <span className="bks-stat-overline">01 · READING ARCHIVE TIMELINE</span>
            <h2 className="bks-stat-title">Published Year vs. Read Year</h2>
            <p className="bks-stat-sub">
              Each dot is a book you&apos;ve read. Hover for its cover; click to open details.
            </p>
          </div>
          <div className="bks-stat-toggles">
            <button
              type="button"
              className={`bks-pill${highlightFiveStar ? ' bks-pill--active' : ''}`}
              onClick={() => setHighlightFiveStar((v) => !v)}
              aria-pressed={highlightFiveStar}
            >
              Highlight 5★
            </button>
            <button
              type="button"
              className={`bks-pill${sizeByPages ? ' bks-pill--active' : ''}`}
              onClick={() => setSizeByPages((v) => !v)}
              aria-pressed={sizeByPages}
            >
              Size by Pages
            </button>
            {wantBooks.length > 0 && (
              <button
                type="button"
                className={`bks-pill${showWantColumn ? ' bks-pill--active' : ''}`}
                onClick={() => setShowWantColumn((v) => !v)}
                aria-pressed={showWantColumn}
              >
                Show Want to Read
              </button>
            )}
          </div>
        </div>

        <div className="bks-chart-wrap">
          <svg
            viewBox={`0 0 ${scW} ${scH}`}
            className="bks-chart-svg"
            role="img"
            aria-label="Scatter plot of book publication year against year read"
          >
            {/* Horizontal grid lines */}
            {scYTicks.map((yr) => {
              const y = scY(yr);
              return (
                <g key={yr}>
                  <line x1={padL} y1={y} x2={padL + plotW} y2={y} className="bks-grid-line" />
                  <text x={padL - 10} y={y + 3} textAnchor="end" className="bks-axis-label">
                    {yr}
                  </text>
                </g>
              );
            })}

            {/* Vertical year ticks (every 2 years for crisp legibility in 2x2 grid) */}
            {scXTicks
              .filter((yr, idx) => idx % 2 === 0 || yr === scatterData.maxReadYr)
              .map((yr) => {
                const x = scX(yr);
                return (
                  <g key={yr}>
                    <line x1={x} y1={padT} x2={x} y2={padT + plotH} className="bks-grid-line bks-grid-line--v" />
                    <text x={x} y={scH - 8} textAnchor="middle" className="bks-axis-label">
                      {yr}
                    </text>
                  </g>
                );
              })}

            {/* Diagonal contemporary line (published in year read) */}
            {diagEnd > diagStart && (
              <line
                x1={scX(diagStart)}
                y1={scY(diagStart)}
                x2={scX(diagEnd)}
                y2={scY(diagEnd)}
                className="bks-diag-line"
              />
            )}

            {/* Want to Read margin strip */}
            {showWantColumn && (
              <g>
                <line
                  x1={padL + plotW + 14}
                  y1={padT}
                  x2={padL + plotW + 14}
                  y2={padT + plotH}
                  className="bks-want-divider"
                />
                <text
                  x={padL + plotW + 44}
                  y={scH - 8}
                  textAnchor="middle"
                  className="bks-axis-label bks-axis-label--accent"
                >
                  WANT
                </text>
                {scatterData.wantPts.map(({ book, py, jx }) => {
                  const cx = padL + plotW + 44 + jx * 32;
                  const cy = scY(py);
                  const r = sizeByPages
                    ? 3.4 + Math.min(4.8, ((book.page_count || 200) / 550) * 4.8)
                    : 4.2;
                  return (
                    <circle
                      key={book.id}
                      cx={cx}
                      cy={cy}
                      r={r}
                      className="bks-dot bks-dot--want"
                      onMouseEnter={(e) => showTip(book, e)}
                      onMouseMove={(e) => moveTip(book, e)}
                      onMouseLeave={hideTip}
                      onClick={() => onSelect(book)}
                    />
                  );
                })}
              </g>
            )}

            {/* Read book dots */}
            {scatterData.pts.map(({ book, rx, py }) => {
              const cx = scX(rx);
              const cy = scY(py);
              const isFive = (book.rating ?? 0) >= 5 || book.favorite;
              const r = sizeByPages
                ? 3.2 + Math.min(5.2, ((book.page_count || 200) / 550) * 5.2)
                : 4.3;
              const cls = highlightFiveStar
                ? isFive
                  ? 'bks-dot bks-dot--accent'
                  : 'bks-dot bks-dot--muted'
                : 'bks-dot bks-dot--accent';
              return (
                <circle
                  key={book.id}
                  cx={cx}
                  cy={cy}
                  r={r}
                  className={cls}
                  onMouseEnter={(e) => showTip(book, e)}
                  onMouseMove={(e) => moveTip(book, e)}
                  onMouseLeave={hideTip}
                  onClick={() => onSelect(book)}
                />
              );
            })}
          </svg>
        </div>

        <div className="bks-stat-legend">
          {highlightFiveStar && (
            <>
              <span className="bks-legend-item">
                <span className="bks-legend-dot bks-legend-dot--accent" /> 5★ / Favorite
              </span>
              <span className="bks-legend-item">
                <span className="bks-legend-dot bks-legend-dot--muted" /> Other Read
              </span>
            </>
          )}
          {showWantColumn && (
            <span className="bks-legend-item">
              <span className="bks-legend-dot bks-legend-dot--want" /> Want to Read
            </span>
          )}
          <span className="bks-legend-item">
            <span className="bks-legend-dash" /> Published the year read
          </span>
        </div>
      </section>

      {/* 2. Author Deep-Dives ("Obsession Timelines") */}
      {authorTimelines.rows.length > 0 && (
        <section className="bks-stat-card" aria-label="Author Deep-Dives">
          <div className="bks-stat-header">
            <div>
              <span className="bks-stat-overline">02 · AUTHOR DEEP-DIVES</span>
              <h2 className="bks-stat-title">Authors You&apos;ve Read 3+ Times</h2>
              <p className="bks-stat-sub">
                Each dot marks when you finished a book by that author — cobalt dots are 5★ reads.
              </p>
            </div>
            <span className="bks-stack-count">
              {authorTimelines.rows.length} AUTHORS
            </span>
          </div>

          <div className="bks-author-timelines">
            <div className="bks-author-axis-row">
              <span className="bks-author-name-col" />
              <div className="bks-author-track-axis">
                {authTicks.map((yr) => {
                  const pct =
                    ((yr - authorTimelines.minYr) /
                      Math.max(1, authorTimelines.maxYr - authorTimelines.minYr)) *
                    100;
                  return (
                    <span
                      key={yr}
                      className="bks-author-axis-tick"
                      style={{ left: `${pct}%` }}
                    >
                      {yr}
                    </span>
                  );
                })}
              </div>
              <span className="bks-author-count-col" />
            </div>

            {authorTimelines.rows.map((row) => {
              const spanRange = Math.max(1, authorTimelines.maxYr - authorTimelines.minYr);
              const leftPct = ((row.minX - authorTimelines.minYr) / spanRange) * 100;
              const rightPct = ((row.maxX - authorTimelines.minYr) / spanRange) * 100;

              return (
                <div key={row.author} className="bks-author-row">
                  <span className="bks-author-name-col">{row.author}</span>
                  <div className="bks-author-track">
                    <span className="bks-author-rail" aria-hidden="true" />
                    {rightPct > leftPct + 0.3 && (
                      <span
                        className="bks-author-span"
                        style={{ left: `${leftPct}%`, width: `${rightPct - leftPct}%` }}
                        aria-hidden="true"
                      />
                    )}
                    {row.items.map(({ book, rx }) => {
                      const pct = ((rx - authorTimelines.minYr) / spanRange) * 100;
                      const isFive = (book.rating ?? 0) >= 5 || book.favorite;
                      return (
                        <button
                          key={book.id}
                          type="button"
                          className={`bks-author-dot${isFive ? ' bks-author-dot--accent' : ''}`}
                          style={{ left: `${pct}%` }}
                          aria-label={`${book.title} (${book.date_finished || 'Read'})`}
                          onMouseEnter={(e) => showTip(book, e)}
                          onMouseMove={(e) => moveTip(book, e)}
                          onMouseLeave={hideTip}
                          onClick={() => onSelect(book)}
                        />
                      );
                    })}
                  </div>
                  <span className="bks-author-count-col">{row.count}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Length vs. Rating ("Your Page-Count Sweet Spot") */}
      {lengthByRating.buckets.length > 0 && (
        <section className="bks-stat-card" aria-label="Book Length vs. Rating">
          <div className="bks-stat-header">
            <div>
              <span className="bks-stat-overline">03 · PAGE-COUNT SWEET SPOT</span>
              <h2 className="bks-stat-title">Book Length vs. Rating</h2>
              <p className="bks-stat-sub">
                Distribution of page counts by rating, with the median length marked per tier.
              </p>
            </div>
          </div>

          <div className="bks-length-chart">
            {lengthByRating.buckets.map((bucket) => {
              const medPct = bucket.med
                ? Math.min(100, (bucket.med / lengthByRating.axisMax) * 100)
                : null;
              return (
                <div key={bucket.key} className="bks-length-row">
                  <div className="bks-length-label-col">
                    <span className="bks-length-rating">{bucket.label}</span>
                    {bucket.med && (
                      <span className="bks-length-med">MED {bucket.med}P</span>
                    )}
                  </div>

                  <div className="bks-length-track">
                    <span className="bks-length-midline" aria-hidden="true" />
                    {medPct !== null && (
                      <span
                        className="bks-length-median-tick"
                        style={{ left: `${medPct}%` }}
                        title={`Median: ${bucket.med} pages`}
                        aria-hidden="true"
                      />
                    )}
                    {bucket.items.map((book) => {
                      const pct = Math.min(
                        99,
                        ((book.page_count || 0) / lengthByRating.axisMax) * 100
                      );
                      const jitterY = hashOffset(book.id) * 26; // -13px .. +13px beeswarm spread
                      const isFive = bucket.key === '5';
                      return (
                        <button
                          key={book.id}
                          type="button"
                          className={`bks-length-dot${isFive ? ' bks-length-dot--accent' : ''}`}
                          style={{
                            left: `${pct}%`,
                            top: `calc(50% + ${jitterY.toFixed(1)}px)`,
                          }}
                          aria-label={`${book.title} (${book.page_count} pages)`}
                          onMouseEnter={(e) => showTip(book, e)}
                          onMouseMove={(e) => moveTip(book, e)}
                          onMouseLeave={hideTip}
                          onClick={() => onSelect(book)}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="bks-length-axis-row">
              <span className="bks-length-label-col" />
              <div className="bks-length-axis">
                {lenTicks.map((p) => (
                  <span
                    key={p}
                    className="bks-length-axis-tick"
                    style={{ left: `${(p / lengthByRating.axisMax) * 100}%` }}
                  >
                    {p}p
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4. Seasonal Reading Cadence */}
      {seasonalCadence.years.length > 0 && (
        <section className="bks-stat-card" aria-label="Seasonal Reading Cadence">
          <div className="bks-stat-header">
            <div>
              <span className="bks-stat-overline">04 · SEASONAL RHYTHM</span>
              <h2 className="bks-stat-title">Reading Cadence by Month</h2>
              <p className="bks-stat-sub">
                Years with exact finish dates — each dot is a finished book.
              </p>
            </div>
            <div className="bks-stat-toggles">
              <button
                type="button"
                className={`bks-pill${cadenceMetric === 'books' ? ' bks-pill--active' : ''}`}
                onClick={() => setCadenceMetric('books')}
              >
                Books
              </button>
              <button
                type="button"
                className={`bks-pill${cadenceMetric === 'pages' ? ' bks-pill--active' : ''}`}
                onClick={() => setCadenceMetric('pages')}
              >
                Pages
              </button>
            </div>
          </div>

          <div className="bks-cadence-grid">
            <div className="bks-cadence-head">
              <span className="bks-cadence-yr-col" />
              {MONTHS.map((m) => (
                <span key={m} className="bks-cadence-month-label">
                  {m}
                </span>
              ))}
              <span className="bks-cadence-total-col">TOTAL</span>
            </div>

            {seasonalCadence.years.map((row) => (
              <div key={row.year} className="bks-cadence-row">
                <span className="bks-cadence-yr-col">{row.year}</span>
                {row.months.map((monthBooks, mIdx) => {
                  const monthPages = monthBooks.reduce((s, b) => s + (b.page_count || 0), 0);
                  const intensity =
                    cadenceMetric === 'books'
                      ? monthBooks.length / seasonalCadence.maxMonthBooks
                      : monthPages / seasonalCadence.maxMonthPages;

                  return (
                    <div
                      key={mIdx}
                      className={`bks-cadence-cell${monthBooks.length === 0 ? ' bks-cadence-cell--empty' : ''}`}
                      style={
                        monthBooks.length > 0
                          ? ({
                              '--cell-alpha': (0.04 + intensity * 0.14).toFixed(3),
                            } as React.CSSProperties)
                          : undefined
                      }
                    >
                      {monthBooks.length > 0 ? (
                        cadenceMetric === 'books' ? (
                          <div className="bks-cadence-dots">
                            {monthBooks.map((book) => {
                              const isFive = (book.rating ?? 0) >= 5 || book.favorite;
                              return (
                                <button
                                  key={book.id}
                                  type="button"
                                  className={`bks-cadence-dot${isFive ? ' bks-cadence-dot--accent' : ''}`}
                                  aria-label={`${book.title} (${MONTHS[mIdx]} ${row.year})`}
                                  onMouseEnter={(e) => showTip(book, e)}
                                  onMouseMove={(e) => moveTip(book, e)}
                                  onMouseLeave={hideTip}
                                  onClick={() => onSelect(book)}
                                />
                              );
                            })}
                          </div>
                        ) : (
                          <span className="bks-cadence-pages-val">
                            {monthPages >= 1000
                              ? `${(monthPages / 1000).toFixed(1)}k`
                              : monthPages}
                          </span>
                        )
                      ) : (
                        <span className="bks-cadence-dash" aria-hidden="true">
                          ·
                        </span>
                      )}
                    </div>
                  );
                })}
                <span className="bks-cadence-total-col">
                  {cadenceMetric === 'books'
                    ? row.totalBooks
                    : `${(row.totalPages / 1000).toFixed(1)}k`}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Floating Editorial Cover Tooltip */}
      {tooltip && (
        <div
          className="bks-stat-tooltip"
          style={{
            left: `${Math.min(window.innerWidth - 260, Math.max(16, tooltip.x + 16))}px`,
            top: `${Math.max(16, tooltip.y - 24)}px`,
          }}
          role="tooltip"
        >
          <div className="bks-stat-tooltip-cover">
            <BookCover
              title={tooltip.book.title}
              author={tooltip.book.author}
              coverUrl={tooltip.book.cover_url}
            />
          </div>
          <div className="bks-stat-tooltip-body">
            <div className="bks-stat-tooltip-title">{tooltip.book.title}</div>
            <div className="bks-stat-tooltip-author">{tooltip.book.author}</div>
            <div className="bks-stat-tooltip-meta">
              {tooltip.book.publish_year ? <span>Pub. {tooltip.book.publish_year}</span> : null}
              {tooltip.book.page_count ? <span>{tooltip.book.page_count}p</span> : null}
              {tooltip.book.rating ? <span>★ {tooltip.book.rating}</span> : null}
            </div>
            {tooltip.book.date_finished ? (
              <div className="bks-stat-tooltip-date">
                Read {tooltip.book.date_finished.slice(0, 7)}
              </div>
            ) : tooltip.book.status === 'want' ? (
              <div className="bks-stat-tooltip-date bks-stat-tooltip-date--accent">
                Want to Read
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
