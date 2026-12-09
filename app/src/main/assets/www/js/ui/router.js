// Tiny hash router: #/plan?w=2026-12-07, #/recipe/a246172?w=..&k=.., #/groceries, ...
export function parseHash() {
  const h = (typeof location !== 'undefined' ? location.hash : '').replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const p = path || 'plan';
  return { path: p, parts: p.split('/'), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
export function navigate(path, query) {
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
  const next = `#/${path}${qs ? `?${qs}` : ''}`;
  if (location.hash !== next) location.hash = next;
}
export function replace(path, query) {
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
  history.replaceState(null, '', `#/${path}${qs ? `?${qs}` : ''}`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
const TOP = new Set(['plan', 'groceries', 'recipes', 'favorites', 'settings', 'setup']);
/** Android back button: close a sheet, else go back, else let the app close. */
export function installBackHandler() {
  window.__onBack = () => {
    if (typeof window.__sheetClose === 'function') { window.__sheetClose(); return true; }
    const { parts } = parseHash();
    if (!TOP.has(parts[0]) || parts.length > 1) { history.back(); return true; }
    if (parts[0] !== 'plan') { navigate('plan'); return true; }
    return false;
  };
}
