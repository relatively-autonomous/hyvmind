import type { SourceGraph } from "../types/sourceGraph";

// ---------------------------------------------------------------------------
// Minimal IndexedDB wrapper for large browser-side data (graphs, editor
// session). localStorage's ~5 MB quota is too small for big graphs.
// ---------------------------------------------------------------------------

const DB_NAME = "hyvmind-db";
const DB_VERSION = 1;

const SOURCE_GRAPHS_STORE = "source_graphs";
const META_STORE = "meta";
const EDITOR_STORE = "editor";

const ACTIVE_GRAPH_KEY = "active_source_graph_id";
const EDITOR_SESSION_KEY = "editor_session";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SOURCE_GRAPHS_STORE)) {
        db.createObjectStore(SOURCE_GRAPHS_STORE);
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
      if (!db.objectStoreNames.contains(EDITOR_STORE)) {
        db.createObjectStore(EDITOR_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to open IndexedDB"));
    req.onblocked = () =>
      reject(new Error("IndexedDB open was blocked by another tab"));
  });
  return dbPromise;
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
  });
}

async function idbGet<T>(
  storeName: string,
  key: string,
): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
  });
}

async function idbPut(
  storeName: string,
  key: string,
  value: unknown,
): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"));
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
    tx.onabort = () =>
      reject(tx.error ?? new Error("IndexedDB delete aborted"));
  });
}

// ---------------------------------------------------------------------------
// Source graphs
// ---------------------------------------------------------------------------

export async function getAllSourceGraphs(): Promise<SourceGraph[]> {
  return idbGetAll<SourceGraph>(SOURCE_GRAPHS_STORE);
}

export async function putSourceGraph(graph: SourceGraph): Promise<void> {
  await idbPut(SOURCE_GRAPHS_STORE, graph.id, graph);
}

export async function removeSourceGraph(id: string): Promise<void> {
  await idbDelete(SOURCE_GRAPHS_STORE, id);
}

export async function getActiveSourceGraphId(): Promise<string | null> {
  const value = await idbGet<string>(META_STORE, ACTIVE_GRAPH_KEY);
  return value ?? null;
}

export async function setActiveSourceGraphId(id: string | null): Promise<void> {
  if (id === null) {
    await idbDelete(META_STORE, ACTIVE_GRAPH_KEY);
  } else {
    await idbPut(META_STORE, ACTIVE_GRAPH_KEY, id);
  }
}

// ---------------------------------------------------------------------------
// Editor session
// ---------------------------------------------------------------------------

export async function getEditorSessionSerialized(): Promise<string | null> {
  const value = await idbGet<string>(EDITOR_STORE, EDITOR_SESSION_KEY);
  return value ?? null;
}

export async function setEditorSessionSerialized(
  serialized: string,
): Promise<void> {
  await idbPut(EDITOR_STORE, EDITOR_SESSION_KEY, serialized);
}
