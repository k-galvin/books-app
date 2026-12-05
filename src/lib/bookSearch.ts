import type { BookSearchResult } from '../types/book';
import { supabase } from './supabase';

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  number_of_pages_median?: number;
  cover_i?: number;
  isbn?: string[];
}

interface GoogleBooksVolume {
  id?: string;
  volumeInfo?: {
    title?: string;
    authors?: string[];
    publishedDate?: string;
    pageCount?: number;
    imageLinks?: {
      thumbnail?: string;
      smallThumbnail?: string;
    };
  };
}

function normalizeGoogleCover(raw?: string): string | null {
  if (!raw) return null;
  let url = raw.trim().replace(/^http:\/\//i, 'https://');
  url = url.replace(/&edge=curl/gi, '');
  if (/zoom=\d+/i.test(url)) {
    url = url.replace(/zoom=\d+/i, 'zoom=1');
  } else {
    url += (url.includes('?') ? '&' : '?') + 'zoom=1';
  }
  return url;
}

function parseYear(raw?: string | number | null): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const match = raw.match(/\b(\d{4})\b/);
    if (match) return Number(match[1]);
  }
  return null;
}

async function searchOpenLibrary(query: string, signal?: AbortSignal): Promise<BookSearchResult[]> {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(
    query
  )}&limit=8&fields=key,title,author_name,first_publish_year,number_of_pages_median,cover_i,isbn`;

  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { docs?: OpenLibraryDoc[] };
  if (!Array.isArray(data.docs)) return [];

  return data.docs
    .filter((doc) => !!doc.title)
    .map((doc) => {
      let coverUrl: string | null = null;
      if (doc.cover_i) {
        coverUrl = `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`;
      } else if (doc.isbn && doc.isbn.length > 0) {
        coverUrl = `https://covers.openlibrary.org/b/isbn/${doc.isbn[0]}-L.jpg`;
      }

      return {
        external_id: doc.key ? `ol:${doc.key}` : `ol:${doc.title}`,
        title: String(doc.title),
        author: Array.isArray(doc.author_name) ? doc.author_name.slice(0, 2).join(', ') : '',
        publish_year: parseYear(doc.first_publish_year),
        page_count:
          typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
            ? doc.number_of_pages_median
            : null,
        cover_url: coverUrl,
        source: 'openlibrary' as const,
      };
    });
}

async function searchGoogleBooksEdge(query: string): Promise<BookSearchResult[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.functions.invoke('books-search', {
      body: { query },
    });
    if (error || !data || !Array.isArray(data.items)) return [];

    return (data.items as GoogleBooksVolume[])
      .filter((item) => !!item.volumeInfo?.title)
      .map((item) => {
        const info = item.volumeInfo!;
        const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail;
        return {
          external_id: item.id ? `gb:${item.id}` : `gb:${info.title}`,
          title: String(info.title),
          author: Array.isArray(info.authors) ? info.authors.slice(0, 2).join(', ') : '',
          publish_year: parseYear(info.publishedDate),
          page_count:
            typeof info.pageCount === 'number' && info.pageCount > 0 ? info.pageCount : null,
          cover_url: normalizeGoogleCover(rawThumb),
          source: 'google' as const,
        };
      });
  } catch {
    return [];
  }
}

function dedupeKey(item: BookSearchResult): string {
  const normTitle = item.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const normAuthor = item.author
    .toLowerCase()
    .split(',')[0]
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return `${normTitle}::${normAuthor}`;
}

export async function searchBooks(
  rawQuery: string,
  signal?: AbortSignal
): Promise<BookSearchResult[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const [olSettled, gbSettled] = await Promise.allSettled([
    searchOpenLibrary(query, signal),
    searchGoogleBooksEdge(query),
  ]);

  const olResults = olSettled.status === 'fulfilled' ? olSettled.value : [];
  const gbResults = gbSettled.status === 'fulfilled' ? gbSettled.value : [];

  // Prefer Open Library entries (crisp high-res -L.jpg covers), then fill in from Google Books
  const merged = new Map<string, BookSearchResult>();

  for (const item of [...olResults, ...gbResults]) {
    const key = dedupeKey(item);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, item);
    } else {
      // Enrich missing fields (e.g. cover_url or page_count) from secondary source
      merged.set(key, {
        ...existing,
        cover_url: existing.cover_url || item.cover_url,
        page_count: existing.page_count ?? item.page_count,
        publish_year: existing.publish_year ?? item.publish_year,
        author: existing.author || item.author,
      });
    }
  }

  return Array.from(merged.values()).slice(0, 10);
}
