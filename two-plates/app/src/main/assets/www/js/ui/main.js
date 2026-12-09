import { html, render, useState, useEffect } from '../vendor/htm-preact.js';
import { app, boot, subscribe } from './appstate.js';
import { parseHash, navigate, installBackHandler } from './router.js';
import { Icon, ToastHost, fmtInt } from './components.js';
import { PlanScreen } from './screens/plan.js';
import { RecipeScreen } from './screens/recipe.js';
import { GroceriesScreen } from './screens/groceries.js';
import { DiscoverScreen } from './screens/discover.js';
import { FavoritesScreen } from './screens/favorites.js';
import { SettingsScreen } from './screens/settings.js';
import { SetupScreen } from './screens/setup.js';

const TABS = [
  ['plan', 'Plan', 'plan'],
  ['groceries', 'Groceries', 'groceries'],
  ['recipes', 'Recipes', 'search'],
  ['favorites', 'Favorites', 'heart'],
  ['settings', 'Settings', 'settings'],
];

function useRoute() {
  const [route, setRoute] = useState(parseHash());
  useEffect(() => {
    const on = () => { setRoute(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

function useStore() {
  const [, setN] = useState(0);
  useEffect(() => subscribe(() => setN((n) => n + 1)), []);
}

function Loading() {
  return html`<div class="loading"><div>
    <div class="plates" aria-hidden="true"><i></i><i></i></div>
    <p class="h3">Loading recipes</p>
    <p class="small muted">Getting about 13,000 recipes ready</p>
  </div></div>`;
}

function Root() {
  useStore();
  const route = useRoute();
  if (app.error) return html`<div class="loading"><div class="stack"><p class="h3">The recipe library didn't load</p><p class="small muted">${app.error}</p><button class="btn" onClick=${() => location.reload()}>Try again</button></div></div>`;
  if (!app.ready) return html`<${Loading} />`;
  if (!app.state.setupDone && route.parts[0] !== 'setup') { navigate('setup'); return html`<${Loading} />`; }
  const [head, arg] = route.parts;
  let screen;
  switch (head) {
    case 'setup': screen = html`<${SetupScreen} />`; break;
    case 'recipe': screen = html`<${RecipeScreen} id=${arg} query=${route.query} key=${arg} />`; break;
    case 'groceries': screen = html`<${GroceriesScreen} query=${route.query} />`; break;
    case 'recipes': screen = html`<${DiscoverScreen} query=${route.query} />`; break;
    case 'favorites': screen = html`<${FavoritesScreen} />`; break;
    case 'settings': screen = html`<${SettingsScreen} query=${route.query} />`; break;
    default: screen = html`<${PlanScreen} query=${route.query} />`;
  }
  const showNav = head !== 'setup';
  const active = head === 'recipe' ? null : head || 'plan';
  return html`<div class="app">
    <main>${screen}</main>
    ${showNav && html`<nav class="nav" aria-label="Main"><div class="nav__inner">
      ${TABS.map(([path, label, icon]) => html`<a class="nav__item" href=${`#/${path}`} aria-current=${active === path ? 'page' : undefined}><${Icon} name=${icon} /><span>${label}</span></a>`)}
    </div></nav>`}
    <${ToastHost} />
  </div>`;
}

installBackHandler();
window.__onSharedUrl = (url) => navigate('recipes', { import: url, t: Date.now() });
render(html`<${Root} />`, document.getElementById('app'));
boot();
