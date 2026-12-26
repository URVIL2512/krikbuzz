import type { BallEvent, MatchSnapshot } from '../../../shared/types';

export interface SavedMatch {
  match: MatchSnapshot;
  balls: BallEvent[];
  savedAt: number;
}

const DATABASE = 'krikbuzz';
const STORE = 'matches';
const KEY = 'demo';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = action(database.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

export async function saveMatch(saved: SavedMatch): Promise<void> {
  await run('readwrite', (store) => store.put(saved, KEY));
}

export async function loadSavedMatch(): Promise<SavedMatch | undefined> {
  return run<SavedMatch | undefined>('readonly', (store) => store.get(KEY));
}
