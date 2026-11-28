import { lineString } from '@turf/helpers';
import simplify from '@turf/simplify';
import { firmsNearRoute } from './geo';
import { MAX_WAYPOINTS } from './gmaps';
import { computeDetours, fetchRoute, RoutingError } from './routing';
import type { Suggestion } from './search';
import { createStore, initialState, originFromGeoError, visibleNearby, type Store } from './state';
import './styles.css';
import type { Firm, LngLat } from './types';
import { navigateUrl, renderCard } from './ui/card';
import { fmtDuration, fmtKm, h, priorityBadge } from './ui/dom';
import { logout, showLock } from './ui/lock';
import { createMap } from './ui/map';
import { createRouteBar } from './ui/routebar';
import { createSheet } from './ui/sheet';

const SEARCH_KM = 50; // szukamy szerzej, filtr „km od trasy” zawęża w UI
const root = document.getElementById('app')!;

showLock(root, (firms) => buildApp(firms)).catch(() => {
  root.append(h('div', { class: 'lock' }, h('div', { class: 'lock-card' }, h('h1', {}, 'Brak połączenia'), h('p', { class: 'muted' }, 'Nie udało się pobrać danych. Sprawdź internet.'), h('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: () => location.reload() }, 'Spróbuj ponownie'))));
});

function geolocate(): Promise<LngLat> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('brak GPS'));
    navigator.geolocation.getCurrentPosition((p) => resolve([p.coords.longitude, p.coords.latitude]), reject, { enableHighAccuracy: false, timeout: 12000, maximumAge: 120000 });
  });
}

function buildApp(firms: Firm[]) {
  const store: Store = createStore(initialState(firms));
  let activeId: string | null = null;
  let corridor: LngLat[] | null = null;
  let routeSeq = 0;

  const mapEl = h('div', { class: 'map' });
  const sheet = createSheet(() => {});
  root.append(mapEl);
  const view = createMap(mapEl, (id) => openCard(id));

  const bar = createRouteBar(store, {
    onOrigin(s) {
      store.set({ origin: s === 'here' ? { label: 'Moja lokalizacja', lngLat: null, isHere: true } : { label: s.label, lngLat: s.lngLat, isHere: false } });
      if (store.get().destination) computeRoute();
    },
    onDestination(s: Suggestion) {
      store.set({ destination: s, selected: [] });
      computeRoute();
    },
    onRetry: () => computeRoute(),
    onFiltersChanged: () => { drawCorridor(); render(); },
    onSearchFocus: () => { if (sheet.getState() !== 'peek') sheet.setState('peek'); },
  });

  root.append(bar, sheet.el);

  async function computeRoute() {
    const s = store.get();
    if (!s.destination) return;
    const my = ++routeSeq;
    if (activeId && history.state?.ui === 'card') history.back();
    activeId = null;
    store.set({ status: 'loading', error: undefined });
    render();
    let from = s.origin.lngLat;
    if (s.origin.isHere) {
      try {
        from = await geolocate();
        if (my !== routeSeq) return;
        store.set({ origin: { label: 'Moja lokalizacja', lngLat: from, isHere: true } });
      } catch {
        if (my !== routeSeq) return;
        store.set({ origin: originFromGeoError(), status: 'error', error: 'Brak dostępu do lokalizacji — wpisz adres początkowy.' });
        render();
        return;
      }
    }
    if (!from) { store.set({ status: 'error', error: 'Wpisz adres początkowy.' }); render(); return; }
    const to = s.destination.lngLat;
    try {
      const route = await fetchRoute(from, to);
      if (my !== routeSeq) return;
      const simple = simplify(lineString(route.coords), { tolerance: 0.004, highQuality: false }).geometry.coordinates as LngLat[];
      corridor = simple;
      const nearby = firmsNearRoute(store.get().firms, simple, SEARCH_KM).filter((n) => n.firm.id !== s.destination?.firmId);
      store.set({ route, nearby, status: 'idle' });
      sheet.setState('half');
      view.fitRoute(route, sheet.visibleHeight());
      drawCorridor();
      render();
      const withDetours = await computeDetours(from, to, nearby);
      if (my !== routeSeq) return;
      store.set({ nearby: withDetours });
      render();
    } catch (e) {
      if (my !== routeSeq) return;
      store.set({ route: null, nearby: [], status: 'error', error: e instanceof RoutingError ? 'Nie udało się wyznaczyć trasy.' : 'Coś poszło nie tak.' });
      corridor = null;
      drawCorridor();
      render();
    }
  }

  function drawCorridor() {
    const s = store.get();
    view.ready.then(() => view.showRoute(s.route, corridor, s.maxKm));
  }

  // Przycisk „Wstecz” na Androidzie zamyka okno branż albo kartę firmy zamiast wychodzić z aplikacji.
  window.addEventListener('popstate', () => {
    const modal = document.querySelector('.modal');
    if (modal) { modal.remove(); return; }
    if (activeId) { activeId = null; render(); }
  });
  const closeCard = () => (history.state?.ui === 'card' ? history.back() : ((activeId = null), render()));

  function openCard(id: string) {
    if (!activeId) history.pushState({ ui: 'card' }, '');
    activeId = id;
    const f = store.get().firms.find((x) => x.id === id);
    if (sheet.getState() === 'peek') sheet.setState('half');
    if (f) view.flyTo(f.lngLat, sheet.visibleHeight());
    render();
    sheet.body.scrollTop = 0;
  }

  function toggleStop(id: string) {
    const sel = [...store.get().selected];
    const i = sel.indexOf(id);
    if (i >= 0) sel.splice(i, 1);
    else if (sel.length >= MAX_WAYPOINTS) { toast(`Google Maps przyjmie najwyżej ${MAX_WAYPOINTS} przystanków`); return; }
    else sel.push(id);
    store.set({ selected: sel });
    render();
  }

  function render() {
    const s = store.get();
    const visible = visibleNearby(s);
    const nearIds = new Set(visible.map((n) => n.firm.id));
    view.ready.then(() => {
      view.showFirms(s.firms, s.route ? nearIds : new Set(s.firms.map((f) => f.id)), s.selected, activeId);
      view.showEnds(s.route ? s.origin.lngLat : null, s.destination?.lngLat ?? null);
    });

    if (activeId) {
      const near = s.nearby.find((n) => n.firm.id === activeId);
      sheet.body.replaceChildren(renderCard(s, activeId, near, closeCard, () => toggleStop(activeId!)));
    } else if (s.status === 'loading') {
      sheet.body.replaceChildren(h('div', { class: 'sheet-head' }, h('div', { class: 'sheet-title' }, 'Wyznaczam trasę…'), h('div', { class: 'spinner' })));
    } else if (!s.route) {
      sheet.body.replaceChildren(
        h('div', { class: 'sheet-head' },
          h('div', { class: 'sheet-title' }, 'Dokąd jedziesz?'),
          h('div', { class: 'sheet-sub' }, `Wpisz cel, a pokażę firmy po drodze. W bazie: ${s.firms.length} firm.`)),
        logoutRow(),
      );
    } else {
      const rows = visible.map((n) => {
        const sel = s.selected.includes(n.firm.id);
        const km = n.detourKm != null ? (n.detourKm < 0.5 ? 'na trasie' : `+${fmtKm(n.detourKm)} km`) : `~${fmtKm(2 * n.distKm)} km`;
        return h('div', { class: `row ${sel ? 'is-selected' : ''}` },
          h('button', { class: 'row-main', type: 'button', onclick: () => openCard(n.firm.id) },
            priorityBadge(n.firm.priority),
            h('span', { class: 'row-text' }, h('span', { class: 'row-name' }, n.firm.name), h('span', { class: 'row-sub' }, [n.firm.types[0], n.firm.city].filter(Boolean).join(' · '))),
            h('span', { class: 'row-km' }, km),
          ),
          h('button', { class: `stop-btn ${sel ? 'on' : ''}`, type: 'button', 'aria-label': sel ? 'Usuń przystanek' : 'Dodaj przystanek', onclick: () => toggleStop(n.firm.id) }, sel ? '✓' : '+'),
        );
      });
      sheet.body.replaceChildren(
        h('div', { class: 'sheet-head' },
          h('div', { class: 'sheet-title' }, visible.length ? `${visible.length} ${plural(visible.length)} po drodze` : 'Brak firm przy trasie'),
          h('div', { class: 'sheet-sub' }, `Trasa ${fmtKm(s.route.distanceKm)} km · ${fmtDuration(s.route.durationMin)} · do ${s.maxKm} km od trasy`)),
        visible.length ? h('div', { class: 'list' }, ...rows) : h('p', { class: 'muted pad' }, 'Zwiększ odległość od trasy albo zmień filtry.'),
        logoutRow(),
      );
    }

    const nav = s.route && s.selected.length ? navigateUrl(s, s.selected) : null;
    sheet.footer.replaceChildren(...(nav ? [
      h('a', { class: 'btn btn-nav btn-block', href: nav, target: '_blank', rel: 'noopener' }, `➜ Nawiguj · ${s.selected.length} ${s.selected.length === 1 ? 'przystanek' : s.selected.length < 5 ? 'przystanki' : 'przystanków'}`),
      h('button', { class: 'link', type: 'button', onclick: () => { store.set({ selected: [] }); render(); } }, 'Wyczyść'),
    ] : []));
    sheet.el.classList.toggle('has-footer', !!nav);
  }

  function logoutRow() {
    return h('div', { class: 'logout' }, h('button', { class: 'link muted', type: 'button', onclick: () => confirm('Wylogować? Trzeba będzie ponownie wpisać hasło.') && logout() }, 'Wyloguj'));
  }

  render();
}

function plural(n: number): string {
  if (n === 1) return 'firma';
  const t = n % 100, o = n % 10;
  return o >= 2 && o <= 4 && (t < 12 || t > 14) ? 'firmy' : 'firm';
}

function toast(msg: string) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
