import { html, useEffect, useState, useRef } from '../vendor/htm-preact.js';
import { ICONS } from './icons.js';
import { PROTEIN_EMOJI } from '../core/db.js';
import { formatQty } from '../core/ingredients.js';

export const PERSON_COLORS = ['var(--p1)', 'var(--p2)', 'var(--p3)', 'var(--p4)'];
export const personColor = (settings, pid) => PERSON_COLORS[Math.max(0, settings.people.findIndex((p) => p.id === pid)) % 4];

export function Icon({ name, size, label, cls = '' }) {
  return html`<svg class=${`icon ${size ? `icon--${size}` : ''} ${cls}`} viewBox="0 0 24 24" aria-hidden=${label ? undefined : 'true'} role=${label ? 'img' : undefined} aria-label=${label} dangerouslySetInnerHTML=${{ __html: ICONS[name] || '' }}></svg>`;
}

export const fmtInt = (n) => Math.round(n || 0).toLocaleString('en-US');
export const fmtServ = (x) => (x == null ? '' : (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, ''));
export const fmtMin = (m) => (!m ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export const fmtQty = formatQty;

const CUISINE_HUE = { Italian: '#c0392b', Mexican: '#d35400', 'Caribbean & Latin': '#e67e22', Thai: '#16a085', Vietnamese: '#27ae60', Japanese: '#c0392b', Korean: '#8e44ad', Chinese: '#d4ac0d', Indian: '#e67e22', 'Middle Eastern': '#b9770e', Greek: '#2e86c1', French: '#5b2c6f', Spanish: '#cb4335', 'Cajun & Southern': '#a04000', American: '#2874a6', European: '#566573', Filipino: '#b03a2e', 'Southeast Asian': '#148f77', African: '#9a7d0a', Other: '#7f8c8d' };

export function Thumb({ recipe, large = false }) {
  const [broken, setBroken] = useState(false);
  if (!recipe) return html`<div class=${`thumb ${large ? 'thumb--l' : ''}`}></div>`;
  const emoji = PROTEIN_EMOJI[recipe.proteins?.[0]] || (recipe.meals & 1 ? '🍳' : '🥗');
  const style = `--th:${CUISINE_HUE[recipe.cuisine] || '#7f8c8d'}`;
  if (recipe.image && !broken) {
    return html`<div class=${`thumb ${large ? 'thumb--l' : ''}`} style=${style}><img src=${recipe.image} alt="" loading="lazy" referrerpolicy="no-referrer" onError=${() => setBroken(true)} /></div>`;
  }
  return html`<div class=${`thumb ${large ? 'thumb--l' : ''}`} style=${style} aria-hidden="true">${emoji}</div>`;
}

/** Bars for one person's day: calories on top, then protein / carbs / fat. */
export function PersonMacros({ person, totals, target, color, tolerance = 0.05 }) {
  if (!totals) return null;
  const row = (key, label, unit) => {
    const v = totals[key] || 0, t = target[key] || 1;
    const ratio = v / t;
    const off = Math.abs(ratio - 1) > (key === 'kcal' || key === 'p' ? tolerance : tolerance * 2);
    const width = Math.min(ratio, 1.2) / 1.2 * 100;
    return html`<div class=${key === 'kcal' ? 'kcalbar' : ''}>
      <div class=${key === 'kcal' ? 'macro__label' : 'macro__label macro__label--stack'}><span>${label}</span><span><span class="macro__val">${fmtInt(v)}</span> / ${fmtInt(t)}${unit}</span></div>
      <div class=${`bar ${off ? 'bar--off' : ''}`} style=${`--pc:${color}`} role="meter" aria-valuemin="0" aria-valuemax=${Math.round(t * 1.2)} aria-valuenow=${Math.round(v)} aria-label=${`${person.name} ${label}`}>
        <div class="bar__fill" style=${`width:${width}%`}></div><div class="bar__target"></div>
      </div>
    </div>`;
  };
  return html`<div class="person" style=${`--pc:${color}`}>
    <div class="person__head"><span class="person__name"><span class="swatch"></span>${person.name}</span></div>
    ${row('kcal', 'Calories', '')}
    <div class="macros">${row('p', 'Protein', ' g')}${row('c', 'Carbs', ' g')}${row('f', 'Fat', ' g')}</div>
  </div>`;
}

/** The pot split: how the cooked amount divides between people (and tomorrow's lunch). */
export function SplitBar({ settings, portions, leftover = 0, recipe, compact = false }) {
  const people = settings.people.filter((p) => portions[p.id] != null);
  const total = people.reduce((s, p) => s + portions[p.id], 0) + leftover;
  if (!total) return null;
  const pct = (x) => Math.round((x / total) * 100);
  return html`<div class="split">
    <div class="split__bar" aria-hidden="true">
      ${people.map((p) => html`<div class="split__seg" style=${`flex:${portions[p.id]};--pc:${personColor(settings, p.id)}`}></div>`)}
      ${leftover > 0 && html`<div class="split__seg split__seg--left" style=${`flex:${leftover}`}></div>`}
    </div>
    <div class="split__legend">
      ${people.map((p) => html`<span class="split__who" style=${`--pc:${personColor(settings, p.id)}`}><span class="swatch"></span>${p.name} <b>${fmtServ(portions[p.id])}</b>${compact ? '' : html` serving${portions[p.id] === 1 ? '' : 's'}`}${recipe?.kcal ? html`<span class="split__kcal">${fmtInt(portions[p.id] * recipe.kcal)} kcal</span>` : ''}${!compact && leftover > 0 ? html` (${pct(portions[p.id])}%)` : ''}</span>`)}
      ${leftover > 0 && html`<span class="split__who"><span class="swatch" style="background:var(--leftover)"></span>Tomorrow's lunch <b>${fmtServ(leftover)}</b>${compact ? '' : ` (${pct(leftover)}%)`}</span>`}
    </div>
  </div>`;
}

export function MacroMix({ r }) {
  const kc = Math.max(4 * r.p + 4 * r.c + 9 * r.f, 1);
  return html`<div class="mix" title="Protein / carbs / fat share of calories"><div class="mix__p" style=${`width:${(400 * r.p) / kc}%`}></div><div class="mix__c" style=${`width:${(400 * r.c) / kc}%`}></div><div class="mix__f" style=${`width:${(900 * r.f) / kc}%`}></div></div>`;
}

export function Sheet({ open, onClose, children, label }) {
  useEffect(() => {
    if (!open) return undefined;
    const prev = window.__sheetClose;
    window.__sheetClose = onClose;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { window.__sheetClose = prev; document.removeEventListener('keydown', onKey); };
  }, [open]);
  if (!open) return null;
  return html`<div class="scrim" onClick=${onClose}></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label=${label}>
      <div class="sheet__grip"></div>${children}
    </div>`;
}

let toastSetter = null;
export function toast(msg, action) { if (toastSetter) toastSetter({ msg, action, id: Date.now() }); }
export function ToastHost() {
  const [t, setT] = useState(null);
  toastSetter = setT;
  useEffect(() => {
    if (!t) return undefined;
    const h = setTimeout(() => setT(null), t.action ? 6000 : 2800);
    return () => clearTimeout(h);
  }, [t && t.id]);
  if (!t) return null;
  return html`<div class="toast" role="status">${t.msg}${t.action && html`<button onClick=${() => { t.action.fn(); setT(null); }}>${t.action.label}</button>`}</div>`;
}

export function Stars({ value = 0, onChange, label = 'Your rating' }) {
  return html`<span class="stars" role="group" aria-label=${label}>
    ${[1, 2, 3, 4, 5].map((n) => html`<button type="button" aria-pressed=${n <= value ? 'true' : 'false'} aria-label=${`${n} star${n > 1 ? 's' : ''}`} onClick=${() => onChange(n === value ? 0 : n)}><${Icon} name="star" /></button>`)}
  </span>`;
}

export function Switch({ checked, onChange, children, hint }) {
  return html`<label class="switch"><span class="switch__text">${children}${hint && html`<span class="field__hint">${hint}</span>`}</span><input type="checkbox" role="switch" checked=${checked} onChange=${(e) => onChange(e.target.checked)} /></label>`;
}

export function Seg({ value, options, onChange, label }) {
  return html`<div class="seg" role="group" aria-label=${label}>${options.map(([v, t]) => html`<button type="button" aria-pressed=${v === value ? 'true' : 'false'} onClick=${() => onChange(v)}>${t}</button>`)}</div>`;
}

/**
 * Number input you can clear and retype freely: the value is checked against min/max only when you
 * leave the field (or press Enter), so typing "1500" no longer snaps to the minimum on the "1".
 */
export function NumberField({ label, value, onChange, suffix, min = 0, max = 9999, step = 1, hint }) {
  const show = (v) => (v == null || Number.isNaN(v) ? '' : String(v));
  const [txt, setTxt] = useState(show(value));
  const [note, setNote] = useState('');
  const typed = useRef(false); // true once you type in the field; until then outside changes show up in it
  useEffect(() => { if (!typed.current) setTxt(show(value)); }, [value]);
  const commit = (raw) => {
    if (!typed.current) { setTxt(show(value)); return; }
    typed.current = false;
    const v = parseFloat(String(raw).replace(',', '.'));
    if (Number.isNaN(v)) { setTxt(show(value)); setNote(''); return; }
    const rounded = step >= 1 ? Math.round(v) : v;
    const c = Math.min(max, Math.max(min, rounded));
    setNote(c !== rounded ? `Changed to ${c}. This can go from ${min} to ${max}.` : '');
    setTxt(show(c));
    if (c !== value) onChange(c);
  };
  return html`<label class="field"><span class="field__label">${label}</span>
    <div class="row"><input class="input input--num" type="text" inputmode="decimal" autocomplete="off" value=${txt}
      onInput=${(e) => { typed.current = true; setTxt(e.target.value); setNote(''); }}
      onBlur=${(e) => commit(e.target.value)}
      onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); }} />${suffix && html`<span class="muted small">${suffix}</span>`}</div>
    ${note ? html`<span class="field__hint tag--warn">${note}</span>` : hint && html`<span class="field__hint">${hint}</span>`}</label>`;
}

export function SourceBadge({ recipe, v }) {
  if (recipe.source === 2) return html`<span class="tag"><${Icon} name="link" size="s" />${recipe.sourceName}</span>`;
  if (v?.status === 'verified') return html`<span class="tag tag--ok"><${Icon} name="verified" size="s" />${recipe.sourceName}, checked</span>`;
  if (v?.status === 'gone' || v?.status === 'mismatch') return html`<span class="tag tag--warn"><${Icon} name="alert" size="s" />${recipe.sourceName}, changed</span>`;
  return html`<span class="tag">${recipe.sourceName}</span>`;
}
