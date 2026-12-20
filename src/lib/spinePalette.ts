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

export interface SpineGeometry {
  heightPx: number;
  widthPct: number;
  offsetPx: number;
}

/**
 * Physical proportions for each horizontal book spine in the stack:
 * - height scales with page_count (slim novella vs. thick novel)
 * - width and subtle horizontal offset give a natural bedside stack feel
 */
export function getSpineGeometry(book: BookEntry): SpineGeometry {
  const pages = book.page_count && book.page_count > 0 ? book.page_count : 220;
  // Clamp 60..520 pages into 38..66px spine thickness
  const normalized = Math.max(0, Math.min(1, (pages - 60) / 460));
  const heightPx = Math.round(38 + normalized * 28);

  const h = hashString(book.id);
  const widthPct = 90 + (h % 11); // 90% .. 100%
  const offsetPx = ((h >> 4) % 13) - 6; // -6px .. +6px

  return { heightPx, widthPct, offsetPx };
}
