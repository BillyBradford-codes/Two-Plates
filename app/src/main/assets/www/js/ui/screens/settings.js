import { html, useState } from '../../vendor/htm-preact.js';
import { app, updateSettings, backupJSON, restoreBackup, resetEverything, verifyMany, availableCount, save, notify, thisWeek } from '../appstate.js';
import { Icon, Switch, Seg, NumberField, Sheet, toast, personColor, fmtInt } from '../components.js';
import { ALLERGEN_LABELS } from '../../core/db.js';
import { boosterAllowed } from '../../core/planner.js';
import { STORES } from '../../core/perishables.js';
import { addDays, dayName } from '../../core/util.js';
import * as bridge from '../bridge.js';

export function PersonEditor({ person, idx, onChange }) {
  const t = person.targets;
  const fromMacros = 4 * t.p + 4 * t.c + 9 * t.f;
  const diff = t.kcal ? (fromMacros - t.kcal) / t.kcal : 0;
  const [pct, setPct] = useState(null);
  const [scaled, setScaled] = useState(false);
  const set = (k, v) => {
    // changing calories rescales protein, carbs and fat so they keep the same split and add up again
    if (k === 'kcal' && t.kcal > 0 && v !== t.kcal) {
      const r = v / t.kcal;
      onChange({ ...person, targets: { kcal: v, p: Math.round(t.p * r), c: Math.round(t.c * r), f: Math.round(t.f * r) } });
      setScaled(true);
      return;
    }
    setScaled(false);
    onChange({ ...person, targets: { ...t, [k]: v } });
  };
  const applyPct = () => {
    const { p, c, f } = pct;
    onChange({ ...person, targets: { kcal: t.kcal, p: Math.round((t.kcal * p) / 400), c: Math.round((t.kcal * c) / 400), f: Math.round((t.kcal * f) / 900) } });
    setPct(null);
  };
  return html`<div class="panel stack" style=${`--pc:${['var(--p1)', 'var(--p2)', 'var(--p3)', 'var(--p4)'][idx % 4]}`}>
    <label class="field"><span class="field__label"><span class="swatch"></span> Name</span><input class="input" value=${person.name} maxlength="20" placeholder=${`Person ${idx + 1}`} onInput=${(e) => onChange({ ...person, name: e.target.value })} onBlur=${(e) => { if (!e.target.value.trim()) onChange({ ...person, name: `Person ${idx + 1}` }); }} /></label>
    <div class="grid2">
      <${NumberField} label="Calories (kcal)" value=${t.kcal} min=${800} max=${6000} step=${10} onChange=${(v) => set('kcal', v)} />
      <${NumberField} label="Protein (g)" value=${t.p} min=${20} max=${400} onChange=${(v) => set('p', v)} />
      <${NumberField} label="Carbs (g)" value=${t.c} min=${10} max=${700} onChange=${(v) => set('c', v)} />
      <${NumberField} label="Fat (g)" value=${t.f} min=${10} max=${300} onChange=${(v) => set('f', v)} />
    </div>
    <p class=${`small ${Math.abs(diff) > 0.05 ? 'tag--warn' : 'muted'}`} style="margin:0">${scaled && Math.abs(diff) <= 0.05 ? `Protein, carbs and fat were scaled to match ${fmtInt(t.kcal)} kcal. Change them if you track different numbers.` : `Protein, carbs and fat add up to ${fmtInt(fromMacros)} kcal`}${scaled && Math.abs(diff) <= 0.05 ? '' : Math.abs(diff) > 0.05 ? `, ${Math.round(Math.abs(diff) * 100)}% ${diff > 0 ? 'more' : 'less'} than the calorie target. Adjust the grams so they match, or the plan will land between the two.` : '.'}</p>
    ${pct ? html`<div class="stack-s">
        <div class="grid4">${[['p', 'Protein %'], ['c', 'Carbs %'], ['f', 'Fat %']].map(([k, l]) => html`<${NumberField} label=${l} value=${pct[k]} min=${5} max=${80} onChange=${(v) => setPct({ ...pct, [k]: v })} />`)}</div>
        <p class="small muted" style="margin:0">${pct.p + pct.c + pct.f === 100 ? 'Adds up to 100%.' : `Adds up to ${pct.p + pct.c + pct.f}%; make it 100%.`}</p>
        <div class="row"><button class="btn btn--s btn--primary" disabled=${pct.p + pct.c + pct.f !== 100} onClick=${applyPct}>Set grams from percentages</button><button class="btn btn--s" onClick=${() => setPct(null)}>Cancel</button></div>
      </div>`
      : html`<button class="btn btn--s" onClick=${() => setPct({ p: 30, c: 40, f: 30 })}>Work out grams from percentages</button>`}
  </div>`;
}

export function MealsEditor({ s, set }) {
  const m = s.meals;
  const leftoverOk = m.lunch.on && m.lunch.shared && m.dinner.on && m.dinner.shared;
  return html`<div class="stack-s">
    ${['breakfast', 'lunch', 'dinner', 'snack'].map((k) => html`<div class="panel" style="padding:4px 16px">
      <${Switch} checked=${m[k].on} onChange=${(v) => set((x) => { x.meals[k].on = v; })}>${k[0].toUpperCase() + k.slice(1)}</${Switch}>
      ${m[k].on && k !== 'snack' && html`<div style="padding-bottom:12px"><${Seg} label=${`${k} sharing`} value=${m[k].shared ? 'shared' : 'separate'} options=${[['shared', 'Shared dish'], ['separate', 'Separate dishes']]} onChange=${(v) => set((x) => { x.meals[k].shared = v === 'shared'; })} /></div>`}
      ${k === 'snack' && m.snack.on && html`<p class="small muted" style="margin:0 0 12px">No cooking: things like Greek yogurt with berries, an apple with peanut butter or hummus with carrots, sized to each person.</p>`}
      ${k === 'lunch' && m.lunch.on && html`<${Switch} checked=${!!m.lunch.leftovers && leftoverOk} onChange=${(v) => set((x) => { x.meals.lunch.leftovers = v; })} hint=${leftoverOk ? 'Dinner gets cooked in a bigger batch and the rest becomes the next day\'s lunch.' : 'Needs lunch and dinner both set to the same dish for everyone.'}>Lunch is last night's leftovers</${Switch}>`}
    </div>`)}
  </div>`;
}

const ALLERGY_KEYS = ['peanuts', 'treenuts', 'shellfish', 'fish', 'eggs', 'soy', 'sesame'];

export function FoodRulesEditor({ s, set }) {
  return html`<div class="stack">
    <div><div class="field__label">Diet</div><${Seg} label="Diet" value=${s.diet} options=${[['any', 'Anything'], ['pescatarian', 'Pescatarian'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan']]} onChange=${(v) => set((x) => { x.diet = v; })} /></div>
    <div class="panel" style="padding:0 16px">
      <${Switch} checked=${s.glutenFree} onChange=${(v) => set((x) => { x.glutenFree = v; })}>No gluten</${Switch}>
      <${Switch} checked=${s.dairyFree} onChange=${(v) => set((x) => { x.dairyFree = v; })}>No dairy</${Switch}>
    </div>
    <div><div class="field__label">Allergies</div><div class="chips" style="flex-wrap:wrap">
      ${ALLERGY_KEYS.map((a) => html`<button class="chip" aria-pressed=${s.allergies.includes(a) ? 'true' : 'false'} onClick=${() => set((x) => { x.allergies = x.allergies.includes(a) ? x.allergies.filter((y) => y !== a) : [...x.allergies, a]; })}>${ALLERGEN_LABELS[a]}</button>`)}
    </div><span class="field__hint">Allergens are detected from ingredient lists. Always check labels when an allergy is serious.</span></div>
    <label class="field"><span class="field__label">Ingredients to avoid</span><input class="input" placeholder="mushrooms, olives, cilantro" value=${s.avoid.join(', ')} onChange=${(e) => set((x) => { x.avoid = e.target.value.split(',').map((w) => w.trim()).filter(Boolean); })} /><span class="field__hint">Separate with commas. Recipes whose title or main ingredients mention these are skipped.</span></label>
  </div>`;
}

function Sect({ title, open = false, children }) {
  return html`<details class="sect" open=${open}><summary><h2 class="h2">${title}</h2><${Icon} name="chevronRight" /></summary><div class="sect__body stack">${children}</div></details>`;
}

export function SettingsScreen({ query = {} } = {}) {
  const s = app.state.settings;
  const set = (fn, opts) => updateSettings(fn, opts);
  const [restore, setRestore] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const cuisines = [...new Set(app.db.list.map((r) => r.cuisine))].sort();
  const verifiedCount = [...app.verify.values()].filter((v) => v.status === 'verified').length;
  const meta = app.meta;
  return html`<div>
    <header class="topbar"><h1 class="topbar__title">Settings</h1></header>
    <div class="screen">
      <${Sect} title="Daily targets" open=${true}>
        ${s.people.map((p, i) => html`<${PersonEditor} key=${p.id} person=${p} idx=${i} onChange=${(np) => set((x) => { x.people[i] = np; }, { rebalancePlans: JSON.stringify(np.targets) !== JSON.stringify(p.targets) })} />`)}
        <${Seg} label="What matters most" value=${s.priority} options=${[['balanced', 'All macros equally'], ['protein', 'Protein first']]} onChange=${(v) => set((x) => { x.priority = v; })} />
        <div><div class="field__label">Close enough means within</div><${Seg} label="Tolerance" value=${String(s.tolerance)} options=${[['0.03', '3%'], ['0.05', '5%'], ['0.08', '8%']]} onChange=${(v) => set((x) => { x.tolerance = +v; })} />
          <span class="field__hint">On calories and protein. Carbs and fat get twice this.</span></div>
        <div><div class="field__label">Leave room for food outside the plan</div><${Seg} label="Unplanned food" value=${String(s.unplanned || 0)} options=${[['0', 'None'], ['0.1', '10%'], ['0.2', '20%'], ['0.3', '30%']]} onChange=${(v) => set((x) => { x.unplanned = +v; })} /></div>
      <//>

      <${Sect} title="Meals to plan"><${MealsEditor} s=${s} set=${set} />
        <${NumberField} label="Days per week" value=${s.planDays} min=${1} max=${7} onChange=${(v) => set((x) => { x.planDays = v; })} />
      <//>

      <${Sect} title="Groceries" open=${query.open === 'groceries'}>
        <p class="small muted prose">Fresh food is bought as whole packages, like a 5 oz clamshell of spinach or a pint of cream. The planner picks recipes that share them, so whatever one meal leaves gets cooked in another before it spoils (storage times from USDA FoodKeeper).</p>
        <div><div class="field__label">Where you shop</div><${Seg} label="Store" value=${s.groceries.store} options=${STORES.map((x) => [x.id, x.name])} onChange=${(v) => set((x) => { x.groceries.store = v; }, { rebalancePlans: false })} />
          <span class="field__hint">${s.groceries.store === 'bj' ? "BJ's sizes are big, so expect more meals built around the same ingredients and more use of the freezer. Items BJ's doesn't sell use Stop & Shop sizes." : 'Sizes come from the store\'s own listings where we could find them.'} The grocery list switches right away; re-plan a week to fit its meals to the new sizes.</span></div>
        <div><div class="field__label">Shopping trips</div><${Seg} label="Shopping trips" value=${String(s.groceries.trips)} options=${[['1', 'Once a week'], ['2', 'Twice a week']]} onChange=${(v) => set((x) => { x.groceries.trips = +v; }, { rebalancePlans: false })} /></div>
        ${s.groceries.trips === 2 && html`<div><div class="field__label">Second trip</div><div class="chips">${[1, 2, 3, 4, 5].map((d) => html`<button class="chip" aria-pressed=${s.groceries.midweekDay === d ? 'true' : 'false'} onClick=${() => set((x) => { x.groceries.midweekDay = d; }, { rebalancePlans: false })}>${dayName(addDays(thisWeek(), d))}</button>`)}</div></div>`}
        <div><div class="field__label">Plan around package sizes</div><${Seg} label="Plan around package sizes" value=${s.groceries.strictness} options=${[['off', 'Off'], ['balanced', 'Balanced'], ['strict', 'Strict']]} onChange=${(v) => set((x) => { x.groceries.strictness = v; }, { rebalancePlans: false })} />
          <span class="field__hint">${s.groceries.strictness === 'strict' ? 'Wastes the least. Macro targets can land a little further off.' : s.groceries.strictness === 'off' ? 'Recipes are picked for macros and variety only. The list still shows packages and leftovers.' : 'Macro targets come first; packages get used up wherever that costs nothing.'} Applies the next time you plan or swap.</span></div>
        <div class="panel" style="padding:0 16px"><${Switch} checked=${s.groceries.freezer} onChange=${(v) => set((x) => { x.groceries.freezer = v; }, { rebalancePlans: false })} hint="Lets the plan freeze extra meat, cheese, bacon and tofu instead of counting them as waste.">OK to use the freezer</${Switch}></div>
      <//>

      <${Sect} title="Food rules"><${FoodRulesEditor} s=${s} set=${set} />
        <div class="grid2">
          <${NumberField} label="Max minutes, weeknights" value=${s.maxTime.weeknight} min=${10} max=${600} step=${5} onChange=${(v) => set((x) => { x.maxTime.weeknight = v; })} />
          <${NumberField} label="Max minutes, weekends" value=${s.maxTime.weekend} min=${10} max=${600} step=${5} onChange=${(v) => set((x) => { x.maxTime.weekend = v; })} />
        </div>
        <div><div class="field__label">Cuisines you love</div><div class="chips" style="flex-wrap:wrap">${cuisines.map((c) => html`<button class="chip" aria-pressed=${s.likedCuisines.includes(c) ? 'true' : 'false'} onClick=${() => set((x) => { x.likedCuisines = x.likedCuisines.includes(c) ? x.likedCuisines.filter((y) => y !== c) : [...x.likedCuisines, c]; x.avoidCuisines = x.avoidCuisines.filter((y) => y !== c); }, { rebalancePlans: false })}>${c}</button>`)}</div></div>
        <div><div class="field__label">Cuisines to skip</div><div class="chips" style="flex-wrap:wrap">${cuisines.map((c) => html`<button class="chip" aria-pressed=${s.avoidCuisines.includes(c) ? 'true' : 'false'} onClick=${() => set((x) => { x.avoidCuisines = x.avoidCuisines.includes(c) ? x.avoidCuisines.filter((y) => y !== c) : [...x.avoidCuisines, c]; x.likedCuisines = x.likedCuisines.filter((y) => y !== c); }, { rebalancePlans: false })}>${c}</button>`)}</div></div>
        <div><div class="field__label">Skip recipes rated below</div><${Seg} label="Minimum rating" value=${String(s.minRating)} options=${[['0', 'Any'], ['4', '4.0'], ['4.3', '4.3'], ['4.5', '4.5']]} onChange=${(v) => set((x) => { x.minRating = +v; }, { rebalancePlans: false })} /></div>
        <div class="panel" style="padding:0 16px"><${Switch} checked=${s.publisherOnly} onChange=${(v) => set((x) => { x.publisherOnly = v; }, { rebalancePlans: false })} hint="Leaves out recipes whose macros are estimated from USDA data (mostly Epicurious).">Only recipes with publisher nutrition</${Switch}></div>
        <p class="small muted">${fmtInt(availableCount())} recipes fit these rules.</p>
      <//>

      <${Sect} title="Variety">
        <div class="grid2">
          <${NumberField} label="Favorites per week" value=${s.favoritesPerWeek} min=${0} max=${7} onChange=${(v) => set((x) => { x.favoritesPerWeek = v; }, { rebalancePlans: false })} />
          <${NumberField} label="Favorites rest (weeks)" value=${s.favoriteCooldownWeeks} min=${1} max=${12} onChange=${(v) => set((x) => { x.favoriteCooldownWeeks = v; }, { rebalancePlans: false })} />
          <${NumberField} label="Other recipes rest (weeks)" value=${s.cooldownWeeks} min=${1} max=${26} onChange=${(v) => set((x) => { x.cooldownWeeks = v; }, { rebalancePlans: false })} />
          <${NumberField} label="Same cuisine, max per week" value=${s.maxSameCuisine} min=${1} max=${7} onChange=${(v) => set((x) => { x.maxSameCuisine = v; }, { rebalancePlans: false })} />
          <${NumberField} label="Same main protein, max per week" value=${s.maxSameProtein} min=${1} max=${7} onChange=${(v) => set((x) => { x.maxSameProtein = v; }, { rebalancePlans: false })} />
        </div>
        <div class="panel" style="padding:0 16px"><${Switch} checked=${s.repeatBreakfast} onChange=${(v) => set((x) => { x.repeatBreakfast = v; }, { rebalancePlans: false })} hint="Lets the same breakfast appear on several days, which makes batch prep easier.">Allow repeat breakfasts</${Switch}></div>
      <//>

      <${Sect} title="Add-ons">
        <p class="small muted prose">On a day when the shared dishes and snack can't land someone on target, the planner adds one small single-ingredient extra (USDA values) to that person's day, like a cup of Greek yogurt or a half cup of rice. Most days don't need one.</p>
        <div class="panel" style="padding:0 16px">
          <${Switch} checked=${s.boosters.enabled} onChange=${(v) => set((x) => { x.boosters.enabled = v; })}>Use add-ons</${Switch}>
        </div>
        ${s.boosters.enabled && html`
          <${NumberField} label="Most add-ons per person per day" value=${s.boosters.maxPerDay} min=${1} max=${3} onChange=${(v) => set((x) => { x.boosters.maxPerDay = v; })} />
          <div class="list">${app.boosters.filter((b) => !b.snackOnly).map((b) => {
            const allowed = s.boosters.allowed ? !!s.boosters.allowed[b.id] : b.defaultOn;
            const blocked = allowed && !boosterAllowed(b, s);
            return html`<label class="check"><input type="checkbox" checked=${allowed} onChange=${() => set((x) => { const cur = x.boosters.allowed || Object.fromEntries(app.boosters.map((y) => [y.id, y.defaultOn])); x.boosters.allowed = { ...cur, [b.id]: !allowed }; })} />
              <span><div class="check__name">${b.name}</div><div class="check__for">${b.serving}: ${b.kcal} kcal, ${b.p} g protein, ${b.c} g carbs, ${b.f} g fat${blocked ? '. Skipped by your food rules.' : ''}</div></span></label>`;
          })}</div>`}
      <//>

      <${Sect} title="Recipe sources">
        <p class="small prose">${fmtInt(meta.total)} recipes: ${fmtInt(meta.bySource.allrecipes)} from Allrecipes with the publisher's nutrition and ${fmtInt(meta.bySource.epicurious)} from Epicurious with nutrition estimated from USDA data. Each one links to the page it was published on. None were written by AI.${app.state.imported.length ? ` Plus ${app.state.imported.length} you imported.` : ''}</p>
        <p class="small muted">${fmtInt(verifiedCount)} checked against their source page on this phone so far.</p>
        ${bridge.hasNative() && html`<div class="panel" style="padding:0 16px"><${Switch} checked=${app.state.autoVerify} onChange=${(v) => { app.state.autoVerify = v; save(); notify(); }} hint="Loads each planned recipe's page to confirm it still exists and matches, and to fetch its steps and photo.">Check recipes against their source when planning</${Switch}></div>`}
      <//>

      <${Sect} title="Backup and reset">
        <p class="small muted prose">Your plans, favorites and settings live on this phone. Save a backup before switching phones or clearing app data.</p>
        <div class="row row--wrap">
          <button class="btn" onClick=${async () => { const name = `two-plates-backup-${new Date().toISOString().slice(0, 10)}.json`; const r = bridge.saveTextFile(name, backupJSON()); toast(r === 'failed' ? "Couldn't save the backup file" : bridge.hasNative() ? `Backup saved to ${r}` : 'Backup downloaded'); }}><${Icon} name="download" size="s" />Save backup</button>
          <button class="btn" onClick=${() => setRestore(true)}><${Icon} name="upload" size="s" />Restore</button>
          <button class="btn btn--danger" onClick=${() => setConfirmReset(true)}><${Icon} name="trash" size="s" />Start over</button>
        </div>
      <//>
      <section class="section small muted">
        <p>Two Plates ${bridge.appVersion()}. Recipe data built ${meta.builtAt.slice(0, 10)}.</p>
        <p>Recipes belong to their publishers (Allrecipes, Epicurious) and are linked to their original pages. Nutrition estimates use the USDA National Nutrient Database (SR28, public domain). Font: Bricolage Grotesque (SIL OFL). Icons: Lucide (ISC). UI: Preact and htm (MIT).</p>
      </section>
    </div>
    <${RestoreSheet} open=${restore} onClose=${() => setRestore(false)} />
    <${Sheet} open=${confirmReset} onClose=${() => setConfirmReset(false)} label="Start over">
      <div class="stack"><h2 class="h2">Start over?</h2><p class="muted">This deletes all plans, favorites, ratings and settings on this phone. Save a backup first if you might want them back.</p>
        <button class="btn btn--block btn--danger" onClick=${async () => { await resetEverything(); setConfirmReset(false); location.hash = '#/setup'; }}>Delete everything</button>
        <button class="btn btn--block" onClick=${() => setConfirmReset(false)}>Keep my data</button></div>
    <//>
  </div>`;
}

function RestoreSheet({ open, onClose }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const onFile = async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); };
  return html`<${Sheet} open=${open} onClose=${onClose} label="Restore backup"><div class="stack">
    <h2 class="h2">Restore a backup</h2>
    <p class="muted small">Pick the backup file, or paste its contents. This replaces what's on this phone.</p>
    <input type="file" accept="application/json,.json,text/plain" onChange=${onFile} />
    <textarea class="textarea" placeholder="Paste backup here" value=${text} onInput=${(e) => setText(e.target.value)}></textarea>
    ${err && html`<p class="callout callout--warn">${err}</p>`}
    <button class="btn btn--primary btn--block" disabled=${!text.trim()} onClick=${async () => { try { await restoreBackup(text.trim()); onClose(); toast('Backup restored'); } catch (e) { setErr(e.message); } }}>Restore</button>
  </div><//>`;
}
