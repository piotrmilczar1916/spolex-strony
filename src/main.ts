import { lineString } from '@turf/helpers';
import simplify from '@turf/simplify';
import { firmsNearRoute } from './geo';
import { MAX_WAYPOINTS, googleMapsUrl } from './gmaps';
import { applyOverrides, deleteOwnFirm, loadOverrides, loadOwnFirms, saveOwnFirm, setOverride } from './local';
import { computeDetours, fetchRoute, fetchRouteVia, RoutingError } from './routing';
import type { Suggestion } from './search';
import { createStore, initialState, originFromGeoError, visibleNearby, type AppState, type Store } from './state';
import './styles.css';
import type { Firm, LngLat, Route } from './types';
import { openAddFirm } from './ui/addfirm';
import { firmPoint, navigateUrl, orderedStops, priorityColor, renderCard } from './ui/card';
import { fmtDuration, fmtKm, h } from './ui/dom';
import { logout, showLock } from './ui/lock';
import { createMap, type FirmPin } from './ui/map';
import { allTypes, createRouteBar } from './ui/routebar';
import { createSheet } from './ui/sheet';

const SEARCH_KM = 50; // szukamy szerzej, filtr „km od trasy” zawęża w UI
const SAT_KEY = 'spolex-satelita';
const root = document.getElementById('app')!;

showLock(root, (firms) => buildApp(firms)).catch(() => {
  root.append(h('div', { class: 'lock' }, h('div', { class: 'lock-card' }, h('h1', {}, 'Brak połączenia'), h('p', { class: 'muted' }, 'Nie udało się pobrać danych. Sprawdź internet.'), h('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: () => location.reload() }, 'Spróbuj ponownie'))));
});

function geolocate(): Promise<LngLat> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('brak GPS'));
    navigator.geolocation.getCurrentPosition((p) => resolve([p.coords.longitude, p.coords.latitude]), reject, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}

/** Firmy z bazy + dodane na telefonie, z poprawionymi lokalizacjami. */
function allFirms(base: Firm[]): Firm[] {
  return applyOverrides([...base, ...loadOwnFirms()], loadOverrides());
}

function buildApp(baseFirms: Firm[]) {
  const store: Store = createStore(initialState(allFirms(baseFirms)));
  let activeId: string | null = null;
  let summary: { route: Route | null; loading: boolean; error?: string } | null = null;
  let corridor: LngLat[] | null = null;
  let routeSeq = 0;
  let satellite = localStorage.getItem(SAT_KEY) === '1';

  const mapEl = h('div', { class: 'map' });
  const sheet = createSheet(() => {});
  root.append(mapEl);
  const view = createMap(mapEl, (id) => openCard(id));
  view.setSatellite(satellite);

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

  const satBtn = h('button', { class: `map-btn ${satellite ? 'on' : ''}`, type: 'button', 'aria-label': 'Widok satelitarny' }, satellite ? 'Mapa' : 'Satelita');
  satBtn.addEventListener('click', () => {
    satellite = !satellite;
    localStorage.setItem(SAT_KEY, satellite ? '1' : '0');
    view.setSatellite(satellite);
    satBtn.textContent = satellite ? 'Mapa' : 'Satelita';
    satBtn.classList.toggle('on', satellite);
  });

  root.append(bar, satBtn, sheet.el);

  async function computeRoute() {
    const s = store.get();
    if (!s.destination) return;
    const my = ++routeSeq;
    if ((activeId || summary) && history.state?.ui) history.back();
    activeId = null;
    summary = null;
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

  /** Po zmianie listy firm (dodanie, usunięcie, poprawka lokalizacji) przelicz widok. */
  function reloadFirms() {
    store.set({ firms: allFirms(baseFirms) });
    if (store.get().route) computeRoute();
    else render();
  }

  // Przycisk „Wstecz” na Androidzie zamyka okna, kartę i podsumowanie zamiast wychodzić z aplikacji.
  window.addEventListener('popstate', () => {
    const modal = document.querySelector('.modal');
    if (modal) { modal.remove(); return; }
    if (summary) { summary = null; render(); return; }
    if (activeId) { activeId = null; render(); }
  });
  const goBack = () => (history.state?.ui ? history.back() : ((activeId = null), (summary = null), render()));

  function openCard(id: string) {
    if (!activeId && !summary) history.pushState({ ui: 'card' }, '');
    summary = null;
    activeId = id;
    const s = store.get();
    const f = s.firms.find((x) => x.id === id);
    if (sheet.getState() === 'peek') sheet.setState('half');
    if (f) view.flyTo(firmPoint(s, f), sheet.visibleHeight());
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

  function openSummary() {
    if (!activeId && !summary) history.pushState({ ui: 'summary' }, '');
    activeId = null;
    sheet.setState('full');
    loadSummary();
  }

  async function loadSummary() {
    const s = store.get();
    if (!s.route || !s.origin.lngLat || !s.destination) return;
    summary = { route: null, loading: true };
    render();
    const pts: LngLat[] = [s.origin.lngLat, ...orderedStops(s, s.selected).map((f) => firmPoint(s, f)), s.destination.lngLat];
    try {
      const r = await fetchRouteVia(pts);
      if (summary) summary = { route: r, loading: false };
    } catch {
      if (summary) summary = { route: null, loading: false, error: 'Nie udało się policzyć trasy z przystankami.' };
    }
    render();
  }

  function fixLocation(id: string) {
    const close = () => (history.state?.ui === 'modal' ? history.back() : modal.remove());
    const save = (ll: LngLat) => {
      const f = store.get().firms.find((x) => x.id === id);
      if (f?.own) saveOwnFirm({ ...f, lngLat: ll, approx: false, sites: [{ ...f.sites[0], lngLat: ll, approx: false }, ...f.sites.slice(1)] });
      else setOverride(id, ll);
      toast('Zapisano nową lokalizację firmy');
      reloadFirms();
    };
    const gps = h('button', { class: 'btn btn-primary btn-block', type: 'button' }, '📍 Jestem przy firmie — użyj GPS');
    gps.addEventListener('click', async () => {
      gps.textContent = 'Ustalam położenie…';
      try { const ll = await geolocate(); close(); save(ll); } catch { gps.textContent = 'Brak dostępu do lokalizacji'; }
    });
    const pick = h('button', { class: 'btn btn-ghost btn-block', type: 'button' }, '👆 Wskażę miejsce na mapie');
    pick.addEventListener('click', () => {
      close();
      sheet.setState('peek');
      toast('Stuknij w mapę tam, gdzie jest firma', 4000);
      view.pickPoint((ll) => save(ll));
    });
    const modal = h('div', { class: 'modal', onclick: (e: Event) => e.target === modal && close() },
      h('div', { class: 'modal-card' },
        h('div', { class: 'modal-title' }, 'Popraw lokalizację'),
        h('p', { class: 'muted' }, 'Nowe położenie zapisze się na tym telefonie.'),
        gps, pick,
        h('button', { class: 'link btn-block', type: 'button', onclick: close }, 'Anuluj'),
      ));
    history.pushState({ ui: 'modal' }, '');
    document.body.append(modal);
  }

  function deleteFirm(id: string) {
    const f = store.get().firms.find((x) => x.id === id);
    if (!f?.own || !confirm(`Usunąć „${f.name}”? Tej operacji nie da się cofnąć.`)) return;
    deleteOwnFirm(id);
    store.set({ selected: store.get().selected.filter((x) => x !== id) });
    goBack();
    reloadFirms();
  }

  function addFirm() {
    openAddFirm({
      types: allTypes(store.get().firms),
      geolocate,
      onSave(f) {
        saveOwnFirm(f);
        toast('Dodano firmę');
        reloadFirms();
      },
    });
  }

  function pins(s: AppState, visible: ReturnType<typeof visibleNearby>): FirmPin[] {
    const out: FirmPin[] = [];
    const prioOk = (f: Firm) => f.priority === '' || s.priorities.has(f.priority);
    const typeOk = (f: Firm) => s.types.size === 0 || f.types.some((t) => s.types.has(t));
    if (!s.route) {
      for (const f of s.firms) {
        const ok = prioOk(f) && typeOk(f);
        for (const site of f.sites) out.push({ id: f.id, lngLat: site.lngLat, color: priorityColor(f.priority), near: ok, plant: site.kind === 'zakład', selected: false, active: f.id === activeId, order: 0 });
      }
      return out;
    }
    const shown = new Set<string>();
    visible.forEach((n, i) => {
      shown.add(n.firm.id);
      out.push({ id: n.firm.id, lngLat: n.site.lngLat, color: priorityColor(n.firm.priority), near: true, plant: n.site.kind === 'zakład', selected: s.selected.includes(n.firm.id), active: n.firm.id === activeId, order: i + 1 });
    });
    for (const f of s.firms) {
      if (shown.has(f.id) || f.id === s.destination?.firmId) continue;
      for (const site of f.sites) out.push({ id: f.id, lngLat: site.lngLat, color: '', near: f.id === activeId, plant: site.kind === 'zakład', selected: false, active: f.id === activeId, order: 0 });
    }
    return out;
  }

  function render() {
    const s = store.get();
    const visible = visibleNearby(s);
    const orderOf = new Map(visible.map((n, i) => [n.firm.id, i + 1]));
    view.ready.then(() => {
      view.showFirms(pins(s, visible));
      view.showEnds(s.route ? s.origin.lngLat : null, s.destination?.lngLat ?? null, s.destination?.firmId);
    });

    if (summary) {
      sheet.body.replaceChildren(renderSummary(s));
    } else if (activeId) {
      const near = s.nearby.find((n) => n.firm.id === activeId);
      sheet.body.replaceChildren(renderCard(s, activeId, near, orderOf.get(activeId) ?? 0, {
        onBack: goBack,
        onToggleStop: () => toggleStop(activeId!),
        onFixLocation: () => fixLocation(activeId!),
        onDelete: () => deleteFirm(activeId!),
      }));
    } else if (s.status === 'loading') {
      sheet.body.replaceChildren(h('div', { class: 'sheet-head' }, h('div', { class: 'sheet-title' }, 'Wyznaczam trasę…'), h('div', { class: 'spinner' })));
    } else if (!s.route) {
      sheet.body.replaceChildren(
        h('div', { class: 'sheet-head' },
          h('div', { class: 'sheet-title' }, 'Dokąd jedziesz?'),
          h('div', { class: 'sheet-sub' }, `Wpisz cel, a pokażę firmy po drodze. W bazie: ${s.firms.length} firm.`)),
        addFirmRow(),
        logoutRow(),
      );
    } else {
      const destFirm = s.destination?.firmId ? s.firms.find((f) => f.id === s.destination!.firmId) : undefined;
      const rows = visible.map((n, i) => {
        const sel = s.selected.includes(n.firm.id);
        const km = n.detourKm != null ? (n.detourKm < 0.5 ? 'na trasie' : `+${fmtKm(n.detourKm)} km`) : `~${fmtKm(2 * n.distKm)} km`;
        const where = n.site.kind === 'zakład' ? `zakład: ${n.site.label.split(',')[0]}` : n.firm.city;
        return h('div', { class: `row ${sel ? 'is-selected' : ''}` },
          h('button', { class: 'row-main', type: 'button', onclick: () => openCard(n.firm.id) },
            h('span', { class: 'order-badge', style: { background: priorityColor(n.firm.priority) } }, String(i + 1)),
            h('span', { class: 'row-text' },
              h('span', { class: 'row-name' }, n.firm.name),
              h('span', { class: 'row-sub' }, [n.firm.priority || '★', n.firm.types[0], where].filter(Boolean).join(' · '))),
            h('span', { class: 'row-km' }, km),
          ),
          h('button', { class: `stop-btn ${sel ? 'on' : ''}`, type: 'button', 'aria-label': sel ? 'Usuń przystanek' : 'Dodaj przystanek', onclick: () => toggleStop(n.firm.id) }, sel ? '✓' : '+'),
        );
      });
      const seg = (mode: AppState['sortMode'], label: string) =>
        h('button', { class: `seg-btn ${s.sortMode === mode ? 'on' : ''}`, type: 'button', onclick: () => { store.set({ sortMode: mode }); render(); } }, label);
      sheet.body.replaceChildren(
        h('div', { class: 'sheet-head' },
          h('div', { class: 'sheet-title' }, visible.length ? `${visible.length} ${plural(visible.length)} po drodze` : 'Brak firm przy trasie'),
          h('div', { class: 'sheet-sub' }, `Trasa ${fmtKm(s.route.distanceKm)} km · ${fmtDuration(s.route.durationMin)} · do ${s.maxKm} km od trasy`),
          h('div', { class: 'seg seg-sort' }, seg('route', 'Po drodze od startu'), seg('detour', 'Najmniej nadkłada'))),
        ...(destFirm ? [h('button', { class: 'dest-row', type: 'button', onclick: () => openCard(destFirm.id) },
          h('span', { class: 'dest-dot' }), h('span', { class: 'row-text' }, h('span', { class: 'row-sub' }, 'Cel podróży'), h('span', { class: 'row-name' }, destFirm.name)), h('span', { class: 'chev' }, '›'))] : []),
        visible.length ? h('div', { class: 'list' }, ...rows) : h('p', { class: 'muted pad' }, 'Zwiększ odległość od trasy albo zmień filtry.'),
        addFirmRow(),
        logoutRow(),
      );
    }

    const k = s.selected.length;
    const showFooter = !!s.route && k > 0 && !summary;
    sheet.footer.replaceChildren(...(showFooter ? [
      h('button', { class: 'btn btn-nav btn-block', type: 'button', onclick: openSummary }, `Podsumowanie trasy (${k})`),
      h('button', { class: 'link', type: 'button', onclick: () => { store.set({ selected: [] }); render(); } }, 'Wyczyść'),
    ] : []));
    sheet.el.classList.toggle('has-footer', showFooter);
  }

  function renderSummary(s: AppState): HTMLElement {
    const stops = orderedStops(s, s.selected);
    const near = new Map(s.nearby.map((n) => [n.firm.id, n]));
    const r = summary?.route;
    const extraKm = r && s.route ? r.distanceKm - s.route.distanceKm : null;
    const extraMin = r && s.route ? r.durationMin - s.route.durationMin : null;
    const origin = s.origin.isHere ? 'here' : s.origin.lngLat;
    const nav = origin && s.destination ? googleMapsUrl(origin, s.destination.lngLat, stops.map((f) => firmPoint(s, f))) : null;
    const item = (dot: HTMLElement, title: string, sub: string, extra?: HTMLElement | null) =>
      h('div', { class: 'tl-item' }, dot, h('div', { class: 'tl-text' }, h('div', { class: 'tl-title' }, title), sub ? h('div', { class: 'tl-sub' }, sub) : null), extra ?? null);
    return h('div', { class: 'summary' },
      h('div', { class: 'card-top' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Wróć', onclick: goBack }, '‹'),
        h('div', { class: 'card-title' }, h('h2', {}, 'Podsumowanie trasy'))),
      h('div', { class: 'sum-stats' },
        summary?.loading ? h('div', { class: 'spinner' })
          : r ? [
              h('div', { class: 'stat' }, h('b', {}, `${fmtKm(r.distanceKm)} km`), h('span', {}, 'cała trasa')),
              h('div', { class: 'stat' }, h('b', {}, fmtDuration(r.durationMin)), h('span', {}, 'czas jazdy')),
              h('div', { class: 'stat' }, h('b', {}, extraKm != null ? `+${fmtKm(Math.max(0, extraKm))} km` : '—'), h('span', {}, extraMin != null ? `+${Math.max(0, extraMin)} min przez przystanki` : '')),
            ].reduce((frag, el) => (frag.append(el), frag), document.createDocumentFragment())
          : h('div', { class: 'muted' }, summary?.error ?? '')),
      h('div', { class: 'timeline' },
        item(h('span', { class: 'tl-dot start' }), 'Start', s.origin.isHere ? 'Moja lokalizacja' : s.origin.label),
        ...stops.map((f, i) => {
          const n = near.get(f.id);
          const sub = [n?.site.kind === 'zakład' ? `zakład: ${n.site.label}` : f.city, n?.detourKm != null ? `+${fmtKm(n.detourKm)} km` : ''].filter(Boolean).join(' · ');
          return item(h('span', { class: 'tl-dot', style: { background: priorityColor(f.priority) } }, String(i + 1)), f.name, sub,
            h('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Usuń przystanek', onclick: () => { toggleStop(f.id); store.get().selected.length ? loadSummary() : goBack(); } }, '×'));
        }),
        item(h('span', { class: 'tl-dot end' }), s.destination?.label ?? 'Cel', 'Cel podróży'),
      ),
      nav ? h('a', { class: 'btn btn-nav btn-block', href: nav, target: '_blank', rel: 'noopener' }, '➜ Otwórz w Google Maps') : null,
      h('button', { class: 'btn btn-ghost btn-block', type: 'button', onclick: goBack }, 'Zmień przystanki'),
    );
  }

  function addFirmRow() {
    return h('div', { class: 'add-row' }, h('button', { class: 'btn btn-ghost btn-block', type: 'button', onclick: addFirm }, '+ Dodaj firmę spoza bazy'));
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

function toast(msg: string, ms = 2600) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
