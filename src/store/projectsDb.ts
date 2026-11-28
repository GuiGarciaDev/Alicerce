import type { Id, Plan } from "../core/types";

/**
 * Projects saved in this browser (IndexedDB). Each record holds the full plan plus a small
 * summary for the projects list, so the list doesn't need to recompute every plan.
 */
export interface ProjectSummary {
  rooms: number;
  floorArea: number;
  builtArea: number;
  total: number;
  levels: number;
  /** Currency of `total` (missing in projects saved before currencies could change). */
  currency?: string;
}

export interface ProjectRecord {
  id: Id;
  name: string;
  createdAt: number;
  updatedAt: number;
  plan: Plan;
  summary: ProjectSummary;
  /** Small SVG preview of the lowest floor. */
  thumbnail: string;
}

/** What the list shows (everything but the plan itself). */
export type ProjectMeta = Omit<ProjectRecord, "plan">;

const DB_NAME = "alicerce";
const DB_VERSION = 1;
const STORE = "projects";

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: "id" }).createIndex("updatedAt", "updatedAt");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const tx = d.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

export const getProject = (id: Id) => run<ProjectRecord | undefined>("readonly", (s) => s.get(id));
export const putProject = (rec: ProjectRecord) => run("readwrite", (s) => s.put(rec)).then(() => undefined);
export const deleteProject = (id: Id) => run("readwrite", (s) => s.delete(id)).then(() => undefined);

/** All projects, most recently edited first, without their plans. */
export async function listProjects(): Promise<ProjectMeta[]> {
  const all = await run<ProjectRecord[]>("readonly", (s) => s.getAll());
  return all
    .map(({ plan: _plan, ...meta }) => meta)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Ask the browser not to evict our data under storage pressure (best effort, may be ignored). */
export function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => undefined);
}
