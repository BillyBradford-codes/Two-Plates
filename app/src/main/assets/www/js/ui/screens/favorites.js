import { html, useState } from '../../vendor/htm-preact.js';
import { app, setNever, verifyMany } from '../appstate.js';
import { Icon, toast } from '../components.js';
import { RecipeRow } from './discover.js';
import { navigate } from '../router.js';
import * as bridge from '../bridge.js';

export function FavoritesScreen() {
  const [showNever, setShowNever] = useState(false);
  const fb = app.state.feedback;
  const liked = Object.entries(fb).filter(([id, x]) => x.liked && app.db.get(id)).map(([id, x]) => ({ r: app.db.get(id), x }))
    .sort((a, b) => (b.x.rating || 0) - (a.x.rating || 0) || (b.x.cookedCount || 0) - (a.x.cookedCount || 0) || a.r.title.localeCompare(b.r.title));
  const never = Object.entries(fb).filter(([id, x]) => x.never && app.db.get(id)).map(([id]) => app.db.get(id));
  const s = app.state.settings;
  return html`<div>
    <header class="topbar"><h1 class="topbar__title">Favorites</h1>
      ${bridge.hasNative() && liked.length > 0 && html`<button class="btn btn--s" onClick=${() => { verifyMany(liked.map((x) => x.r.id)); toast(`Checking ${liked.length} favorites against their source pages`); }}><${Icon} name="verified" size="s" />Check all</button>`}
    </header>
    <div class="screen">
      ${liked.length ? html`
        <p class="small muted">Up to ${s.favoritesPerWeek} favorite${s.favoritesPerWeek === 1 ? '' : 's'} come back each week, after resting ${s.favoriteCooldownWeeks} week${s.favoriteCooldownWeeks === 1 ? '' : 's'}. Change this in Settings.</p>
        <div class="list">${liked.map(({ r }) => html`<${RecipeRow} key=${r.id} r=${r} />`)}</div>`
      : html`<div class="empty stack"><h2 class="h2">No favorites yet</h2><p class="muted prose">Tap the heart on any meal you enjoyed. Favorites come back in future weeks, and similar dishes get suggested more often.</p><button class="btn" onClick=${() => navigate('recipes')}><${Icon} name="search" size="s" />Browse recipes</button></div>`}
      ${never.length > 0 && html`<div class="section">
        <button class="btn btn--block" onClick=${() => setShowNever(!showNever)} aria-expanded=${showNever}>${showNever ? 'Hide' : 'Show'} recipes you never want (${never.length})</button>
        ${showNever && html`<div class="list" style="margin-top:10px">${never.map((r) => html`<div class="item"><span class="item__body"><span class="item__title">${r.title}</span></span><button class="btn btn--s" onClick=${() => { setNever(r.id, false); toast('It can be suggested again'); }}>Allow again</button></div>`)}</div>`}
      </div>`}
    </div>
  </div>`;
}
