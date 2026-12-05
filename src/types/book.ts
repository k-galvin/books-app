export type BookFormat = 'print' | 'ebook' | 'audio';
export type BookStatus = 'want' | 'reading' | 'read';

export interface BookEntry {
  id: string;
  user_id: string;
  external_id: string | null;
  title: string;
  author: string;
  publish_year: number | null;
  page_count: number | null;
  cover_url: string | null;
  format: BookFormat;
  status: BookStatus;
  rating: number | null; // 0.5 to 5.0 in 0.5 increments
  date_started: string | null; // YYYY-MM-DD
  date_finished: string | null; // YYYY-MM-DD
  favorite: boolean;
  notes: string;
  quotes: string;
  created_at: string;
  updated_at: string;
}

export interface BookSearchResult {
  external_id: string;
  title: string;
  author: string;
  publish_year: number | null;
  page_count: number | null;
  cover_url: string | null;
  source: 'openlibrary' | 'google';
}

export const FORMAT_LABELS: Record<BookFormat, string> = {
  print: 'Print',
  ebook: 'Kindle',
  audio: 'Audio',
};

export const STATUS_LABELS: Record<BookStatus, string> = {
  reading: 'Reading',
  want: 'Want to Read',
  read: 'Read',
};
