/**
 * Storage abstraction.
 *
 * Persistence sits behind `StorageAdapter` so the application can move from
 * browser localStorage to a database-backed adapter later without changing
 * stores or UI code. All adapter methods are synchronous and never throw:
 * storage failures are reported by a `false` return value or `null`.
 */

export interface StorageAdapter {
  getItem(key: string): string | null;
  /** Returns true when the value was stored. */
  setItem(key: string, value: string): boolean;
  /** Returns true when the key was removed (or did not exist). */
  removeItem(key: string): boolean;
}

/** Non-persistent adapter used in tests and during server rendering. */
export class MemoryStorageAdapter implements StorageAdapter {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): boolean {
    this.values.set(key, value);
    return true;
  }

  removeItem(key: string): boolean {
    this.values.delete(key);
    return true;
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Adapter for the browser `localStorage` API. Never throws. */
export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly backend: StorageLike) {}

  getItem(key: string): string | null {
    try {
      return this.backend.getItem(key);
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): boolean {
    try {
      this.backend.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  removeItem(key: string): boolean {
    try {
      this.backend.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Create a localStorage adapter when a working browser storage exists.
 * Returns null on the server, in private-mode errors, or when storage is blocked.
 */
export function createBrowserLocalStorageAdapter(): LocalStorageAdapter | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const storage = window.localStorage;
    const probeKey = "__conflux_storage_probe__";
    storage.setItem(probeKey, "1");
    storage.removeItem(probeKey);
    return new LocalStorageAdapter(storage);
  } catch {
    return null;
  }
}

/** Browser localStorage when available, otherwise an in-memory fallback. */
export function createDefaultStorageAdapter(): StorageAdapter {
  return createBrowserLocalStorageAdapter() ?? new MemoryStorageAdapter();
}
