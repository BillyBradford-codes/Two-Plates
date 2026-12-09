import { html, useState, useEffect } from '../../vendor/htm-preact.js';
import { app, planFor, thisWeek, ingredientLines, save, notify, groceriesFor, carryInFor, setPantryGone } from '../appstate.js';
import { Icon, toast } from '../components.js';
import { buildShoppingList, shoppingListText } from '../../core/shopping.js';
import { planRecipeIds } from '../../core/planner.js';
import { STORES, PERISHABLE_BY_ID, fmtAmount, fmtPurchase, summarizeGroceries, TIER_WEIGHT, wasteWeight, carriedWaste, MINOR_WASTE, amountWithName } from '../../core/perishables.js';
import { addDays, dayName } from '../../core/util.js';
import { navigate } from '../router.js';
import { weekLabel } from './plan.js';
import * as bridge from '../bridge.js';

export function GroceriesScreen({ query }) {
  const ws = query.w || thisWeek();
  const plan = planFor(ws);
  const s = app.state.settings;
  const g = s.groceries || {};
  const [days, setDays] = useState(null);
  const [sections, setSections] = useState(null);
  const [sim, setSim] = useState(null);
  const [showPantry, setShowPantry] = useState(false);
  const checked = app.state.checked[ws] || {};
  const gone = app.state.pantryGone?.[ws] || {};
  useEffect(() => { setDays(plan ? new Set(plan.days.map((_, i) => i)) : null); }, [ws, plan && plan.createdAt]);
  useEffect(() => {
    if (!plan || !days) return;
    let live = true;
    (async () => {
      const lines = new Map();
      for (const id of planRecipeIds(plan)) lines.set(id, await ingredientLines(id));
      const all = days.size === plan.days.length;
      const gsim = groceriesFor(ws, all ? null : days);
      if (live) { setSim(gsim); setSections(buildShoppingList(app.db, plan, (id) => lines.get(id), app.boosters, s.people, days, { sim: gsim })); }
    })();
    return () => { live = false; };
  }, [plan, days, JSON.stringify(g), JSON.stringify(gone), plan && JSON.stringify(plan.days.map((d) => d.items.map((i) => [i.recipeId, i.portions])))]);

  const toggle = (key) => {
    app.state.checked[ws] = { ...(app.state.checked[ws] || {}), [key]: !checked[key] };
    save(); notify();
  };
  const header = html`<header class="topbar"><h1 class="topbar__title">Groceries</h1>
    ${sections && html`<button class="btn btn--s" onClick=${async () => { const r = await bridge.shareText(`Groceries ${weekLabel(ws)}`, shoppingListText(sections.filter((x) => showPantry || x.name !== 'Pantry & spices'), checked)); if (r === 'copied') toast('List copied'); }}><${Icon} name="share" size="s" />Share</button>`}
  </header>`;
  if (!plan) return html`<div>${header}<div class="screen"><div class="empty stack"><h2 class="h2">No plan for ${weekLabel(ws)}</h2><p class="muted">Plan the week first and the list builds itself from every recipe, scaled to what you'll actually cook.</p><button class="btn btn--primary" onClick=${() => navigate('plan', { w: ws })}>Go to the plan</button></div></div></div>`;
  const toggleDay = (i) => { const n = new Set(days); if (n.has(i)) n.delete(i); else n.add(i); setDays(n); };
  const pantry = sections?.find((x) => x.name === 'Pantry & spices');
  const main = sections?.filter((x) => x.name !== 'Pantry & spices') || [];
  const total = main.reduce((n, x) => n + x.items.length, 0);
  const done = main.reduce((n, x) => n + x.items.filter((i) => checked[i.key]).length, 0);
  const dn = (d) => (d >= 14 ? 'a few weeks from now' : d >= 7 ? `next ${dayName(addDays(ws, d))}` : dayName(addDays(ws, d)));
  const store = STORES.find((x) => x.id === (g.store || 'ss'))?.name || 'Stop & Shop';
  const tripText = g.trips === 2 ? `on ${dn(0)} and ${dn(g.midweekDay ?? 3)}` : `once, on ${dn(0)}`;
  const carried = carryInFor(ws);
  const goneLots = Object.entries(gone).filter(([, v]) => v).map(([pid]) => pid);
  return html`<div>
    ${header}
    <div class="screen">
      <div class="week" style="padding:0">
        <button class="iconbtn" aria-label="Previous week" onClick=${() => navigate('groceries', { w: addDays(ws, -7) })}><${Icon} name="chevronLeft" /></button>
        <div class="week__label">${weekLabel(ws, s.planDays)}</div>
        <button class="iconbtn" aria-label="Next week" onClick=${() => navigate('groceries', { w: addDays(ws, 7) })}><${Icon} name="chevronRight" /></button>
      </div>
      ${sim && html`<${FreshSummary} sim=${sim} store=${store} tripText=${tripText} strict=${g.strictness} dn=${dn} />`}
      ${(carried.length > 0 || goneLots.length > 0) && html`<${Fridge} lots=${carried} goneLots=${goneLots} ws=${ws} dn=${dn} />`}
      <p class="small muted" style="margin:14px 0 6px">Shopping for</p>
      <div class="chips">${plan.days.map((d, i) => html`<button class="chip" aria-pressed=${days?.has(i) ? 'true' : 'false'} onClick=${() => toggleDay(i)}>${dayName(d.date)}</button>`)}</div>
      ${!sections ? html`<p class="muted">Building your list…</p>` : html`
        <p class="small muted">${done} of ${total} items in the cart. Amounts cover both of you plus planned leftovers.</p>
        ${main.map((sec) => html`<div><div class="aisle">${sec.name}</div><div class="list">
          ${sec.items.map((i) => html`<label class=${`check ${checked[i.key] ? 'check--done' : ''}`}>
            <input type="checkbox" checked=${!!checked[i.key]} onChange=${() => toggle(i.key)} />
            <span style="flex:1;min-width:0"><div class="check__line"><span class="check__name">${cap(i.name)}</span>${i.amount ? html`<span class="check__amt">${i.amount}</span>` : ''}</div>
            ${i.fresh && sim?.get(i.fresh.pid) ? html`<${FreshDetail} r=${sim.get(i.fresh.pid)} variants=${i.fresh.variants} dn=${dn} />`
              : html`<div class="check__for">${i.recipes.slice(0, 2).join(', ')}${i.recipes.length > 2 ? ` and ${i.recipes.length - 2} more` : ''}</div>`}</span>
          </label>`)}
        </div></div>`)}
        ${pantry && html`<div class="section">
          <button class="btn btn--block" onClick=${() => setShowPantry(!showPantry)} aria-expanded=${showPantry}>${showPantry ? 'Hide' : 'Show'} pantry staples (${pantry.items.length})</button>
          ${showPantry && html`<div class="list" style="margin-top:10px">${pantry.items.map((i) => html`<label class=${`check ${checked[i.key] ? 'check--done' : ''}`}><input type="checkbox" checked=${!!checked[i.key]} onChange=${() => toggle(i.key)} /><span style="flex:1;min-width:0"><div class="check__line"><span class="check__name">${cap(i.name)}</span><span class="check__amt">${i.amount}</span></div></span></label>`)}</div>`}
        </div>`}
        <p class="tiny muted">Fresh items are listed as the packages ${store} sells (see Settings to change store). Everything else is added up from each recipe's ingredient list, so round up when you shop.</p>
      `}
    </div>
  </div>`;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function FreshSummary({ sim, store, tripText, strict, dn }) {
  const sum = summarizeGroceries(sim);
  const wasting = [...sim.values()].filter((r) => r.waste.length && TIER_WEIGHT[r.it.tier] > 0);
  const spoil = wasting.filter((r) => wasteWeight(r) >= MINOR_WASTE);
  const minor = wasting.filter((r) => wasteWeight(r) < MINOR_WASTE && !r.topUps);
  const tops = [...sim.values()].filter((r) => r.topUps > 0 && TIER_WEIGHT[r.it.tier] > 0);
  const wAmt = (r) => r.waste.reduce((x, w) => x + w.amt, 0);
  const lastWeek = (r) => (carriedWaste(r) >= wAmt(r) - 1e-6 ? ' left from last week' : '');
  return html`<div class="fresh-sum section">
    <div class="fresh-sum__head"><${Icon} name="leaf" size="s" /><span>${sum.items === 0 ? 'No fresh ingredients this week.' : sum.spoiling === 0 ? `All ${sum.items} fresh ingredients get used up or keep into next week${minor.length ? ', apart from a few scraps' : ''}.` : `${sum.items - sum.spoiling} of ${sum.items} fresh ingredients get used up.`}</span></div>
    <p class="small muted" style="margin:4px 0 0">Packages from ${store}, shopping ${tripText}. ${strict === 'off' ? 'Planning around package sizes is off.' : ''} <a href="#/settings?open=groceries" class="link">Change</a></p>
    ${spoil.map((r) => html`<p class="small fresh-sum__warn">${r.it.name}: about ${fmtAmount(r.it, wAmt(r))}${lastWeek(r)} won't get used before it spoils (${dn(r.waste[0].day)}).</p>`)}
    ${minor.length > 0 && html`<p class="small muted" style="margin:6px 0 0">${spoil.length || tops.length ? 'Plus a few scraps' : 'Scraps'} that may go unused: ${minor.map((r) => `${amountWithName(r.it, wAmt(r))}${lastWeek(r) ? ' from last week' : ''}`).join(', ')}.</p>`}
    ${tops.map((r) => html`<p class="small fresh-sum__warn">${r.it.name}: buy it fresh on ${r.buys.filter((b) => b.topUp).map((b) => dn(b.day)).join(' and ')}; it won't keep from your shopping day.</p>`)}
  </div>`;
}

function Fridge({ lots, goneLots, ws, dn }) {
  const rows = lots.filter((l) => PERISHABLE_BY_ID.get(l.pid) && TIER_WEIGHT[PERISHABLE_BY_ID.get(l.pid).tier] > 0);
  if (!rows.length && !goneLots.length) return null;
  const byPid = new Map();
  for (const l of rows) { const x = byPid.get(l.pid) || { amt: 0, exp: 1e9, frozen: true }; x.amt += l.amt; x.exp = Math.min(x.exp, l.exp); x.frozen = x.frozen && l.frozen; byPid.set(l.pid, x); }
  return html`<div class="section">
    <div class="h3" style="margin-bottom:6px">Left from last week</div>
    <p class="small muted" style="margin:0 0 8px">This week's plan uses these first, so the list below already counts them.</p>
    <div class="list">
      ${[...byPid.entries()].map(([pid, x]) => { const it = PERISHABLE_BY_ID.get(pid); return html`<div class="item" style="cursor:default">
        <span class="item__body"><span class="item__title">${it.name}</span><span class="item__sub" style="display:block">${fmtAmount(it, x.amt)}${x.frozen ? ' in the freezer' : x.exp < 7 ? `, use by ${dn(x.exp)}` : ''}</span></span>
        <button class="btn btn--s" onClick=${() => { setPantryGone(ws, pid, true); toast(`Removed ${it.name.toLowerCase()} from your fridge`); }}>Don't have it</button>
      </div>`; })}
      ${goneLots.map((pid) => { const it = PERISHABLE_BY_ID.get(pid); return it && html`<div class="item" style="cursor:default"><span class="item__body"><span class="item__title muted">${it.name}</span><span class="item__sub" style="display:block">Marked as used up</span></span><button class="btn btn--s" onClick=${() => setPantryGone(ws, pid, false)}>I still have it</button></div>`; })}
    </div>
  </div>`;
}

const shortTitle = (id) => { const t = app.db.get(id)?.title || ''; return t.length > 28 ? `${t.slice(0, 26).trim()}…` : t; };

/** Under a fresh item: who uses how much, and what happens to the rest. */
function FreshDetail({ r, variants, dn }) {
  const it = r.it;
  const uses = r.events.filter((e) => e.amt > 0);
  const fromLastWeek = uses.reduce((s, e) => s + e.from.filter((f) => f.carried).reduce((a, f) => a + f.amt, 0), 0);
  const later = r.buys.filter((b) => b.topUp || (b.trip ?? 0) > 0);
  const ahead = new Map();
  for (const f of r.freezeAhead) ahead.set(f.forDay, (ahead.get(f.forDay) || 0) + f.amt);
  const keep = r.carry.filter((k) => !k.frozen);
  const keepAmt = keep.reduce((s, k) => s + k.amt, 0);
  const wasteAmt = r.waste.reduce((s, w) => s + w.amt, 0);
  const restFrozen = r.freezeRest.reduce((s, f) => s + f.amt, 0);
  const showVariants = variants.length > 1 || (variants[0] && !it.name.toLowerCase().includes(variants[0].split(' ').pop()));
  return html`<div class="fresh">
    ${showVariants && html`<div class="check__for">${variants.slice(0, 4).join(', ')}</div>`}
    <div class="fresh__uses">${uses.map((e, k) => html`<span>${k ? ', ' : ''}${dn(e.day)} ${shortTitle(e.recipeId)} <b>${fmtAmount(it, e.amt)}</b></span>`)}</div>
    ${fromLastWeek > 0 && html`<div class="fresh__note">Uses the ${fmtAmount(it, fromLastWeek)} left from last week first.</div>`}
    ${later.map((b) => html`<div class=${`fresh__note ${b.topUp ? 'fresh__note--warn' : ''}`}>${b.topUp ? `Buy fresh on ${dn(b.day)}: ` : `${dn(b.day)} trip: `}${fmtPurchase(b)}</div>`)}
    ${[...ahead.entries()].map(([d, a]) => html`<div class="fresh__note"><${Icon} name="snowflake" size="s" /> Freeze ${fmtAmount(it, a)} when you get home and thaw it the night before ${dn(d)}.</div>`)}
    ${wasteAmt > 0 && html`<div class=${`fresh__note ${wasteWeight(r) >= MINOR_WASTE ? 'fresh__note--warn' : ''}`}>About ${fmtAmount(it, wasteAmt)}${carriedWaste(r) >= wasteAmt - 1e-6 ? ' left from last week' : ''} won't get used before it spoils.</div>`}
    ${restFrozen > 0 && html`<div class="fresh__note"><${Icon} name="snowflake" size="s" /> Freeze the last ${fmtAmount(it, restFrozen)} by ${dn(Math.min(...r.freezeRest.map((f) => f.by)))}.</div>`}
    ${keepAmt > 0 && html`<div class="fresh__note">${fmtAmount(it, keepAmt)} left, good until ${dn(Math.min(...keep.map((k) => k.exp)))}. Next week's plan uses it first.</div>`}
    ${!wasteAmt && !keepAmt && !restFrozen && uses.length > 0 && html`<div class="fresh__note fresh__note--ok">All used up.</div>`}
  </div>`;
}
