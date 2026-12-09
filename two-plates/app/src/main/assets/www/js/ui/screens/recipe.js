import { html, useState, useEffect } from '../../vendor/htm-preact.js';
import { app, verification, verifyRecipe, ingredientLines, instructionLines, toggleLike, rate, setNever, planFor, deleteImported, groceriesFor } from '../appstate.js';
import { Icon, Thumb, SplitBar, Stars, toast, fmtInt, fmtMin, fmtServ, personColor } from '../components.js';
import { parseIngredient, scaledText } from '../../core/ingredients.js';
import { findItem, cookServings } from '../../core/planner.js';
import { ALLERGEN_LABELS, ALLERGEN_BITS, DIET_BITS } from '../../core/db.js';
import { freshNotes } from '../../core/perishables.js';
import * as bridge from '../bridge.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const when = (ts) => { const d = new Date(ts); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };

export function RecipeScreen({ id, query }) {
  const r = app.db.get(id);
  const [lines, setLines] = useState(null);
  const [steps, setSteps] = useState(null);
  const [scaled, setScaled] = useState(true);
  const v = verification(id);
  const checking = app.verifying.has(id);
  useEffect(() => {
    let live = true;
    (async () => {
      const l = await ingredientLines(id);
      const st = await instructionLines(id);
      if (live) { setLines(l); setSteps(st); }
    })();
    return () => { live = false; };
  }, [id, v && v.checkedAt]);
  useEffect(() => { if (r && r.source !== 2 && bridge.hasNative() && !v) verifyRecipe(id); }, [id]);
  if (!r) return html`<div class="screen section"><p>That recipe isn't in this app anymore.</p><button class="btn" onClick=${() => history.back()}>Go back</button></div>`;

  const s = app.state.settings;
  const plan = query.w ? planFor(query.w) : null;
  const found = plan && query.k ? findItem(plan, query.k) : null;
  let item = found?.item;
  if (item?.leftoverFrom) item = findItem(plan, item.leftoverFrom)?.item || item;
  const cook = item ? cookServings(plan, item) : null;
  const factor = cook ? cook / Math.max(r.servings || 1, 0.1) : 1;
  const left = item?.leftoverFor ? findItem(plan, item.leftoverFor) : null;
  const leftoverServ = left ? Object.values(left.item.portions || {}).reduce((a, b) => a + b, 0) : 0;
  const fbk = app.state.feedback[id] || {};
  const dietWords = Object.entries(DIET_BITS).filter(([, b]) => r.diet & b).map(([k]) => ({ vegetarian: 'vegetarian', vegan: 'vegan', pescatarian: 'no meat', glutenFree: 'no gluten ingredients', dairyFree: 'no dairy' })[k]).filter((w, i, a) => !(w === 'no meat' && a.includes('vegetarian')));
  const diets = dietWords.length ? [dietWords[0][0].toUpperCase() + dietWords[0].slice(1), ...dietWords.slice(1)] : [];
  const allergens = Object.entries(ALLERGEN_BITS).filter(([, b]) => r.allergens & b).map(([k]) => ALLERGEN_LABELS[k]);

  return html`<div>
    <header class="topbar">
      <button class="iconbtn" aria-label="Back" onClick=${() => history.back()}><${Icon} name="back" /></button>
      <span class="spacer"></span>
      <button class=${`iconbtn iconbtn--heart ${fbk.liked ? 'iconbtn--on' : ''}`} aria-pressed=${fbk.liked ? 'true' : 'false'} aria-label=${fbk.liked ? 'Liked' : 'Like'} onClick=${() => { const on = toggleLike(id); toast(on ? 'Saved to favorites' : 'Removed from favorites'); }}><${Icon} name="heart" /></button>
      <button class="iconbtn" aria-label="Open the original recipe" onClick=${() => bridge.openUrl(v?.url || r.url)}><${Icon} name="external" /></button>
    </header>
    <div class="screen">
      <div class="recipe-hero"><${Thumb} recipe=${r} large=${true} /></div>
      <h1 class="h1">${r.title}</h1>
      <div class="facts" style="margin-top:10px">
        ${r.rating != null && html`<span><${Icon} name="star" size="s" />${r.rating.toFixed(1)}${r.ratingCount ? ` (${fmtInt(r.ratingCount)})` : ''}</span>`}
        ${r.totalTime ? html`<span><${Icon} name="clock" size="s" />${fmtMin(r.totalTime)}</span>` : ''}
        <span><${Icon} name="utensils" size="s" />${r.servingsEstimated ? `About ${fmtServ(r.servings)} servings` : `Serves ${fmtServ(r.servings)}`}</span>
        <span>${r.cuisine}</span>
      </div>

      <${SourceCheck} r=${r} v=${v} checking=${checking} />

      ${item && html`<div class="panel section">
        <div class="h3">Cooking for this meal</div>
        <p class="small muted" style="margin:4px 0 0">Make ${fmtServ(cook)} servings, which is ${factor >= 0.995 && factor <= 1.005 ? 'the recipe as written' : `${fmtServ(factor)}× the recipe`}. Weigh the finished dish, then split it by these shares.</p>
        <${SplitBar} settings=${s} portions=${item.portions} leftover=${leftoverServ} recipe=${r} />
      </div>`}
      ${item && html`<${FreshPanel} plan=${plan} ws=${query.w} item=${item} />`}

      <div class="section">
        <div class="section__head"><h2 class="h2">Per serving</h2><span class=${`badge ${r.nutritionEstimated ? '' : 'badge--ok'}`}>${r.nutritionEstimated ? 'Estimated from USDA data' : r.nutritionFromPage ? `From ${r.sourceName}, checked` : `From ${r.sourceName}`}</span></div>
        <div class="nutri">
          <div class="nutri__cell"><div class="nutri__v">${fmtInt(r.kcal)}</div><div class="nutri__k">kcal</div></div>
          <div class="nutri__cell"><div class="nutri__v">${fmtInt(r.p)} g</div><div class="nutri__k">protein</div></div>
          <div class="nutri__cell"><div class="nutri__v">${fmtInt(r.c)} g</div><div class="nutri__k">carbs</div></div>
          <div class="nutri__cell"><div class="nutri__v">${fmtInt(r.f)} g</div><div class="nutri__k">fat</div></div>
        </div>
        ${r.nutritionEstimated && html`<p class="small muted prose">This publisher doesn't list nutrition, so it's calculated from the ingredients with USDA data. Tested against 6,900 recipes with published values, it lands within 20% of the publisher's figure about two times in three.</p>`}
        ${!r.nutritionEstimated && r.crossCheck != null && Math.abs(r.crossCheck) <= 25 && html`<p class="small muted">Cross-checked against USDA ingredient data: within ${Math.abs(r.crossCheck)}% on calories.</p>`}
        ${(diets.length > 0 || allergens.length > 0) && html`<p class="small muted">${diets.length ? `${diets.join(', ')}. ` : ''}${allergens.length ? `Contains ${allergens.join(', ').toLowerCase()}.` : ''} Detected from the ingredient list, so check labels if an allergy is serious.</p>`}
      </div>

      <div class="section">
        <div class="section__head"><h2 class="h2">Ingredients</h2><span class="spacer"></span>
          ${item && factor !== 1 && html`<div class="seg" style="width:190px"><button aria-pressed=${scaled ? 'true' : 'false'} onClick=${() => setScaled(true)}>For this meal</button><button aria-pressed=${!scaled ? 'true' : 'false'} onClick=${() => setScaled(false)}>Original</button></div>`}
        </div>
        ${lines == null ? html`<p class="muted">Loading…</p>` : html`<ul class="ing">
          ${lines.map((l) => { const p = parseIngredient(l); const txt = scaled && item ? scaledText(p, factor) : l; const amtEnd = splitAmount(txt); return html`<li><span class="ing__amt">${amtEnd[0]}</span><span>${amtEnd[1]}</span></li>`; })}
        </ul>`}
        ${v?.status === 'verified' && v.ingredients?.length ? html`<p class="tiny muted">Ingredient list as published on ${r.sourceName} (checked ${when(v.checkedAt)}).</p>` : ''}
      </div>

      <div class="section">
        <h2 class="h2" style="margin-bottom:12px">Steps</h2>
        ${steps && steps.steps.length ? html`<ol class="steps">${steps.steps.map((t) => (t.startsWith('## ') ? html`<li class="steps__section">${t.slice(3)}</li>` : html`<li>${t}</li>`))}</ol>
          ${item && factor !== 1 ? html`<p class="small muted">Steps use the original amounts. You're making ${fmtServ(factor)}× the recipe.</p>` : ''}`
        : html`<div class="empty stack-s">
            <p style="margin:0">The steps for this recipe are on ${r.sourceName}.</p>
            ${bridge.hasNative() ? html`<p class="small muted" style="margin:0">${checking ? 'Loading them from the source page…' : 'Check the source to load them here.'}</p>` : html`<p class="small muted" style="margin:0">In the Android app they load here automatically.</p>`}
            <div class="row row--wrap" style="margin-top:8px">
              ${bridge.hasNative() && !checking && html`<button class="btn btn--s" onClick=${() => verifyRecipe(id, { force: true })}><${Icon} name="verified" size="s" />Check source</button>`}
              <button class="btn btn--s" onClick=${() => bridge.openUrl(r.url)}><${Icon} name="external" size="s" />Open original recipe</button>
            </div>
          </div>`}
      </div>

      <div class="section panel stack-s">
        <div class="h3">How was it?</div>
        <div class="row row--wrap"><${Stars} value=${fbk.rating || 0} onChange=${(n) => { rate(id, n); toast(n >= 4 ? 'Rated and saved to favorites' : n ? 'Rating saved' : 'Rating cleared'); }} /></div>
        <p class="small muted" style="margin:0">Ratings and likes shape what gets suggested. Favorites come back every few weeks.</p>
        <div class="row row--wrap" style="margin-top:6px">
          ${fbk.never ? html`<button class="btn btn--s" onClick=${() => { setNever(id, false); toast('It can be suggested again'); }}>Allow in plans again</button>`
            : html`<button class="btn btn--s btn--danger" onClick=${() => { setNever(id, true); toast("It won't be suggested again"); }}><${Icon} name="ban" size="s" />Never suggest this</button>`}
          ${r.source === 2 && html`<button class="btn btn--s btn--danger" onClick=${() => { deleteImported(id); history.back(); toast('Imported recipe deleted'); }}><${Icon} name="trash" size="s" />Delete import</button>`}
        </div>
      </div>
      <p class="tiny muted">Recipe text belongs to ${r.sourceName}. Source: <a href=${r.url} onClick=${(e) => { e.preventDefault(); bridge.openUrl(r.url); }}>${r.url.replace(/^https:\/\/(www\.)?/, '')}</a></p>
    </div>
  </div>`;
}

function FreshPanel({ plan, ws, item }) {
  let sim = null;
  try { sim = groceriesFor(ws); } catch (e) { console.warn('grocery sim failed', e); }
  const rows = freshNotes(plan, sim, item.key, (id) => app.db.get(id)?.title || 'another meal');
  if (!rows.length) return null;
  return html`<div class="panel section">
    <div class="h3">Fresh ingredients</div>
    <p class="small muted" style="margin:2px 0 8px">How this meal fits the packages on your grocery list.</p>
    <ul class="freshlist">
      ${rows.map((x) => html`<li>
        <div><b>${x.name}</b> <span class="muted">${x.amt}</span></div>
        ${x.notes.map((n) => html`<div class=${`fresh__note ${n.warn ? 'fresh__note--warn' : n.ok ? 'fresh__note--ok' : ''}`}>${n.freeze ? html`<${Icon} name="snowflake" size="s" />` : n.warn ? html`<${Icon} name="alert" size="s" />` : n.ok ? html`<${Icon} name="leaf" size="s" />` : ''}<span>${n.t}</span></div>`)}
      </li>`)}
    </ul>
  </div>`;
}

function splitAmount(text) {
  const m = /^((?:a pinch of|[\d½⅓⅔¼¾⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚.\/\s–-]+)(?:\s*\([^)]*\))?\s*(?:(?:extra[- ])?(?:small|medium|large)\s+)?(?:cups?|tsp|Tbsp|tablespoons?|teaspoons?|fl oz|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|pinch(?:es)?|dash(?:es)?|cloves?|cans?|packages?|jars?|bunch(?:es)?|heads?|sprigs?|slices?|sticks?|stalks?|pieces?|pints?|quarts?)?\.?)\s+(.*)$/i.exec(text);
  if (!m || !/[\d½⅓⅔¼¾⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]|pinch/i.test(m[1])) return ['', text];
  return [m[1].trim(), m[2]];
}

function SourceCheck({ r, v, checking }) {
  if (r.source === 2) return html`<p class="small muted section">Imported from <a href=${r.url} onClick=${(e) => { e.preventDefault(); bridge.openUrl(r.url); }}>${r.sourceName}</a>.</p>`;
  const native = bridge.hasNative();
  let line, tone = '';
  if (checking) line = html`<${Icon} name="swap" size="s" cls="spin" /> Checking ${r.sourceName}…`;
  else if (!v && app.backend.get(r.id)?.status === 'verified') { tone = 'tag--ok'; line = html`<${Icon} name="verified" size="s" /> Matched the recipe on ${r.sourceName} in the weekly source check (${when(app.backend.get(r.id).ts)}).`; }
  else if (!v && ['gone', 'mismatch'].includes(app.backend.get(r.id)?.status)) { tone = 'tag--warn'; line = html`<${Icon} name="alert" size="s" /> The weekly source check found this page ${app.backend.get(r.id).status === 'gone' ? 'removed' : 'changed'} on ${r.sourceName}. It won't be planned.`; }
  else if (!v) line = native ? html`Not checked against ${r.sourceName} yet.` : html`Published on ${r.sourceName}. The Android app checks every recipe against its source page.`;
  else if (v.status === 'verified') { tone = 'tag--ok'; line = html`<${Icon} name="verified" size="s" /> Matches the recipe on ${r.sourceName} (checked ${when(v.checkedAt)}).`; }
  else if (v.status === 'verified-title') { tone = 'tag--ok'; line = html`<${Icon} name="verified" size="s" /> The page on ${r.sourceName} exists with this title (checked ${when(v.checkedAt)}).`; }
  else if (v.status === 'gone') { tone = 'tag--warn'; line = html`<${Icon} name="alert" size="s" /> ${r.sourceName} has removed this page (${v.reason}). It won't be planned again.`; }
  else if (v.status === 'mismatch') { tone = 'tag--warn'; line = html`<${Icon} name="alert" size="s" /> The page on ${r.sourceName} has changed: ${v.reason}.`; }
  else if (v.status === 'no-recipe') line = html`${r.sourceName} answered, but the page has no readable recipe data.`;
  else line = html`Couldn't reach ${r.sourceName} (${v.reason}). Try again when you're online.`;
  return html`<div class="section row row--wrap" style="gap:8px 12px">
    <span class=${`tag ${tone}`} style="font-size:14px">${line}</span>
    ${native && !checking && html`<button class="btn btn--s" onClick=${() => verifyRecipe(r.id, { force: true })}>${v ? 'Check again' : 'Check source'}</button>`}
  </div>`;
}
