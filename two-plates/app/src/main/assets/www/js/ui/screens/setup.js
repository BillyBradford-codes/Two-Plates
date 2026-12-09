import { html, useState } from '../../vendor/htm-preact.js';
import { app, updateSettings, save, notify, generate, thisWeek } from '../appstate.js';
import { Icon, Seg, toast, fmtInt } from '../components.js';
import { STORES } from '../../core/perishables.js';
import { PersonEditor, MealsEditor, FoodRulesEditor } from './settings.js';
import { navigate } from '../router.js';

export function SetupScreen() {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const s = app.state.settings;
  const set = (fn) => updateSettings(fn, { rebalancePlans: false });
  const finish = () => {
    setBusy(true);
    app.state.setupDone = true;
    save();
    setTimeout(async () => { await generate(thisWeek()); setBusy(false); navigate('plan'); toast('Your first week is planned'); }, 30);
  };
  const steps = [
    html`<div class="stack">
      <h1 class="h1">Who's eating?</h1>
      <p class="muted prose">Enter each person's daily targets. Dinners are shared, and each of you gets a portion sized to your own numbers.</p>
      ${s.people.map((p, i) => html`<${PersonEditor} key=${p.id} person=${p} idx=${i} onChange=${(np) => set((x) => { x.people[i] = np; })} />`)}
    </div>`,
    html`<div class="stack">
      <h1 class="h1">Which meals should we plan?</h1>
      <p class="muted prose">Planned meals cover your whole day's targets. Small add-ons like Greek yogurt or rice fill any gap.</p>
      <${MealsEditor} s=${s} set=${set} />
    </div>`,
    html`<div class="stack">
      <h1 class="h1">Anything to avoid?</h1>
      <${FoodRulesEditor} s=${s} set=${set} />
    </div>`,
    html`<div class="stack">
      <h1 class="h1">Where do you shop?</h1>
      <p class="muted prose">Fresh food gets planned around this store's package sizes, so a clamshell of spinach or a bunch of cilantro is used up across the week instead of wilting in the fridge.</p>
      <${Seg} label="Store" value=${s.groceries.store} options=${STORES.map((x) => [x.id, x.name])} onChange=${(v) => set((x) => { x.groceries.store = v; })} />
      <p class="small muted">${s.groceries.store === 'bj' ? "BJ's packs are big, so expect meals built around the same ingredients and more use of the freezer." : 'You can add a second weekly shopping trip or turn off the freezer later in Settings.'}</p>
    </div>`,
  ];
  return html`<div class="setup">
    <div class="steps-dots" aria-hidden="true">${steps.map((_, i) => html`<i class=${i <= step ? 'on' : ''}></i>`)}</div>
    ${step === 0 && html`<p class="small muted" style="margin-top:-6px">${fmtInt(app.db.list.length)} real recipes, each linked to the page it was published on.</p>`}
    ${steps[step]}
    <div class="row section">
      ${step > 0 && html`<button class="btn" onClick=${() => setStep(step - 1)}>Back</button>`}
      <span class="spacer"></span>
      ${step < steps.length - 1 ? html`<button class="btn btn--primary" onClick=${() => setStep(step + 1)}>Next</button>`
        : html`<button class="btn btn--primary" disabled=${busy} onClick=${finish}>${busy ? html`<${Icon} name="swap" cls="spin" />Planning…` : html`<${Icon} name="chef" />Plan our first week`}</button>`}
    </div>
  </div>`;
}
