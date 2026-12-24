/** Storage ports for the mock service, so tests can run without a browser. */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export interface FileStore {
  put(id: string, blob: Blob): Promise<void>;
  get(id: string): Promise<Blob | null>;
  remove(id: string): Promise<void>;
}

export function memoryKeyValueStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    get: (key) => map.get(key) ?? null,
    set: (key, value) => void map.set(key, value),
    remove: (key) => void map.delete(key),
  };
}

export function memoryFileStore(): FileStore {
  const map = new Map<string, Blob>();
  return {
    put: async (id, blob) => void map.set(id, blob),
    get: async (id) => map.get(id) ?? null,
    remove: async (id) => void map.delete(id),
  };
}

export function browserKeyValueStore(): KeyValueStore {
  return {
    get: (key) => window.localStorage.getItem(key),
    set: (key, value) => window.localStorage.setItem(key, value),
    remove: (key) => window.localStorage.removeItem(key),
  };
}

/** Keeps uploaded sample files in the browser's IndexedDB. Prototype only. */
export function browserFileStore(): FileStore {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open("awa-prototype-files", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("files");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB unavailable"));
    });
  const run = async <T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest<T>,
  ) => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction("files", mode);
      let settled = false;
      let requestSucceeded = false;
      let result: T;
      const rejectOnce = (error: unknown) => {
        if (settled) return;
        settled = true;
        db.close();
        reject(error);
      };
      transaction.oncomplete = () => {
        if (!requestSucceeded) {
          rejectOnce(new Error("IndexedDB transaction completed without a successful request"));
          return;
        }
        if (settled) return;
        settled = true;
        db.close();
        resolve(result);
      };
      transaction.onerror = () =>
        rejectOnce(transaction.error ?? new Error("IndexedDB transaction failed"));
      transaction.onabort = () =>
        rejectOnce(transaction.error ?? new Error("IndexedDB transaction aborted"));

      let request: IDBRequest<T>;
      try {
        request = work(transaction.objectStore("files"));
      } catch (error) {
        rejectOnce(error);
        return;
      }
      request.onsuccess = () => {
        result = request.result;
        requestSucceeded = true;
      };
      request.onerror = () => rejectOnce(request.error ?? new Error("IndexedDB request failed"));
    });
  };
  return {
    put: async (id, blob) => void (await run("readwrite", (s) => s.put(blob, id))),
    get: async (id) => (await run<Blob | undefined>("readonly", (s) => s.get(id))) ?? null,
    remove: async (id) => void (await run("readwrite", (s) => s.delete(id))),
  };
}
