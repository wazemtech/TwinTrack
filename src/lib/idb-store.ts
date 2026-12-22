import type { RecoverySessionInfo, Role, TaskCode } from "./types";

const DB_NAME = "twintrack-recorder-idb-v1";
const DB_VERSION = 1;
const STORE_META = "sessions";
const STORE_CHUNKS = "chunks";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "sessionKey" });
      }
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        const chunkStore = db.createObjectStore(STORE_CHUNKS, {
          keyPath: ["sessionKey", "index"],
        });
        chunkStore.createIndex("by_session", "sessionKey", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function initSessionRecord(info: {
  sessionKey: string;
  taskCode: TaskCode;
  sessionId: string;
  role: Role;
  sampleRate: number;
}): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, "readwrite");
      const record: RecoverySessionInfo = {
        sessionKey: info.sessionKey,
        taskCode: info.taskCode,
        sessionId: info.sessionId,
        role: info.role,
        sampleRate: info.sampleRate,
        chunkCount: 0,
        totalSamples: 0,
        durationSec: 0,
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_META).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully degrade if IndexedDB is blocked in private mode
  }
}

export async function savePcmChunk(
  sessionKey: string,
  index: number,
  samples: Int16Array,
  totalSamples: number,
  sampleRate: number
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CHUNKS, STORE_META], "readwrite");
      // Clone buffer so transferred/reused views cannot corrupt stored data
      const copy = new Uint8Array(samples.byteLength);
      copy.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength));
      tx.objectStore(STORE_CHUNKS).put({
        sessionKey,
        index,
        data: copy.buffer,
      });

      const metaStore = tx.objectStore(STORE_META);
      const getReq = metaStore.get(sessionKey);
      getReq.onsuccess = () => {
        const meta = getReq.result as RecoverySessionInfo | undefined;
        if (meta) {
          meta.chunkCount = index + 1;
          meta.totalSamples = totalSamples;
          meta.durationSec = sampleRate > 0 ? totalSamples / sampleRate : 0;
          meta.updatedAt = Date.now();
          metaStore.put(meta);
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal; in-memory array still holds session audio
  }
}

export async function listRecoverySessions(): Promise<RecoverySessionInfo[]> {
  try {
    const db = await openDb();
    const list = await new Promise<RecoverySessionInfo[]>((resolve, reject) => {
      const tx = db.transaction(STORE_META, "readonly");
      const req = tx.objectStore(STORE_META).getAll();
      req.onsuccess = () => resolve((req.result as RecoverySessionInfo[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list
      .filter((s) => s.totalSamples > 0)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function loadSessionChunks(sessionKey: string): Promise<Int16Array[]> {
  const db = await openDb();
  const rows = await new Promise<{ index: number; data: ArrayBuffer }[]>(
    (resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, "readonly");
      const index = tx.objectStore(STORE_CHUNKS).index("by_session");
      const req = index.getAll(IDBKeyRange.only(sessionKey));
      req.onsuccess = () =>
        resolve((req.result as { index: number; data: ArrayBuffer }[]) || []);
      req.onerror = () => reject(req.error);
    }
  );
  db.close();

  rows.sort((a, b) => a.index - b.index);
  return rows.map((row) => new Int16Array(row.data));
}

export async function deleteRecoverySession(sessionKey: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_CHUNKS], "readwrite");
      tx.objectStore(STORE_META).delete(sessionKey);
      const chunkStore = tx.objectStore(STORE_CHUNKS);
      const idx = chunkStore.index("by_session");
      const cursorReq = idx.openKeyCursor(IDBKeyRange.only(sessionKey));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          chunkStore.delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
