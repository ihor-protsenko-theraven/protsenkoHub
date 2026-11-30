import { PWA_STARTUP } from '../configs/pwa-startup.config';
import type { AuthUser } from '../models/auth.model';
import type { CachedHomePreview } from '../models/home-startup.model';

const HOME_KEY = 'latest';

function ownerOf(user: AuthUser): string {
  return JSON.stringify([user.userId, user.householdId]);
}

function storedOwner(): string | null {
  try {
    return localStorage.getItem(PWA_STARTUP.ownerStorageKey);
  } catch {
    return null;
  }
}

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PWA_STARTUP.cacheDatabase, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(PWA_STARTUP.cacheStore);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function useCache<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  try {
    const db = await openCache();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(PWA_STARTUP.cacheStore, mode);
        const request = operation(tx.objectStore(PWA_STARTUP.cacheStore));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return undefined;
  }
}

export function setHomeStartupOwner(user: AuthUser | null): void {
  const owner = user ? ownerOf(user) : null;
  if (owner && storedOwner() === owner) return;
  try {
    if (owner) localStorage.setItem(PWA_STARTUP.ownerStorageKey, owner);
    else localStorage.removeItem(PWA_STARTUP.ownerStorageKey);
  } catch {
    // Browsers can disable storage. The network-only startup still works.
  }
  void useCache('readwrite', (store) => store.delete(HOME_KEY));
}

export async function readHomeStartup(user?: AuthUser): Promise<CachedHomePreview | null> {
  const owner = user ? ownerOf(user) : storedOwner();
  if (!owner || storedOwner() !== owner) return null;
  const entry: { owner: string; preview: CachedHomePreview } | undefined =
    await useCache('readonly', (store) => store.get(HOME_KEY));
  if (storedOwner() !== owner || entry?.owner !== owner ||
      !(Date.now() - entry.preview.savedAt < PWA_STARTUP.cacheMaxAgeMs)) return null;
  return entry.preview;
}

export async function writeHomeStartup(user: AuthUser, preview: CachedHomePreview): Promise<void> {
  const owner = ownerOf(user);
  if (storedOwner() !== owner) return;
  await useCache('readwrite', (store) =>
    storedOwner() === owner ? store.put({ owner, preview }, HOME_KEY) : store.get(HOME_KEY),
  );
}
