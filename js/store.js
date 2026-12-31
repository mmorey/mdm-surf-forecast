// Raise this when the shape of any stored data changes, so that a new version of the site does not read data from an old one.
const VERSION = 4;
const NAME = "oahu-swell", TABLE = "replies";
// A browser can leave a storage request without an answer. The page must not wait for it.
const PATIENCE_MS = 1000;

// Private browsing can block storage. The page then keeps its data until it closes.
const memory = new Map();
let opening = null;

const answerOf = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

function open() {
  return opening ??= (async () => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (db.objectStoreNames.contains(TABLE)) db.deleteObjectStore(TABLE);
      db.createObjectStore(TABLE);
    };
    const db = await answerOf(request);
    // Without this, an open tab would block a newer version of the site in another tab.
    db.onversionchange = () => db.close();
    return db;
  })();
}

async function read(key) {
  try {
    const answer = open().then(db => answerOf(db.transaction(TABLE).objectStore(TABLE).get(key)));
    return await Promise.race([answer, new Promise(resolve => setTimeout(resolve, PATIENCE_MS))]);
  } catch {}
}

async function write(key, entry) {
  try {
    const db = await open();
    await answerOf(db.transaction(TABLE, "readwrite").objectStore(TABLE).put(entry, key));
  } catch {}
}

/** The value kept under `key` and when it was kept, or null when there is none or it is `keepMs` old. */
export async function recallEntry(key, keepMs) {
  const entry = memory.get(key) ?? await read(key), age = Date.now() - entry?.at;
  if (!(age >= 0 && age < keepMs)) return null;
  // The same object every time lets a page see that nothing changed.
  if (!memory.has(key)) memory.set(key, entry);
  return memory.get(key);
}

export const recall = async (key, keepMs) => (await recallEntry(key, keepMs))?.value ?? null;

export function remember(key, value) {
  const entry = { at: Date.now(), value };
  memory.set(key, entry);
  return write(key, entry);
}

export async function cached(key, keepMs, load) {
  const kept = await recall(key, keepMs);
  if (kept) return kept;
  const value = await load();
  remember(key, value);
  return value;
}
