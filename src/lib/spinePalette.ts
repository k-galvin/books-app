import type { BookEntry, BookSpineStyle } from '../types/book';

const FALLBACK_PALETTES: BookSpineStyle[] = [
  { bg: '#f4f0e6', text: '#1a1a1a', accent: '#c4492d', font: 'serif', band: 'minimal' },
  { bg: '#1e3547', text: '#f4f1ea', accent: '#c9a25e', font: 'serif', band: 'minimal' },
  { bg: '#dfe3e2', text: '#1a1a1a', accent: '#2e5a44', font: 'sans', band: 'penguin-modern' },
  { bg: '#181818', text: '#f4f1ea', accent: '#c9a25e', font: 'serif', band: 'penguin-black' },
  { bg: '#214738', text: '#f4f0e4', accent: '#d6b662', font: 'serif', band: 'vintage' },
  { bg: '#5a443d', text: '#f5ece6', accent: '#d99b84', font: 'italic', band: 'minimal' },
];

const extractedCache = new Map<string, BookSpineStyle>();

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getFallbackSpineStyle(book: BookEntry): BookSpineStyle {
  if (book.spine_style) return book.spine_style;
  if (book.cover_url && extractedCache.has(book.cover_url)) {
    return extractedCache.get(book.cover_url)!;
  }
  const idx = hashString(`${book.id}:${book.title}`) % FALLBACK_PALETTES.length;
  return FALLBACK_PALETTES[idx];
}

/**
 * Best-effort extraction of the edition cover's left-edge / dominant spine color
 * for newly added books that do not yet have a saved `spine_style`.
 */
export async function extractSpineStyleFromCover(
  coverUrl: string
): Promise<BookSpineStyle | null> {
  if (!coverUrl) return null;
  if (extractedCache.has(coverUrl)) return extractedCache.get(coverUrl)!;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = 24;
        const h = 36;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;

        // Sample the left 25% strip (closest to the real physical spine)
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;
        let accentR = 0;
        let accentG = 0;
        let accentB = 0;
        let bestSat = -1;

        for (let y = 2; y < h - 2; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const i = (y * w + x) * 4;
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            if (x < 6) {
              rSum += r;
              gSum += g;
              bSum += b;
              count += 1;
            }
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            if (sat > bestSat && max > 45 && min < 220) {
              bestSat = sat;
              accentR = r;
              accentG = g;
              accentB = b;
            }
          }
        }

        if (count === 0) {
          resolve(null);
          return;
        }

        const r = rSum / count;
        const g = gSum / count;
        const b = bSum / count;
        const lum = relativeLuminance(r, g, b);
        const style: BookSpineStyle = {
          bg: rgbToHex(r, g, b),
          text: lum > 0.38 ? '#181818' : '#f7f5f0',
          accent: bestSat > 0.2 ? rgbToHex(accentR, accentG, accentB) : undefined,
          font: 'serif',
          band: 'minimal',
        };
        extractedCache.set(coverUrl, style);
        resolve(style);
      } catch {
        // Cross-origin image without CORS headers — fall back quietly
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = coverUrl;
  });
}

export type SpineLayoutMode =
  | 'stacked'       // Two-line: small author above, full-width title below (thick novels / long titles)
  | 'centered-dot'  // Faber / literary: centered Title · Author
  | 'title-first'   // Title left/center, Author subtle on right
  | 'classic-rules' // Penguin Classics / Vintage: centered with subtle rules
  | 'inline';       // Classic Author  Title

export interface SpineGeometry {
  heightPx: number;
  widthPx: number;
  offsetPx: number;
  isSlim: boolean;
  isThick: boolean;
  isHardcover: boolean;
  layout: SpineLayoutMode;
  titleScale: number; // 0.78 .. 1.0 to prevent ellipsis truncation on long titles
}

/**
 * Physical proportions and authentic publisher layout for each horizontal book spine:
 * - thickness (heightPx) scales proportionally with page_count (25px novellas -> 80px novels)
 * - widthPx reflects real trim sizes (compact B-format ~344px vs. US hardcover ~420px)
 * - layout mode breaks the uniform single-row template across publishers
 * - titleScale adapts to title length so no spine ever truncates with "..."
 */
export function getSpineGeometry(book: BookEntry): SpineGeometry {
  const pages = book.page_count && book.page_count > 0 ? book.page_count : 220;
  const clampedPages = Math.max(60, Math.min(620, pages));
  const heightPx = Math.round(25 + ((clampedPages - 60) / 560) * 55); // 25px .. 80px

  const h = hashString(book.id);
  const band = book.spine_style?.band;

  let baseWidth = 520;
  let isHardcover = false;
  if (band === 'fitzcarraldo' || band === 'penguin-modern' || band === 'new-directions') {
    baseWidth = 472;
  } else if (band === 'penguin-black' || band === 'nyrb') {
    baseWidth = 496;
  } else if (band === 'faber' || band === 'vintage' || band === 'penguin-classic') {
    baseWidth = 516;
  } else if (pages >= 330) {
    baseWidth = 578;
    isHardcover = true;
  }

  const widthPx = baseWidth + ((h % 37) - 16);
  const offsetPx = ((h >> 5) % 33) - 16;
  const isSlim = heightPx <= 32;
  const isThick = heightPx >= 50;

  // Choose publisher-authentic spine layout
  let layout: SpineLayoutMode = 'inline';
  const titleLen = book.title.length;
  if (band === 'penguin-black' || band === 'vintage') {
    layout = 'classic-rules';
  } else if (band === 'faber') {
    layout = isThick && titleLen > 24 ? 'stacked' : 'centered-dot';
  } else if (band === 'fitzcarraldo') {
    layout = 'centered-dot';
  } else if (isThick || (heightPx >= 42 && titleLen >= 24)) {
    layout = 'stacked';
  } else if (h % 3 === 0) {
    layout = 'title-first';
  }

  // Scale down font slightly for extra-long titles so zero titles ever clip with "..."
  const availableFactor = layout === 'stacked' ? 1.32 : 1.0;
  const effectiveLen = titleLen / availableFactor;
  let titleScale = 1;
  if (effectiveLen > 34) titleScale = 0.76;
  else if (effectiveLen > 26) titleScale = 0.84;
  else if (effectiveLen > 20) titleScale = 0.91;

  return {
    heightPx,
    widthPx,
    offsetPx,
    isSlim,
    isThick,
    isHardcover,
    layout,
    titleScale,
  };
}
