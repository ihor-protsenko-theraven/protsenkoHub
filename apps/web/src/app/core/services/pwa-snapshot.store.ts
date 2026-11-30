import { PWA_STARTUP } from '../configs/pwa-startup.config';
import type { AuthUser } from '../models/auth.model';
import type { PwaSnapshot } from '../models/pwa-snapshot.model';

const PROFILE_KEY = 'profile';

function ownerKey(user: AuthUser): string {
  return JSON.stringify([user.userId, user.householdId]);
}

export function samePwaOwner(a: AuthUser | null, b: AuthUser): boolean {
  return !!a && a.userId === b.userId && a.householdId === b.householdId;
}

export function storedPwaOwner(): string | null {
  try {
    return localStorage.getItem(PWA_STARTUP.ownerStorageKey);
  } catch {
    return null;
  }
}

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PWA_STARTUP.cacheDatabase, PWA_STARTUP.cacheVersion);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (db.objectStoreNames.contains('home')) db.deleteObjectStore('home');
      db.createObjectStore(PWA_STARTUP.cacheStore);
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('PWA cache upgrade is blocked'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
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

async function read<T>(key: string, url: string, owner: string | null): Promise<PwaSnapshot<T> | undefined> {
  if (!owner) return;
  const entry: PwaSnapshot<T> | undefined = await useCache('readonly', (store) => store.get(key));
  if (entry?.owner === owner && entry.url === url && storedPwaOwner() === owner &&
      Date.now() - entry.savedAt < PWA_STARTUP.cacheMaxAgeMs) return entry;
  return undefined;
}

export async function readPwaProfile(): Promise<AuthUser | null> {
  const profile = await read<AuthUser>(PROFILE_KEY, PROFILE_KEY, storedPwaOwner());
  return profile?.body ?? null;
}

export async function savePwaProfile(user: AuthUser | null): Promise<void> {
  const owner = user ? ownerKey(user) : null;
  const previous = storedPwaOwner();
  try {
    if (owner) localStorage.setItem(PWA_STARTUP.ownerStorageKey, owner);
    else localStorage.removeItem(PWA_STARTUP.ownerStorageKey);
  } catch {
    return;
  }
  await useCache('readwrite', (store) => {
    if (storedPwaOwner() !== owner) return store.get(PROFILE_KEY);
    if (!user) return store.clear();
    if (previous !== owner) store.clear();
    return store.put({ owner, url: PROFILE_KEY, savedAt: Date.now(), body: { ...user, email: '' } }, PROFILE_KEY);
  });
}

export function readPwaData(path: string, url: string, user: AuthUser): Promise<PwaSnapshot<unknown> | undefined> {
  return read(path, url, ownerKey(user));
}

export async function writePwaData(path: string, url: string, user: AuthUser, body: unknown): Promise<void> {
  const owner = ownerKey(user);
  if (storedPwaOwner() !== owner) return;
  await useCache('readwrite', (store) => storedPwaOwner() === owner
    ? store.put({ owner, url, savedAt: Date.now(), body }, path)
    : store.get(path));
}
