import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpToLine, GripVertical } from 'lucide-react';
import type { BookEntry, BookSpineStyle } from '../types/book';
import {
  extractSpineStyleFromCover,
  getFallbackSpineStyle,
  getSpineGeometry,
  type SpineGeometry,
} from '../lib/spinePalette';
import { BookCover } from './BookCover';

interface BookStackViewProps {
  readingBooks?: BookEntry[];
  books: BookEntry[];
  onReorder: (orderedIds: string[]) => void;
  onSelect: (book: BookEntry) => void;
}

interface PendingDrag {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  startScrollY: number;
  currentY: number;
  sourceIndex: number;
  targetIndex: number;
  activated: boolean; // becomes true immediately on handle drag, or after 5px move on spine drag
}

function renderPublisherMark(style: BookSpineStyle): React.ReactNode {
  const band = style.band || 'minimal';
  const imprint = style.imprint;

  if (band === 'nyrb') {
    return (
      <span className="bks-spine-mark bks-spine-mark--nyrb" aria-hidden="true">
        NYRB
      </span>
    );
  }
  if (band === 'faber') {
    return (
      <span className="bks-spine-mark bks-spine-mark--faber" aria-hidden="true">
        ff
      </span>
    );
  }
  if (band === 'fitzcarraldo') {
    return (
      <span className="bks-spine-mark bks-spine-mark--fitz" aria-hidden="true">
        FITZ
      </span>
    );
  }
  if (band === 'new-directions') {
    return (
      <span className="bks-spine-mark bks-spine-mark--nd" aria-hidden="true">
        ND
      </span>
    );
  }
  if (imprint) {
    return (
      <span className="bks-spine-imprint" aria-hidden="true">
        {imprint}
      </span>
    );
  }
  return null;
}

function getShortAuthor(author: string): string {
  const trimmed = author.trim();
  if (trimmed.length <= 22) return trimmed;
  const parts = trimmed.split(/\s+/);
  return parts[parts.length - 1];
}

function getFontClass(font?: BookSpineStyle['font']): string {
  switch (font) {
    case 'italic':
      return 'bks-spine-title--italic';
    case 'sans':
      return 'bks-spine-title--sans';
    case 'mono':
      return 'bks-spine-title--mono';
    default:
      return 'bks-spine-title--serif';
  }
}

function renderSpineContent(
  book: BookEntry,
  style: BookSpineStyle,
  geo: SpineGeometry
): React.ReactNode {
  const authorLabel = getShortAuthor(book.author);
  const titleCls = `bks-spine-title ${getFontClass(style.font)}`;

  if (geo.layout === 'stacked') {
    return (
      <div className="bks-spine-content bks-spine-content--stacked">
        <span className="bks-spine-author">{authorLabel}</span>
        <span className={titleCls}>{book.title}</span>
      </div>
    );
  }

  if (geo.layout === 'centered-dot') {
    return (
      <div className="bks-spine-content bks-spine-content--centered">
        <span className={titleCls}>{book.title}</span>
        <span className="bks-spine-dot" aria-hidden="true">
          ·
        </span>
        <span className="bks-spine-author">{authorLabel}</span>
      </div>
    );
  }

  if (geo.layout === 'classic-rules') {
    return (
      <div className="bks-spine-content bks-spine-content--classic">
        <span className="bks-spine-author">{authorLabel}</span>
        <span className="bks-spine-rule" aria-hidden="true" />
        <span className={titleCls}>{book.title}</span>
      </div>
    );
  }

  if (geo.layout === 'title-first') {
    return (
      <div className="bks-spine-content bks-spine-content--title-first">
        <span className={titleCls}>{book.title}</span>
        <span className="bks-spine-author">{authorLabel}</span>
      </div>
    );
  }

  return (
    <div className="bks-spine-content">
      <span className="bks-spine-author">{authorLabel}</span>
      <span className={titleCls}>{book.title}</span>
    </div>
  );
}

export const BookStackView: React.FC<BookStackViewProps> = ({
  readingBooks = [],
  books,
  onReorder,
  onSelect,
}) => {
  const listRef = useRef<HTMLOListElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const dragRef = useRef<PendingDrag | null>(null);
  const suppressClickIdRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const announceTimerRef = useRef<number | null>(null);

  const allStackBooks = useMemo(
    () => [...readingBooks, ...books],
    [readingBooks, books]
  );

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragTranslateY, setDragTranslateY] = useState<number>(0);
  const [activeId, setActiveId] = useState<string | null>(allStackBooks[0]?.id ?? null);
  const [liveMessage, setLiveMessage] = useState<string>('');
  const [extractedStyles, setExtractedStyles] = useState<Record<string, BookSpineStyle>>({});

  useEffect(() => {
    if (allStackBooks.length === 0) {
      setActiveId(null);
      return;
    }
    if (!activeId || !allStackBooks.some((b) => b.id === activeId)) {
      setActiveId(allStackBooks[0].id);
    }
  }, [allStackBooks, activeId]);

  useEffect(() => {
    let cancelled = false;
    const missing = allStackBooks.filter(
      (b) => !b.spine_style && b.cover_url && !extractedStyles[b.id]
    );
    if (missing.length === 0) return;

    void Promise.all(
      missing.map(async (b) => {
        const style = await extractSpineStyleFromCover(b.cover_url!);
        return style ? ([b.id, style] as const) : null;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, BookSpineStyle> = {};
      for (const pair of pairs) {
        if (pair) next[pair[0]] = pair[1];
      }
      if (Object.keys(next).length > 0) {
        setExtractedStyles((prev) => ({ ...prev, ...next }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [allStackBooks, extractedStyles]);

  const announce = useCallback((message: string) => {
    if (announceTimerRef.current !== null) {
      window.clearTimeout(announceTimerRef.current);
    }
    setLiveMessage('');
    announceTimerRef.current = window.setTimeout(() => {
      setLiveMessage(message);
    }, 80);
  }, []);

  const clearDropMarker = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    list.removeAttribute('data-drop');
    list.style.removeProperty('--drop-x');
    list.style.removeProperty('--drop-y');
    list.style.removeProperty('--drop-w');
  }, []);

  const updateDropMarker = useCallback(
    (sourceIndex: number, targetIndex: number) => {
      const list = listRef.current;
      if (!list) return;

      if (targetIndex === sourceIndex || targetIndex === sourceIndex + 1) {
        clearDropMarker();
        return;
      }

      const children = books
        .map((b) => itemRefs.current.get(b.id))
        .filter((el): el is HTMLLIElement => !!el);
      if (children.length === 0) {
        clearDropMarker();
        return;
      }

      const listRect = list.getBoundingClientRect();
      let y: number;
      if (targetIndex <= 0) {
        y = children[0].getBoundingClientRect().top - 2;
      } else if (targetIndex >= children.length) {
        y = children[children.length - 1].getBoundingClientRect().bottom + 2;
      } else {
        const prevRect = children[targetIndex - 1].getBoundingClientRect();
        const nextRect = children[targetIndex].getBoundingClientRect();
        y = (prevRect.bottom + nextRect.top) / 2;
      }

      list.setAttribute('data-drop', 'true');
      list.style.setProperty('--drop-x', `${Math.round(listRect.left + 44)}px`);
      list.style.setProperty('--drop-y', `${Math.round(y)}px`);
      list.style.setProperty('--drop-w', `${Math.round(listRect.width - 88)}px`);
    },
    [books, clearDropMarker]
  );

  const computeTargetIndex = useCallback(
    (clientY: number): number => {
      const list = listRef.current;
      if (!list) return 0;
      const listRect = list.getBoundingClientRect();
      const pointerInList = clientY - listRect.top;

      let target = books.length;
      for (let i = 0; i < books.length; i += 1) {
        const el = itemRefs.current.get(books[i].id);
        if (!el) continue;
        const midpoint = el.offsetTop + el.offsetHeight / 2;
        if (pointerInList < midpoint) {
          target = i;
          break;
        }
      }
      return target;
    },
    [books]
  );

  const captureRects = useCallback((): Map<string, DOMRect> => {
    const map = new Map<string, DOMRect>();
    for (const b of books) {
      const el = itemRefs.current.get(b.id);
      if (el) {
        el.getAnimations().forEach((a) => a.finish());
        map.set(b.id, el.getBoundingClientRect());
      }
    }
    return map;
  }, [books]);

  const animateFlip = useCallback((beforeRects: Map<string, DOMRect>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    requestAnimationFrame(() => {
      beforeRects.forEach((oldRect, id) => {
        const el = itemRefs.current.get(id);
        if (!el) return;
        const newRect = el.getBoundingClientRect();
        const dx = oldRect.left - newRect.left;
        const dy = oldRect.top - newRect.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        el.animate(
          [
            { translate: `${dx}px ${dy}px` },
            { translate: '0px 0px' },
          ],
          {
            duration: 240,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }
        );
      });
    });
  }, []);

  const commitMove = useCallback(
    (fromIndex: number, toInsertIndex: number) => {
      if (fromIndex < 0 || fromIndex >= books.length) return;
      const adjustedIndex = toInsertIndex > fromIndex ? toInsertIndex - 1 : toInsertIndex;
      if (adjustedIndex === fromIndex) return;

      const beforeRects = captureRects();
      const next = [...books];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(adjustedIndex, 0, moved);

      onReorder(next.map((b) => b.id));
      setActiveId(moved.id);
      animateFlip(beforeRects);
      announce(`Moved ${moved.title} to position ${adjustedIndex + 1} of ${books.length}.`);
    },
    [books, captureRects, onReorder, animateFlip, announce]
  );

  const stopAutoScroll = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const endDrag = useCallback(
    (commit: boolean) => {
      const state = dragRef.current;
      if (!state) return;

      stopAutoScroll();
      clearDropMarker();
      document.documentElement.classList.remove('bks-is-dragging');

      const { id, sourceIndex, targetIndex, activated } = state;
      dragRef.current = null;
      setDraggingId(null);
      setDragTranslateY(0);

      if (activated) {
        suppressClickIdRef.current = id;
        window.setTimeout(() => {
          if (suppressClickIdRef.current === id) {
            suppressClickIdRef.current = null;
          }
        }, 120);

        if (commit) {
          commitMove(sourceIndex, targetIndex);
        } else {
          const book = books[sourceIndex];
          if (book) announce(`Cancelled reordering ${book.title}.`);
          setActiveId(id);
        }
      }
    },
    [books, clearDropMarker, commitMove, stopAutoScroll, announce]
  );

  // Global document pointer listeners for both handle drags and direct-spine drags
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state || e.pointerId !== state.pointerId) return;

      if (!state.activated) {
        const dist = Math.hypot(e.clientX - state.startX, e.clientY - state.startY);
        if (dist < 6) return;
        state.activated = true;
        document.documentElement.classList.add('bks-is-dragging');
        setDraggingId(state.id);
        setActiveId(state.id);
      }

      state.currentY = e.clientY;
      const scrollDelta = window.scrollY - state.startScrollY;
      setDragTranslateY(e.clientY - state.startY + scrollDelta);

      const nextTarget = computeTargetIndex(e.clientY);
      state.targetIndex = nextTarget;
      updateDropMarker(state.sourceIndex, nextTarget);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state || e.pointerId !== state.pointerId) return;
      endDrag(true);
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state || e.pointerId !== state.pointerId) return;
      endDrag(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current?.activated) {
        e.preventDefault();
        endDrag(false);
      }
    };

    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointercancel', handlePointerCancel);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointercancel', handlePointerCancel);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [computeTargetIndex, updateDropMarker, endDrag]);

  // Edge auto-scroll loop active only while a drag is live
  useEffect(() => {
    if (!draggingId) return;

    let lastTime = performance.now();
    const tick = (now: number) => {
      const state = dragRef.current;
      if (!state || !state.activated) return;
      const dt = Math.min(48, now - lastTime) / 1000;
      lastTime = now;

      const edgeZone = Math.min(84, window.innerHeight * 0.16);
      let velocity = 0;
      if (state.currentY < edgeZone) {
        const ratio = Math.min(1.5, (edgeZone - state.currentY) / edgeZone);
        velocity = -420 * ratio;
      } else if (state.currentY > window.innerHeight - edgeZone) {
        const ratio = Math.min(1.5, (state.currentY - (window.innerHeight - edgeZone)) / edgeZone);
        velocity = 420 * ratio;
      }

      if (velocity !== 0) {
        const prevScroll = window.scrollY;
        window.scrollBy(0, velocity * dt);
        if (window.scrollY !== prevScroll) {
          const scrollDelta = window.scrollY - state.startScrollY;
          setDragTranslateY(state.currentY - state.startY + scrollDelta);
          const nextTarget = computeTargetIndex(state.currentY);
          state.targetIndex = nextTarget;
          updateDropMarker(state.sourceIndex, nextTarget);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return stopAutoScroll;
  }, [draggingId, computeTargetIndex, updateDropMarker, stopAutoScroll]);

  function startDrag(
    e: React.PointerEvent<HTMLElement>,
    book: BookEntry,
    index: number,
    immediate: boolean
  ) {
    if (e.button !== 0 || dragRef.current) return;
    if (immediate) {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
      document.documentElement.classList.add('bks-is-dragging');
      setDraggingId(book.id);
      setDragTranslateY(0);
      setActiveId(book.id);
    }

    dragRef.current = {
      id: book.id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScrollY: window.scrollY,
      currentY: e.clientY,
      sourceIndex: index,
      targetIndex: index,
      activated: immediate,
    };
  }

  function handleStepMove(index: number, delta: -1 | 1, e: React.MouseEvent) {
    e.stopPropagation();
    const target = index + delta;
    if (target < 0 || target >= books.length) return;
    const insertIndex = delta === 1 ? index + 2 : index - 1;
    commitMove(index, insertIndex);
  }

  function handleMoveToTop(index: number) {
    if (index <= 0) return;
    commitMove(index, 0);
  }

  function handleHandleKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      commitMove(index, index - 1);
    } else if (e.key === 'ArrowDown' && index < books.length - 1) {
      e.preventDefault();
      commitMove(index, index + 2);
    }
  }

  const activeBook = allStackBooks.find((b) => b.id === activeId) ?? allStackBooks[0] ?? null;
  const activeIsReading = activeBook?.status === 'reading';
  const activeWantIndex =
    activeBook && !activeIsReading ? books.findIndex((b) => b.id === activeBook.id) : -1;
  const totalCount = allStackBooks.length;

  const topFivePages = useMemo(() => {
    const slice = books.slice(0, 5);
    const total = slice.reduce((acc, b) => acc + (b.page_count || 0), 0);
    return { count: slice.length, pages: total };
  }, [books]);

  return (
    <section className="bks-stack-layout" aria-label="Reading stack">
      <p className="bks-visually-hidden" role="status" aria-live="polite">
        {liveMessage}
      </p>

      {/* Left: Physical Book Stack */}
      <div className="bks-stack-column">
        <div className="bks-stack-header">
          <div className="bks-stack-header-left">
            <span className="bks-stack-overline bks-stack-overline--accent">
              {readingBooks.length > 0
                ? 'CURRENTLY READING & UP NEXT · TOP OF STACK'
                : 'NEXT TO READ · TOP OF STACK'}
            </span>
            <span className="bks-stack-hint">
              Drag any spine to reorder · click to open details
            </span>
          </div>
          <div className="bks-stack-header-right">
            {topFivePages.pages > 0 && (
              <span className="bks-stack-count">
                NEXT {topFivePages.count} · {topFivePages.pages.toLocaleString()}P
              </span>
            )}
            <span className="bks-stack-count">
              {totalCount} {totalCount === 1 ? 'BOOK' : 'BOOKS'}
            </span>
          </div>
        </div>

        {/* Currently Reading pinned at the very top */}
        {readingBooks.length > 0 && (
          <ul className="bks-stack-reading-list" aria-label="Currently reading">
            {readingBooks.map((book) => {
              const style =
                book.spine_style ?? extractedStyles[book.id] ?? getFallbackSpineStyle(book);
              const geo = getSpineGeometry(book);
              const isActive = activeBook?.id === book.id;

              return (
                <li
                  key={book.id}
                  className={`bks-stack-row bks-stack-row--reading${
                    isActive ? ' bks-stack-row--active' : ''
                  }`}
                  onMouseEnter={() => {
                    if (!dragRef.current?.activated) setActiveId(book.id);
                  }}
                  onFocusCapture={() => {
                    if (!dragRef.current?.activated) setActiveId(book.id);
                  }}
                >
                  <div className="bks-stack-rail">
                    <span className="bks-stack-now-badge" title="Currently Reading">
                      NOW
                    </span>
                  </div>

                  <div
                    className="bks-spine-slot"
                    style={{ '--spine-offset': `${geo.offsetPx}px` } as React.CSSProperties}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      className={
                        style.image_url
                          ? 'bks-spine bks-spine--illustrated'
                          : `bks-spine bks-spine--${style.band || 'minimal'}${
                              geo.isSlim ? ' bks-spine--slim' : ''
                            }${geo.isThick ? ' bks-spine--thick' : ''}${
                              geo.isHardcover ? ' bks-spine--hardcover' : ''
                            }`
                      }
                      style={
                        style.image_url
                          ? ({ maxWidth: `${geo.widthPx}px` } as React.CSSProperties)
                          : ({
                              '--spine-bg': style.bg,
                              '--spine-text': style.text,
                              '--spine-accent': style.accent || style.text,
                              '--title-scale': geo.titleScale,
                              height: `${geo.heightPx}px`,
                              maxWidth: `${geo.widthPx}px`,
                            } as React.CSSProperties)
                      }
                      onClick={() => onSelect(book)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(book);
                        }
                      }}
                      aria-label={`Open currently reading: ${book.title} by ${book.author}`}
                    >
                      {style.image_url ? (
                        <img
                          src={style.image_url}
                          alt={`${book.title} by ${book.author}`}
                          className="bks-spine-img"
                          draggable={false}
                        />
                      ) : (
                        <>
                          {renderSpineContent(book, style, geo)}
                          <div className="bks-spine-tail">{renderPublisherMark(style)}</div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="bks-stack-reading-tag" aria-hidden="true">
                    <span className="bks-reading-dot" />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <ol ref={listRef} className="bks-stack-list">
          {books.map((book, index) => {
            const style =
              book.spine_style ?? extractedStyles[book.id] ?? getFallbackSpineStyle(book);
            const geo = getSpineGeometry(book);
            const isDragging = draggingId === book.id;
            const isActive = activeBook?.id === book.id;
            const rankLabel = String(index + 1).padStart(2, '0');

            return (
              <li
                key={book.id}
                ref={(el) => {
                  if (el) itemRefs.current.set(book.id, el);
                  else itemRefs.current.delete(book.id);
                }}
                className={`bks-stack-row${isDragging ? ' bks-stack-row--dragging' : ''}${
                  isActive ? ' bks-stack-row--active' : ''
                }`}
                style={
                  isDragging
                    ? { translate: `0px ${dragTranslateY}px` }
                    : undefined
                }
                onMouseEnter={() => {
                  if (!dragRef.current?.activated) setActiveId(book.id);
                }}
                onFocusCapture={() => {
                  if (!dragRef.current?.activated) setActiveId(book.id);
                }}
              >
                {/* Compact Rank & Keyboard Handle tucked close to stack */}
                <div className="bks-stack-rail">
                  <span
                    className={`bks-stack-rank${index === 0 ? ' bks-stack-rank--next' : ''}`}
                    aria-hidden="true"
                  >
                    {rankLabel}
                  </span>
                  <button
                    type="button"
                    className="bks-stack-handle"
                    aria-label={`Reorder ${book.title}, position ${index + 1} of ${books.length}. Press Up or Down arrow to move.`}
                    onPointerDown={(e) => startDrag(e, book, index, true)}
                    onKeyDown={(e) => handleHandleKeyDown(e, index)}
                  >
                    <GripVertical size={13} strokeWidth={1.75} />
                  </button>
                </div>

                {/* Edition-Matched Horizontal Book Spine (directly draggable!) */}
                <div
                  className="bks-spine-slot"
                  style={{ '--spine-offset': `${geo.offsetPx}px` } as React.CSSProperties}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    className={
                      style.image_url
                        ? 'bks-spine bks-spine--draggable bks-spine--illustrated'
                        : `bks-spine bks-spine--draggable bks-spine--${style.band || 'minimal'}${
                            geo.isSlim ? ' bks-spine--slim' : ''
                          }${geo.isThick ? ' bks-spine--thick' : ''}${
                            geo.isHardcover ? ' bks-spine--hardcover' : ''
                          }`
                    }
                    style={
                      style.image_url
                        ? ({ maxWidth: `${geo.widthPx}px` } as React.CSSProperties)
                        : ({
                            '--spine-bg': style.bg,
                            '--spine-text': style.text,
                            '--spine-accent': style.accent || style.text,
                            '--title-scale': geo.titleScale,
                            height: `${geo.heightPx}px`,
                            maxWidth: `${geo.widthPx}px`,
                          } as React.CSSProperties)
                    }
                    onPointerDown={(e) => startDrag(e, book, index, false)}
                    onClick={() => {
                      if (suppressClickIdRef.current === book.id) return;
                      onSelect(book);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect(book);
                      }
                    }}
                    aria-label={`Open ${book.title} by ${book.author}`}
                  >
                    {style.image_url ? (
                      <img
                        src={style.image_url}
                        alt={`${book.title} by ${book.author}`}
                        className="bks-spine-img"
                        draggable={false}
                      />
                    ) : (
                      <>
                        {renderSpineContent(book, style, geo)}
                        <div className="bks-spine-tail">{renderPublisherMark(style)}</div>
                      </>
                    )}
                  </div>
                </div>

                {/* Subtle Hover/Focus Steppers */}
                <div className="bks-stack-steppers" aria-label={`Move ${book.title}`}>
                  <button
                    type="button"
                    className="bks-step-btn"
                    disabled={index === 0}
                    onClick={(e) => handleStepMove(index, -1, e)}
                    aria-label={`Move ${book.title} up`}
                    title="Move up"
                  >
                    <ArrowUp size={13} strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    className="bks-step-btn"
                    disabled={index === books.length - 1}
                    onClick={(e) => handleStepMove(index, 1, e)}
                    aria-label={`Move ${book.title} down`}
                    title="Move down"
                  >
                    <ArrowDown size={13} strokeWidth={1.75} />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="bks-stack-plinth" aria-hidden="true">
          <span className="bks-stack-plinth-line" />
          <span className="bks-stack-plinth-label">BOTTOM OF STACK</span>
        </div>
      </div>

      {/* Right: Sticky Edition Cover Preview */}
      {activeBook && (
        <aside className="bks-stack-preview" aria-label="Selected edition preview">
          <div className="bks-stack-preview-card">
            <div className="bks-stack-preview-meta-top">
              <span className="bks-stack-overline bks-stack-overline--accent">
                {activeIsReading
                  ? 'CURRENTLY READING'
                  : activeWantIndex === 0
                    ? 'UP NEXT · #01'
                    : `IN QUEUE · #${String(activeWantIndex + 1).padStart(2, '0')}`}
              </span>
              {activeBook.page_count ? (
                <span className="bks-stack-overline">{activeBook.page_count} PAGES</span>
              ) : null}
            </div>

            <button
              type="button"
              className="bks-stack-preview-cover-btn"
              onClick={() => onSelect(activeBook)}
              title="Open book details"
            >
              <BookCover
                title={activeBook.title}
                author={activeBook.author}
                coverUrl={activeBook.cover_url}
              />
            </button>

            <div className="bks-stack-preview-info">
              <h3 className="bks-stack-preview-title">{activeBook.title}</h3>
              <p className="bks-stack-preview-author">{activeBook.author}</p>
              {activeBook.publish_year ? (
                <p className="bks-stack-preview-year">{activeBook.publish_year}</p>
              ) : null}
            </div>

            {!activeIsReading && activeWantIndex > 0 && (
              <button
                type="button"
                className="bks-stack-top-btn"
                onClick={() => handleMoveToTop(activeWantIndex)}
              >
                <ArrowUpToLine size={13} strokeWidth={1.75} />
                <span>Move to Top (#01)</span>
              </button>
            )}
          </div>
        </aside>
      )}
    </section>
  );
};
