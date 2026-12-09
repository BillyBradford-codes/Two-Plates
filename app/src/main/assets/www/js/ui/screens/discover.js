import { html, useState, useEffect, useMemo } from '../../vendor/htm-preact.js';
import { app, toggleLike, fetchForImport, saveImported } from '../appstate.js';
import { Icon, Thumb, MacroMix, Sheet, toast, fmtInt, fmtMin, NumberField } from '../components.js';
import { makeFilter } from '../../core/planner.js';
import { navigate } from '../router.js';
import * as bridge from '../bridge.js';

const MEALS = [['', 'Any meal'], ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']];

export function RecipeRow({ r, onClick }) {
  const fbk = app.state.feedback[r.id] || {};
  return html`<div class="item" role="link" tabindex="0" onClick=${onClick || (() => navigate(`recipe/${r.id}`))} onKeyDown=${(e) => e.key === 'Enter' && (onClick ? onClick() : navigate(`recipe/${r.id}`))}>
    <${Thumb} recipe=${r} />
    <span class="item__body">
      <span class="item__title" style="display:block">${r.title}</span>
      <span class="item__sub" style="display:block">${r.cuisine}${r.totalTime ? `, ${fmtMin(r.totalTime)}` : ''}, ${fmtInt(r.kcal)} kcal, ${fmtInt(r.p)} g protein${r.nutritionEstimated ? ' (est.)' : ''}</span>
      <${MacroMix} r=${r} />
    </span>
    <button class=${`iconbtn iconbtn--heart ${fbk.liked ? 'iconbtn--on' : ''}`} aria-pressed=${fbk.liked ? 'true' : 'false'} aria-label=${fbk.liked ? 'Liked' : 'Like'} onClick=${(e) => { e.stopPropagation(); const on = toggleLike(r.id); toast(on ? 'Saved to favorites' : 'Removed from favorites'); }}><${Icon} name="heart" /></button>
  </div>`;
}

export function DiscoverScreen({ query }) {
  const [q, setQ] = useState(query.q || '');
  const [dq, setDq] = useState(q);
  const [meal, setMeal] = useState(query.meal || '');
  const [hp, setHp] = useState(false);
  const [quick, setQuick] = useState(false);
  const [pub, setPub] = useState(false);
  const [fits, setFits] = useState(true);
  const [cuisine, setCuisine] = useState('');
  const [importing, setImporting] = useState(!!query.import);
  useEffect(() => { if (query.import) setImporting(true); }, [query.import, query.t]);
  useEffect(() => { const t = setTimeout(() => setDq(q), 220); return () => clearTimeout(t); }, [q]);
  const household = useMemo(() => makeFilter(app.state.settings, app.state.feedback), [app.state.settings, app.state.feedback]);
  const results = useMemo(() => app.db.search(dq, { meal: meal || null, cuisine: cuisine || null, maxTime: quick ? 30 : null, minProteinShare: hp ? 0.3 : null, publisherOnly: pub, exclude: fits ? (r) => !household(r) : null }, 80), [dq, meal, hp, quick, pub, fits, cuisine, household]);
  const cuisines = useMemo(() => [...new Set(app.db.list.map((r) => r.cuisine))].sort(), []);

  return html`<div>
    <header class="topbar"><h1 class="topbar__title">Recipes</h1>
      <button class="btn btn--s" onClick=${() => setImporting(true)}><${Icon} name="link" size="s" />Add from a link</button>
    </header>
    <div class="screen">
      <div class="searchbox"><${Icon} name="search" /><input type="search" aria-label="Search recipes" placeholder=${`Search ${app.db.list.length.toLocaleString()} recipes`} value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
      <div class="chips" style="margin-top:10px">
        ${MEALS.map(([v, t]) => html`<button class="chip" aria-pressed=${meal === v ? 'true' : 'false'} onClick=${() => setMeal(v)}>${t}</button>`)}
      </div>
      <div class="chips">
        <button class="chip" aria-pressed=${hp ? 'true' : 'false'} onClick=${() => setHp(!hp)}>High protein</button>
        <button class="chip" aria-pressed=${quick ? 'true' : 'false'} onClick=${() => setQuick(!quick)}>30 min or less</button>
        <button class="chip" aria-pressed=${pub ? 'true' : 'false'} onClick=${() => setPub(!pub)}>Publisher nutrition</button>
        <button class="chip" aria-pressed=${fits ? 'true' : 'false'} onClick=${() => setFits(!fits)}>Fits our food rules</button>
        <select class="chip" value=${cuisine} onChange=${(e) => setCuisine(e.target.value)} aria-label="Cuisine"><option value="">Any cuisine</option>${cuisines.map((c) => html`<option value=${c}>${c}</option>`)}</select>
      </div>
      <p class="small muted">${results.length >= 80 ? 'Showing the top 80 matches' : `${results.length} match${results.length === 1 ? '' : 'es'}`}</p>
      ${results.length ? html`<div class="list">${results.map((r) => html`<${RecipeRow} key=${r.id} r=${r} />`)}</div>`
        : html`<div class="empty"><p style="margin:0">Nothing matches. Try fewer words, or turn off a filter.</p></div>`}
    </div>
    <${ImportSheet} open=${importing} initialUrl=${query.import || ''} onClose=${() => setImporting(false)} />
  </div>`;
}

function ImportSheet({ open, onClose, initialUrl = '' }) {
  const [url, setUrl] = useState(initialUrl);
  useEffect(() => { if (open && initialUrl) setUrl(initialUrl); }, [open, initialUrl]);
  const [state, setState] = useState({ step: 'url' });
  const [meals, setMeals] = useState(['dinner', 'lunch']);
  const [macros, setMacros] = useState({ kcal: 500, p: 30, c: 45, f: 20 });
  useEffect(() => { if (!open) { setState({ step: 'url' }); setUrl(''); } }, [open]);
  useEffect(() => { if (open && initialUrl && bridge.hasNative()) load(initialUrl); }, [open, initialUrl]);
  const load = async (u) => {
    setState({ step: 'loading' });
    const res = await fetchForImport((typeof u === 'string' ? u : url).trim());
    if (res.error) setState({ step: 'url', error: res.error });
    else { setState({ step: 'review', ...res }); if (res.recipe.nutrition) setMacros(res.recipe.nutrition); }
  };
  const toggleMeal = (m) => setMeals(meals.includes(m) ? meals.filter((x) => x !== m) : [...meals, m]);
  let body;
  if (state.step !== 'review') {
    body = html`<div class="stack">
      <h2 class="h2">Add a recipe from a link</h2>
      <p class="muted small">Paste a recipe page from any site that publishes structured recipe data (HelloFresh, Allrecipes, BBC Good Food and most food blogs do). The app reads the page and keeps a link to it. Tip: in Chrome, tap Share on a recipe and pick Two Plates.</p>
      ${!bridge.hasNative() && html`<p class="callout callout--warn">This works inside the Android app, which loads the page over your phone's connection.</p>`}
      <input class="input" type="url" inputmode="url" placeholder="https://" value=${url} onInput=${(e) => setUrl(e.target.value)} />
      ${state.error && html`<p class="callout callout--warn">${state.error}</p>`}
      <button class="btn btn--primary btn--block" disabled=${!url || state.step === 'loading'} onClick=${load}>${state.step === 'loading' ? 'Reading the page…' : 'Read recipe'}</button>
    </div>`;
  } else {
    const r = state.recipe;
    body = html`<div class="stack">
      <h2 class="h2">${r.name}</h2>
      <p class="small muted">${r.ingredients.length} ingredients, ${r.instructions.length} steps${r.yield ? `, serves ${r.yield}` : ''}.</p>
      ${r.nutrition ? html`<p class="small">Nutrition from the page, per serving: ${fmtInt(r.nutrition.kcal)} kcal, ${fmtInt(r.nutrition.p)} g protein, ${fmtInt(r.nutrition.c)} g carbs, ${fmtInt(r.nutrition.f)} g fat.</p>`
        : html`<div class="stack-s"><p class="callout callout--warn">The page doesn't list nutrition. Enter it per serving so the planner can size portions (a nutrition label or tracking app can give you these).</p>
          <div class="grid4">${[['kcal', 'kcal'], ['p', 'Protein g'], ['c', 'Carbs g'], ['f', 'Fat g']].map(([k, l]) => html`<${NumberField} label=${l} value=${macros[k]} onChange=${(v) => setMacros({ ...macros, [k]: v })} />`)}</div></div>`}
      <div><div class="field__label">Plan it for</div><div class="chips">${['breakfast', 'lunch', 'dinner', 'snack'].map((m) => html`<button class="chip" aria-pressed=${meals.includes(m) ? 'true' : 'false'} onClick=${() => toggleMeal(m)}>${m[0].toUpperCase() + m.slice(1)}</button>`)}</div></div>
      <button class="btn btn--primary btn--block" disabled=${!meals.length} onClick=${() => { const rec = saveImported(r, state.url, { meals, macros: r.nutrition ? null : macros }); onClose(); toast('Recipe added to favorites'); navigate(`recipe/${rec.id}`); }}>Save recipe</button>
    </div>`;
  }
  return html`<${Sheet} open=${open} onClose=${onClose} label="Add a recipe from a link">${body}<//>`;
}
