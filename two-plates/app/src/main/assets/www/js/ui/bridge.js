// Talks to the Android shell (MainActivity.java → AndroidBridge). In a desktop browser the
// same functions fall back to web equivalents so the app can be previewed and tested.

const native = () => (typeof window !== 'undefined' ? window.AndroidBridge : null);
const pending = new Map();
let seq = 0;

if (typeof window !== 'undefined') {
  window.__bridgeResolve = (id, json) => {
    const cb = pending.get(String(id));
    if (!cb) return;
    pending.delete(String(id));
    let data;
    try { data = typeof json === 'string' ? JSON.parse(json) : json; } catch { data = { error: 'bad response from app' }; }
    cb(data);
  };
}

export const hasNative = () => !!native();

/** Fetch a recipe page through the phone's own connection (no CORS limits in the native layer). */
export function fetchPage(url, timeoutMs = 30000) {
  const b = native();
  if (!b || !b.fetchPage) return Promise.resolve({ error: 'Source checks run inside the Android app.', unsupported: true });
  return new Promise((resolve) => {
    const id = `r${++seq}`;
    const timer = setTimeout(() => { pending.delete(id); resolve({ error: 'The page took too long to load.' }); }, timeoutMs);
    pending.set(id, (res) => { clearTimeout(timer); resolve(res); });
    try { b.fetchPage(id, url); } catch (e) { clearTimeout(timer); pending.delete(id); resolve({ error: String(e) }); }
  });
}

export function openUrl(url) {
  const b = native();
  if (b && b.openUrl) { b.openUrl(url); return; }
  window.open(url, '_blank', 'noopener');
}

export async function shareText(title, text) {
  const b = native();
  if (b && b.share) { b.share(title, text); return 'shared'; }
  if (navigator.share) { try { await navigator.share({ title, text }); return 'shared'; } catch { /* cancelled */ } }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}

export function saveTextFile(filename, text) {
  const b = native();
  if (b && b.saveFile) { try { return b.saveFile(filename, text); } catch { /* fall through */ } }
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  return 'downloaded';
}

export function appVersion() {
  const b = native();
  try { return b && b.appVersion ? b.appVersion() : 'browser preview'; } catch { return 'unknown'; }
}

export function toastNative(msg) { const b = native(); if (b && b.toast) try { b.toast(msg); } catch { /* ignore */ } }
