import { html, useState, useEffect } from '../../vendor/htm-preact.js';
import { app, generate, decline, undoSwap, choose, toggleLike, toggleLock, markCooked, isCooked, verification, planFor, thisWeek, groceriesFor, changeSnack } from '../appstate.js';
import { Icon, PersonMacros, SplitBar, Thumb, Sheet, toast, personColor, fmtInt, fmtMin, fmtQty, SourceBadge } from '../components.js';
import { plannedTargets, findItem, cookServings, SNACK_BY_ID, snackParts } from '../../core/planner.js';
import { addDays, dayName, parseDate, isoDate } from '../../core/util.js';
import { summarizeGroceries, reuseByMeal, reuseText } from '../../core/perishables.js';
import { navigate } from '../router.js';
import * as bridge from '../bridge.js';

const MEAL_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
const MEAL_ICON = { breakfast: 'sun', lunch: 'utensils', dinner: 'chef', snack: 'heart' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function weekLabel(ws, days = 7) {
  const a = parseDate(ws), b = parseDate(addDays(ws, days - 1));
  return a.getMonth() === b.getMonth() ? `${MONTHS[a.getMonth()]} ${a.getDate()}–${b.getDate()}` : `${MONTHS[a.getMonth()]} ${a.getDate()} – ${MONTHS[b.getMonth()]} ${b.getDate()}`;
}

function dayOk(day, settings) {
  const tol = settings.tolerance || 0.05;
  return settings.people.map((p) => {
    const e = day.errors?.[p.id];
    if (!e) return false;
    return Math.abs(e.kcal) <= tol && Math.abs(e.p) <= Math.max(tol, 8 / Math.max(p.targets.p, 1)) && Math.abs(e.c) <= tol * 2 && Math.abs(e.f) <= tol * 2;
  });
}

export function PlanScreen({ query }) {
  const s = app.state.settings;
  const ws = query.w || thisWeek();
  const plan = planFor(ws);
  const today = isoDate(new Date());
  const defaultDay = plan ? Math.max(0, plan.days.findIndex((d) => d.date === today)) : 0;
  const [dayIdx, setDayIdx] = useState(query.d != null ? +query.d : defaultDay);
  const [busy, setBusy] = useState(false);
  const [swapFor, setSwapFor] = useState(null);
  const [confirmReplan, setConfirmReplan] = useState(false);
  useEffect(() => { setDayIdx(query.d != null ? +query.d : (planFor(ws) ? Math.max(0, planFor(ws).days.findIndex((d) => d.date === today)) : 0)); }, [ws]);

  const doGenerate = () => {
    setBusy(true);
    setConfirmReplan(false);
    setTimeout(async () => { try { await generate(ws); toast('Your week is planned'); } finally { setBusy(false); } }, 30);
  };
  const isPast = ws < thisWeek();
  const moveWeek = (n) => navigate('plan', { w: addDays(ws, 7 * n) });

  return html`<div>
    <header class="topbar">
      <h1 class="topbar__title">${ws === thisWeek() ? 'This week' : ws === addDays(thisWeek(), 7) ? 'Next week' : 'Week of'}</h1>
      ${plan && !isPast && html`<button class="btn btn--s" onClick=${() => setConfirmReplan(true)} disabled=${busy}><${Icon} name="swap" size="s" />Re-plan</button>`}
    </header>
    <div class="week">
      <button class="iconbtn" aria-label="Previous week" onClick=${() => moveWeek(-1)}><${Icon} name="chevronLeft" /></button>
      <div class="week__label">${weekLabel(ws, s.planDays)}</div>
      <button class="iconbtn" aria-label="Next week" onClick=${() => moveWeek(1)}><${Icon} name="chevronRight" /></button>
    </div>
    ${plan ? html`<${PlanBody} plan=${plan} ws=${ws} dayIdx=${Math.min(dayIdx, plan.days.length - 1)} setDayIdx=${setDayIdx} onSwap=${setSwapFor} busy=${busy} onReplan=${() => setConfirmReplan(true)} />`
      : html`<div class="screen section"><div class="empty stack">
        <h2 class="h2">${isPast ? 'No plan for this week' : 'Nothing planned yet'}</h2>
        ${isPast ? html`<p class="muted">Plans you make show up here.</p>` : html`
        <p class="muted prose">Get a recipe for every ${['breakfast', 'lunch', 'dinner', 'snack'].filter((m) => s.meals[m]?.on).join(', ')} this week, with each person's portion sized to their macros.</p>
        <button class="btn btn--primary btn--block" onClick=${doGenerate} disabled=${busy}>${busy ? html`<${Icon} name="swap" cls="spin" />Planning…` : html`<${Icon} name="chef" />Plan this week`}</button>`}
      </div></div>`}
    <${SwapSheet} target=${swapFor} ws=${ws} onClose=${() => setSwapFor(null)} />
    <${Sheet} open=${confirmReplan} onClose=${() => setConfirmReplan(false)} label="Re-plan week">
      <div class="stack">
        <h2 class="h2">Re-plan ${weekLabel(ws, s.planDays)}?</h2>
        <p class="muted">Every meal you haven't locked gets a new recipe. Locked meals stay where they are.</p>
        <button class="btn btn--primary btn--block" onClick=${doGenerate}>Re-plan the week</button>
        <button class="btn btn--block" onClick=${() => setConfirmReplan(false)}>Keep this plan</button>
      </div>
    <//>
  </div>`;
}

function PlanBody({ plan, ws, dayIdx, setDayIdx, onSwap, busy, onReplan }) {
  const s = app.state.settings;
  const day = plan.days[dayIdx];
  const today = isoDate(new Date());
  const d = parseDate(day.date);
  const checked = plan.days.flatMap((dd) => dd.items).filter((it) => it.recipeId && !it.leftoverFrom);
  const ids = [...new Set(checked.map((it) => it.recipeId))];
  const nVerified = ids.filter((id) => verification(id)?.status === 'verified').length;
  let gsim = null;
  try { gsim = groceriesFor(ws); } catch (e) { console.warn('grocery sim failed', e); }
  const reuse = reuseByMeal(plan, gsim);
  const gsum = gsim ? summarizeGroceries(gsim) : null;
  return html`<div>
    <nav class="days" aria-label="Days">
      ${plan.days.map((dd, i) => {
        const ok = dayOk(dd, s);
        const dt = parseDate(dd.date);
        return html`<button class=${`day ${dd.date === today ? 'day--today' : ''}`} aria-current=${i === dayIdx ? 'date' : undefined} onClick=${() => setDayIdx(i)} aria-label=${`${LONG_DAYS[dt.getDay()]} ${dt.getDate()}${ok.every(Boolean) ? ', everyone on target' : ''}`}>
          <span class="day__dow">${dayName(dd.date)}</span><span class="day__num">${dt.getDate()}</span>
          <span class="day__dots">${s.people.map((p, k) => html`<i class=${`dot ${ok[k] ? 'dot--on' : ''}`} style=${`color:${personColor(s, p.id)}`}></i>`)}</span>
        </button>`;
      })}
    </nav>
    <div class="screen">
      ${plan.stale && html`<div class="callout callout--warn section">${plan.stale === 'update' ? 'This week was planned by the previous version. Re-plan to get real breakfasts, simple snacks and recipes with published nutrition.' : 'Your meal settings changed since this week was planned.'} <button class="btn btn--s" onClick=${onReplan}>Re-plan</button></div>`}
      <div class="section__head" style="margin-top:14px"><h2 class="h2">${LONG_DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}</h2></div>
      <div class="people">
        ${s.people.map((p) => html`<${PersonMacros} person=${p} totals=${day.totals[p.id]} target=${plannedTargets(s, p)} color=${personColor(s, p.id)} tolerance=${s.tolerance} />`)}
      </div>
      <div class="meals">
        ${day.items.map((it) => html`<${MealRow} key=${it.key} plan=${plan} ws=${ws} item=${it} dayIdx=${dayIdx} onSwap=${onSwap} reuse=${reuse.get(it.key)} />`)}
        <${SnackRow} day=${day} ws=${ws} dayIdx=${dayIdx} />
      </div>
      <${Addons} day=${day} />
      ${gsum && gsum.items > 0 && html`<button class="freshline section" onClick=${() => navigate('groceries', { w: ws })}>
        <${Icon} name="leaf" size="s" />
        <span>${gsum.spoiling === 0
          ? `All ${gsum.items} fresh ingredients this week get used up or keep into next week${gsum.minor ? ', apart from a few scraps' : ''}.`
          : `${gsum.items - gsum.spoiling} of ${gsum.items} fresh ingredients get used up. ${gsum.spoiling === 1 ? '1 needs' : `${gsum.spoiling} need`} a look.`}</span>
        <${Icon} name="chevronRight" size="s" />
      </button>`}
      ${bridge.hasNative() && html`<p class="small muted section"><${Icon} name="verified" size="s" /> ${nVerified} of ${ids.length} recipes this week checked against their source page.</p>`}
    </div>
  </div>`;
}

function MealRow({ plan, ws, item, dayIdx, onSwap, reuse }) {
  const s = app.state.settings;
  const r = app.db.get(item.recipeId);
  if (!r) return html`<div class="meal"><div class="meal__kind">${MEAL_LABEL[item.meal]}</div><p class="muted">No recipe matched your filters for this slot. Loosen a filter in Settings, then re-plan.</p></div>`;
  const fbk = app.state.feedback[r.id] || {};
  const left = item.leftoverFor ? findItem(plan, item.leftoverFor) : null;
  const leftoverServ = left ? Object.values(left.item.portions || {}).reduce((a, b) => a + b, 0) : 0;
  const who = item.eaters.length === 1 ? s.people.find((p) => p.id === item.eaters[0])?.name : null;
  const cooked = isCooked(ws, item.key);
  const kind = item.leftoverFrom ? `${MEAL_LABEL[item.meal]} (leftovers from last night)` : `${MEAL_LABEL[item.meal]}${who ? ` for ${who}` : ''}`;
  const open = () => navigate(`recipe/${r.id}`, { w: ws, k: item.key });
  const v = verification(r.id);
  return html`<div class=${`meal ${item.locked ? 'meal--locked' : ''}`}>
    <div class="meal__kind"><${Icon} name=${MEAL_ICON[item.meal]} size="s" />${kind}${item.fav ? html` <span class="badge">Favorite</span>` : ''}${item.locked ? html` <span class="badge">Locked</span>` : ''}</div>
    <div class="meal__main" onClick=${open} role="link" tabindex="0" onKeyDown=${(e) => e.key === 'Enter' && open()}>
      <${Thumb} recipe=${r} />
      <div style="flex:1;min-width:0">
        <h3 class="meal__title">${r.title}</h3>
        <div class="meal__facts">
          <span>${r.cuisine}</span>${r.totalTime ? html`<span>${fmtMin(r.totalTime)}</span>` : ''}<${SourceBadge} recipe=${r} v=${v} />
          ${r.nutritionEstimated ? html`<span>Estimated macros</span>` : ''}
        </div>
        ${reuse && reuse.length ? html`<div class="usesup"><${Icon} name="leaf" size="s" /><span>${reuseText(reuse)}</span></div>` : ''}
      </div>
    </div>
    <${SplitBar} settings=${s} portions=${item.portions} leftover=${leftoverServ} recipe=${r} compact=${true} />
    <div class="meal__actions">
      <button class=${`iconbtn iconbtn--heart ${fbk.liked ? 'iconbtn--on' : ''}`} aria-pressed=${fbk.liked ? 'true' : 'false'} aria-label=${fbk.liked ? 'Liked' : 'Like'} onClick=${() => { const on = toggleLike(r.id); toast(on ? 'Saved to favorites. It will come back in future weeks.' : 'Removed from favorites'); }}><${Icon} name="heart" /></button>
      <button class="iconbtn" aria-label="Swap this meal" onClick=${() => onSwap({ key: item.key, title: r.title })}><${Icon} name="swap" /></button>
      ${!item.leftoverFrom && html`<button class=${`iconbtn ${item.locked ? 'iconbtn--on' : ''}`} aria-pressed=${item.locked ? 'true' : 'false'} aria-label=${item.locked ? 'Unlock' : 'Lock (keep when re-planning)'} onClick=${() => { toggleLock(ws, item.key); toast(item.locked ? 'Locked. Re-planning keeps this meal.' : 'Unlocked'); }}><${Icon} name=${item.locked ? 'lock' : 'unlock'} /></button>`}
      <span class="spacer"></span>
      <button class=${`btn btn--s ${cooked ? 'btn--ghost' : ''}`} onClick=${() => markCooked(ws, item.key, !cooked)} aria-pressed=${cooked ? 'true' : 'false'}><${Icon} name=${cooked ? 'cooked' : 'check'} size="s" />${cooked ? 'Eaten' : 'Mark eaten'}</button>
    </div>
  </div>`;
}

function SnackRow({ day, ws, dayIdx }) {
  const s = app.state.settings;
  const rows = s.people.map((p) => ({ p, sn: day.snacks?.[p.id] })).filter((x) => x.sn && SNACK_BY_ID.get(x.sn.id));
  if (!rows.length) return null;
  return html`<div class="meal">
    <div class="meal__kind"><${Icon} name="heart" size="s" />Snack (no cooking)</div>
    ${rows.map(({ p, sn }) => html`<div class="snack" style=${`--pc:${personColor(s, p.id)}`}>
      <span class="swatch"></span>
      <div class="snack__body"><div><b>${p.name}:</b> ${SNACK_BY_ID.get(sn.id).name}</div>
        <div class="small muted">${snackParts(sn).map((x) => x.text).join(' and ')}, ${fmtInt(sn.kcal)} kcal, ${fmtInt(sn.p)} g protein</div></div>
      <button class="iconbtn" aria-label=${`A different snack for ${p.name}`} onClick=${() => { const n = changeSnack(ws, dayIdx, p.id); if (n) toast(`${p.name}'s snack: ${SNACK_BY_ID.get(n.id)?.name}`); }}><${Icon} name="swap" /></button>
    </div>`)}
  </div>`;
}

function Addons({ day }) {
  const s = app.state.settings;
  const rows = s.people.map((p) => ({ p, list: day.boosters?.[p.id] || [] })).filter((x) => x.list.length);
  if (!rows.length) return null;
  const B = Object.fromEntries(app.boosters.map((b) => [b.id, b]));
  return html`<div class="addons">
    <div class="h3" style="margin-bottom:6px">Add-ons to close the gap</div>
    ${rows.map(({ p, list }) => html`<div class="addons__row" style=${`--pc:${personColor(s, p.id)}`}><span class="swatch"></span> <b>${p.name}:</b> ${list.map((b) => `${B[b.id]?.name}, ${b.servings === 1 ? B[b.id]?.serving : `${fmtQty(b.servings)} × ${B[b.id]?.serving}`}`).join('; ')}</div>`)}
  </div>`;
}

export function SwapSheet({ target, ws, onClose }) {
  const [result, setResult] = useState(null);
  useEffect(() => { setResult(null); }, [target && target.key]);
  if (!target) return null;
  const s = app.state.settings;
  const run = (mode) => {
    const res = decline(ws, target.key, mode);
    setResult(res);
  };
  const plan = planFor(ws);
  let body;
  if (!result) {
    body = html`<div class="stack">
      <h2 class="h2">Swap ${target.title}?</h2>
      <p class="muted small">You'll get the closest replacement for everyone's macros right away.</p>
      <div>
        <button class="option" onClick=${() => run('notNow')}><${Icon} name="clock" /><span><div class="option__t">Not this week</div><div class="option__s">It can come back in about a month.</div></span></button>
        <button class="option" onClick=${() => run('never')}><${Icon} name="ban" /><span><div class="option__t">Never suggest it</div><div class="option__s">It won't appear in any future plan. You can undo this in Favorites.</div></span></button>
        <button class="option" onClick=${() => run('browse')}><${Icon} name="search" /><span><div class="option__t">Just show me other options</div><div class="option__s">Swap now without marking it as disliked.</div></span></button>
      </div>
    </div>`;
  } else {
    const f = findItem(plan, result.itemKey);
    const dayIdx = f ? f.day : 0;
    const day = plan.days[dayIdx];
    const nr = app.db.get(f?.item.recipeId);
    body = html`<div class="stack">
      <h2 class="h2">Swapped in</h2>
      <div class="row" style="align-items:flex-start;gap:12px">
        <${Thumb} recipe=${nr} />
        <div><div class="h3">${nr?.title}</div><div class="small muted">${nr?.cuisine}${nr?.totalTime ? `, ${fmtMin(nr.totalTime)}` : ''}</div></div>
      </div>
      <div class="panel panel--soft small">
        ${s.people.map((p) => { const t = plannedTargets(s, p); const tot = day.totals[p.id]; return html`<div><b>${p.name}:</b> ${fmtInt(tot.kcal)} of ${fmtInt(t.kcal)} kcal, protein ${fmtInt(tot.p)} of ${fmtInt(t.p)} g, carbs ${fmtInt(tot.c)} of ${fmtInt(t.c)} g, fat ${fmtInt(tot.f)} of ${fmtInt(t.f)} g</div>`; })}
      </div>
      ${result.alternatives.length > 1 && html`<div>
        <div class="h3" style="margin:8px 0">Other close matches</div>
        <div class="list">
          ${result.alternatives.filter((id) => id !== f?.item.recipeId).slice(0, 5).map((id) => { const r = app.db.get(id); return html`<button class="item" onClick=${() => { choose(ws, result.itemKey, id); setResult({ ...result }); toast(`Switched to ${r.title}`); }}>
            <${Thumb} recipe=${r} /><span class="item__body"><span class="item__title">${r.title}</span><span class="item__sub" style="display:block">${r.cuisine}${r.totalTime ? `, ${fmtMin(r.totalTime)}` : ''}, ${fmtInt(r.kcal)} kcal and ${fmtInt(r.p)} g protein per serving</span></span>
          </button>`; })}
        </div></div>`}
      <div class="row"><button class="btn" onClick=${() => { undoSwap(); onClose(); toast('Swap undone'); }}><${Icon} name="undo" size="s" />Undo</button><span class="spacer"></span><button class="btn btn--primary" onClick=${onClose}>Done</button></div>
    </div>`;
  }
  return html`<${Sheet} open=${!!target} onClose=${onClose} label="Swap meal">${body}<//>`;
}
