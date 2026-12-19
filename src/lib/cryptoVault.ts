import type { StorageStats } from '../types/vespera';

const DB_NAME = 'vespera_device_vault_v1';
const DB_VERSION = 1;
const STORE_BANNERS = 'video_banners';
const STORE_CACHE = 'encrypted_cache';

// In-memory AES-256-GCM key derived from user's password via PBKDF2.
// Never serialized to localStorage or sessionStorage.
let sessionAesKey: CryptoKey | null = null;

function openVaultDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BANNERS)) {
        db.createObjectStore(STORE_BANNERS);
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function deriveSessionKey(password: string, handle: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const salt = enc.encode(`vespera-vault:${handle.toLowerCase()}`);
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 250_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  sessionAesKey = key;
  return key;
}

export function clearSessionKey() {
  sessionAesKey = null;
}

export function hasActiveVaultKey(): boolean {
  return sessionAesKey !== null;
}

export async function encryptForVault(plaintext: string): Promise<string> {
  if (!sessionAesKey) return plaintext;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sessionAesKey, encoded);
  const combined = new Uint8Array(iv.length + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipher), iv.length);
  let bin = '';
  for (let i = 0; i < combined.length; i++) {
    bin += String.fromCharCode(combined[i]);
  }
  return btoa(bin);
}

export async function decryptFromVault(payload: string): Promise<string | null> {
  if (!sessionAesKey) return null;
  try {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const iv = bytes.slice(0, 12);
    const cipher = bytes.slice(12);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, sessionAesKey, cipher);
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

export async function saveVideoBannerBlob(uid: string, file: Blob): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BANNERS, 'readwrite');
    tx.objectStore(STORE_BANNERS).put(file, uid);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadVideoBannerBlob(uid: string): Promise<Blob | null> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BANNERS, 'readonly');
    const req = tx.objectStore(STORE_BANNERS).get(uid);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteVideoBannerBlob(uid: string): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BANNERS, 'readwrite');
    tx.objectStore(STORE_BANNERS).delete(uid);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveEncryptedDeviceCache(key: string, data: unknown): Promise<void> {
  if (!sessionAesKey) return;
  const serialized = JSON.stringify(data);
  const encrypted = await encryptForVault(serialized);
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CACHE, 'readwrite');
    tx.objectStore(STORE_CACHE).put(encrypted, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadEncryptedDeviceCache<T>(key: string): Promise<T | null> {
  if (!sessionAesKey) return null;
  const db = await openVaultDB();
  const encrypted = await new Promise<string | null>((resolve, reject) => {
    const tx = db.transaction(STORE_CACHE, 'readonly');
    const req = tx.objectStore(STORE_CACHE).get(key);
    req.onsuccess = () => resolve((req.result as string | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  if (!encrypted) return null;
  const plain = await decryptFromVault(encrypted);
  if (!plain) return null;
  try {
    return JSON.parse(plain) as T;
  } catch {
    return null;
  }
}

export async function clearAllDeviceCache(): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_BANNERS, STORE_CACHE], 'readwrite');
    tx.objectStore(STORE_BANNERS).clear();
    tx.objectStore(STORE_CACHE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getDeviceStorageStats(uid?: string): Promise<StorageStats> {
  const db = await openVaultDB();
  let videoBytes = 0;
  let cacheBytes = 0;

  await new Promise<void>((resolve) => {
    const tx = db.transaction([STORE_BANNERS, STORE_CACHE], 'readonly');
    const bReq = uid ? tx.objectStore(STORE_BANNERS).get(uid) : tx.objectStore(STORE_BANNERS).getAll();
    bReq.onsuccess = () => {
      if (uid && bReq.result instanceof Blob) {
        videoBytes = bReq.result.size;
      } else if (Array.isArray(bReq.result)) {
        for (const item of bReq.result) {
          if (item instanceof Blob) videoBytes += item.size;
        }
      }
    };
    const cReq = tx.objectStore(STORE_CACHE).getAll();
    cReq.onsuccess = () => {
      if (Array.isArray(cReq.result)) {
        for (const item of cReq.result) {
          if (typeof item === 'string') cacheBytes += item.length;
        }
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });

  return {
    videoBytes,
    cacheBytes,
    totalBytes: videoBytes + cacheBytes,
  };
}
