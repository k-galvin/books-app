import { openDB, type IDBPDatabase } from 'idb';
import type { BookEntry } from '../types/book';

const DB_NAME = 'archival-books-db';
const DB_VERSION = 1;
const STORE_NAME = 'books';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getCachedBooks(): Promise<BookEntry[]> {
  try {
    const db = await getDb();
    const all = (await db.getAll(STORE_NAME)) as BookEntry[];
    return all.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  } catch (err) {
    console.warn('IndexedDB read failed:', err);
    return [];
  }
}

export async function saveCachedBooks(books: BookEntry[]): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await tx.store.clear();
    for (const book of books) {
      await tx.store.put(book);
    }
    await tx.done;
  } catch (err) {
    console.warn('IndexedDB save failed:', err);
  }
}

export async function upsertCachedBook(book: BookEntry): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_NAME, book);
  } catch (err) {
    console.warn('IndexedDB upsert failed:', err);
  }
}

export async function deleteCachedBook(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE_NAME, id);
  } catch (err) {
    console.warn('IndexedDB delete failed:', err);
  }
}
