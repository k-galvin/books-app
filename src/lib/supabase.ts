import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { BookEntry, BookOwnership, BookSpineStyle, BookStatus } from '../types/book';

const DEFAULT_SUPABASE_URL = 'https://oaqzbymmhusbhvscfcrp.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Y8hY9if-e5PdwcmCKALzsQ_bzUpYVHp';

function getEnvValue(key: string): string | undefined {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return (import.meta.env as Record<string, string | undefined>)[key];
  }
  return undefined;
}

const supabaseUrl = getEnvValue('VITE_SUPABASE_URL') || DEFAULT_SUPABASE_URL;
const supabaseAnonKey = getEnvValue('VITE_SUPABASE_ANON_KEY') || DEFAULT_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

export function isCloudConfigured(): boolean {
  return !!supabase;
}

export async function getCloudSession(): Promise<Session | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      console.warn('Session check failed:', error.message);
      return null;
    }
    return data.session ?? null;
  } catch (err) {
    console.warn('Error checking session:', err);
    return null;
  }
}

export async function signInCloud(
  email: string,
  password: string
): Promise<{ session: Session | null; error: string | null }> {
  if (!supabase) {
    return { session: null, error: 'Cloud archive is not configured.' };
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    return { session: null, error: error.message };
  }
  return { session: data.session ?? null, error: null };
}

export async function signOutCloud(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export function onCloudAuthChange(
  callback: (session: Session | null) => void
): () => void {
  if (!supabase) return () => {};
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session ?? null);
  });
  return () => subscription.unsubscribe();
}

function normalizeStatus(val: unknown): BookStatus {
  if (val === 'want' || val === 'reading' || val === 'read') return val;
  return 'want';
}

function normalizeOwnership(val: unknown): BookOwnership | null {
  if (val === 'owned' || val === 'want_to_own') return val;
  return null;
}

const BOOK_PUB_RE = /^https:\/\/[^/]+\/storage\/v1\/object\/public\/(media-covers)\/([^?#]+)/i;
const BOOK_SIGN_RE = /^https:\/\/[^/]+\/storage\/v1\/object\/sign\/(media-covers)\/([^?#]+)/i;

function sanitizeCoverUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  const m = trimmed.match(BOOK_SIGN_RE);
  if (m) {
    const origin = new URL(trimmed).origin;
    return `${origin}/storage/v1/object/public/${m[1]}/${m[2]}`;
  }
  return trimmed;
}

function normalizeSpineStyle(val: unknown): BookSpineStyle | null {
  if (!val || typeof val !== 'object') return null;
  const obj = val as Record<string, unknown>;
  if (typeof obj.bg !== 'string' || typeof obj.text !== 'string') return null;
  return {
    bg: obj.bg,
    text: obj.text,
    accent: typeof obj.accent === 'string' ? obj.accent : undefined,
    font:
      obj.font === 'serif' || obj.font === 'sans' || obj.font === 'italic' || obj.font === 'mono'
        ? obj.font
        : 'serif',
    band: typeof obj.band === 'string' ? (obj.band as BookSpineStyle['band']) : 'minimal',
    imprint: typeof obj.imprint === 'string' ? obj.imprint : undefined,
    image_url: sanitizeCoverUrl(typeof obj.image_url === 'string' ? obj.image_url : null) ?? undefined,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRowToBook(row: Record<string, any>): BookEntry {
  return {
    id: String(row.id),
    user_id: String(row.user_id || ''),
    external_id: row.external_id ? String(row.external_id) : null,
    title: String(row.title || 'Untitled'),
    author: String(row.author || ''),
    publish_year: typeof row.publish_year === 'number' ? row.publish_year : row.publish_year ? Number(row.publish_year) : null,
    page_count: typeof row.page_count === 'number' ? row.page_count : row.page_count ? Number(row.page_count) : null,
    cover_url: sanitizeCoverUrl(row.cover_url),
    status: normalizeStatus(row.status),
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    date_started: row.date_started ? String(row.date_started) : null,
    date_finished: row.date_finished ? String(row.date_finished) : null,
    favorite: !!row.favorite,
    ownership: normalizeOwnership(row.ownership),
    notes: typeof row.notes === 'string' ? row.notes : '',
    quotes: typeof row.quotes === 'string' ? row.quotes : '',
    want_order:
      row.want_order !== null && row.want_order !== undefined ? Number(row.want_order) : null,
    spine_style: normalizeSpineStyle(row.spine_style),
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
  };
}

function mapBookToRow(book: BookEntry, userId: string): Record<string, unknown> {
  return {
    id: book.id,
    user_id: userId,
    external_id: book.external_id || null,
    title: book.title.trim(),
    author: book.author.trim(),
    publish_year: book.publish_year ?? null,
    page_count: book.page_count ?? null,
    cover_url: sanitizeCoverUrl(book.cover_url),
    status: book.status,
    rating: book.rating ?? null,
    date_started: book.date_started || null,
    date_finished: book.date_finished || null,
    favorite: !!book.favorite,
    ownership: book.ownership ?? null,
    notes: book.notes || '',
    quotes: book.quotes || '',
    want_order: book.want_order ?? null,
    spine_style: book.spine_style
      ? {
          ...book.spine_style,
          image_url: sanitizeCoverUrl(book.spine_style.image_url) ?? undefined,
        }
      : null,
    created_at: book.created_at || new Date().toISOString(),
    updated_at: book.updated_at || new Date().toISOString(),
  };
}

export async function fetchBookEntries(): Promise<BookEntry[] | null> {
  if (!supabase) return null;
  const session = await getCloudSession();
  if (!session?.user) return null;

  try {
    const { data, error } = await supabase
      .from('book_entries')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error) {
      console.warn('Failed to fetch book entries:', error.message);
      return null;
    }
    const books = (data || []).map(mapRowToBook);
    const paths = new Set<string>();
    for (const b of books) {
      const cm = b.cover_url?.match(BOOK_PUB_RE);
      if (cm) paths.add(decodeURIComponent(cm[2]));
      const sm = b.spine_style?.image_url?.match(BOOK_PUB_RE);
      if (sm) paths.add(decodeURIComponent(sm[2]));
    }
    if (paths.size > 0) {
      const signedByPath = new Map<string, string>();
      const allPaths = Array.from(paths);
      for (let i = 0; i < allPaths.length; i += 100) {
        const { data: signed } = await supabase.storage
          .from('media-covers')
          .createSignedUrls(allPaths.slice(i, i + 100), 3600);
        if (Array.isArray(signed)) {
          signed.forEach((s) => {
            if (s.path && s.signedUrl) signedByPath.set(s.path, s.signedUrl);
          });
        }
      }
      for (const b of books) {
        const cm = b.cover_url?.match(BOOK_PUB_RE);
        if (cm) {
          const s = signedByPath.get(decodeURIComponent(cm[2]));
          if (s) b.cover_url = s;
        }
        const sm = b.spine_style?.image_url?.match(BOOK_PUB_RE);
        if (sm && b.spine_style) {
          const s = signedByPath.get(decodeURIComponent(sm[2]));
          if (s) b.spine_style = { ...b.spine_style, image_url: s };
        }
      }
    }
    return books;
  } catch (err) {
    console.warn('Error fetching book entries:', err);
    return null;
  }
}

export async function upsertBookEntry(book: BookEntry): Promise<{ error: string | null }> {
  if (!supabase) return { error: null };
  const session = await getCloudSession();
  if (!session?.user) return { error: null };

  try {
    const row = mapBookToRow(book, session.user.id);
    const { error } = await supabase.from('book_entries').upsert(row, { onConflict: 'id' });
    if (error) {
      console.warn('Failed to save book entry:', error.message);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('Error saving book entry:', msg);
    return { error: msg };
  }
}

export async function upsertBookEntries(
  books: BookEntry[]
): Promise<{ error: string | null }> {
  if (!supabase || books.length === 0) return { error: null };
  const session = await getCloudSession();
  if (!session?.user) return { error: null };

  try {
    const rows = books.map((b) => mapBookToRow(b, session.user.id));
    const { error } = await supabase.from('book_entries').upsert(rows, { onConflict: 'id' });
    if (error) {
      console.warn('Failed to batch save book entries:', error.message);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('Error batch saving book entries:', msg);
    return { error: msg };
  }
}

export async function deleteBookEntry(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: null };
  const session = await getCloudSession();
  if (!session?.user) return { error: null };

  try {
    const { error } = await supabase.from('book_entries').delete().eq('id', id);
    if (error) {
      console.warn('Failed to delete book entry:', error.message);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('Error deleting book entry:', msg);
    return { error: msg };
  }
}

export async function uploadBookCover(
  bookId: string,
  jpegBlob: Blob
): Promise<{ url: string | null; error: string | null }> {
  if (!supabase) {
    return { url: null, error: 'Cloud archive is not configured.' };
  }
  const session = await getCloudSession();
  if (!session?.user) {
    return { url: null, error: 'Sign in to upload custom cover images.' };
  }

  const path = `books/${bookId}.jpg`;
  try {
    const { error: uploadError } = await supabase.storage
      .from('media-covers')
      .upload(path, jpegBlob, {
        contentType: 'image/jpeg',
        upsert: true,
        cacheControl: '3600',
      });

    if (uploadError) {
      return { url: null, error: uploadError.message };
    }

    const { data: signedData } = await supabase.storage
      .from('media-covers')
      .createSignedUrl(path, 3600);
    if (signedData?.signedUrl) {
      return { url: signedData.signedUrl, error: null };
    }
    const { data } = supabase.storage.from('media-covers').getPublicUrl(path);
    if (!data?.publicUrl) {
      return { url: null, error: 'Could not resolve uploaded cover URL.' };
    }

    // Cache-busting timestamp ensures newly uploaded covers refresh immediately
    return { url: `${data.publicUrl}?t=${Date.now()}`, error: null };
  } catch (err) {
    return { url: null, error: err instanceof Error ? err.message : 'Upload failed.' };
  }
}
