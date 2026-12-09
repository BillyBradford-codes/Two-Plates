// Persistence: IndexedDB key-value store (falls back to localStorage, then memory), plus an
// automatic copy of the core state to the Android app's private files via the native bridge.

const DB_NAME = 'macrochef';
const STORE = 'kv';
let dbp = null;
const mem = new Map();

function openIDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

function lsGet(k) { try { const v = localStorage.getItem(`mc:${k}`); return v == null ? undefined : JSON.parse(v); } catch { return mem.get(k); } }
function lsSet(k, v) { try { localStorage.setItem(`mc:${k}`, JSON.stringify(v)); } catch { mem.set(k, v); } }
function lsDel(k) { try { localStorage.removeItem(`mc:${k}`); } catch { mem.delete(k); } }

export async function kvGet(key) {
  const db = await openIDB();
  if (!db) return lsGet(key);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const r = tx.objectStore(STORE).get(key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(lsGet(key));
    } catch { resolve(lsGet(key)); }
  });
}
export async function kvSet(key, value) {
  const db = await openIDB();
  if (!db) return lsSet(key, value);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => { lsSet(key, value); resolve(false); };
    } catch { lsSet(key, value); resolve(false); }
  });
}
export async function kvDel(key) {
  const db = await openIDB();
  if (!db) return lsDel(key);
  return new Promise((resolve) => {
    try { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(key); tx.oncomplete = () => resolve(true); tx.onerror = () => resolve(false); } catch { resolve(false); }
  });
}
export async function kvKeys(prefix = '') {
  const db = await openIDB();
  if (!db) {
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(`mc:${prefix}`)) out.push(k.slice(3)); } } catch { for (const k of mem.keys()) if (k.startsWith(prefix)) out.push(k); }
    return out;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const r = tx.objectStore(STORE).getAllKeys();
      r.onsuccess = () => resolve(r.result.filter((k) => String(k).startsWith(prefix)));
      r.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}

// ---- native auto-backup --------------------------------------------------------------
let backupTimer = null;
export function scheduleNativeBackup(getSnapshot) {
  const b = typeof window !== 'undefined' ? window.AndroidBridge : null;
  if (!b || !b.saveBackup) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => { try { b.saveBackup(JSON.stringify(getSnapshot())); } catch { /* ignore */ } }, 1500);
}
export function readNativeBackup() {
  const b = typeof window !== 'undefined' ? window.AndroidBridge : null;
  if (!b || !b.readBackup) return null;
  try { const s = b.readBackup(); return s ? JSON.parse(s) : null; } catch { return null; }
}
