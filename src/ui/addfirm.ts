import { makeOwnFirm } from '../local';
import { searchPlaces } from '../search';
import type { Firm, LngLat } from '../types';
import { h } from './dom';

export interface AddFirmOptions {
  types: string[];
  geolocate(): Promise<LngLat>;
  onSave(f: Firm): void;
}

/** Okno dodawania firmy spoza bazy (zapis tylko na tym telefonie). */
export function openAddFirm(o: AddFirmOptions) {
  const chosenTypes = new Set<string>();
  let priority: Firm['priority'] = 'B';
  let place: { label: string; lngLat: LngLat } | null = null;

  const name = h('input', { class: 'f-input', placeholder: 'Nazwa firmy', autocomplete: 'off' });
  const phone = h('input', { class: 'f-input', placeholder: 'Telefon sekretariatu (opcjonalnie)', inputmode: 'tel', autocomplete: 'off' });
  const person = h('input', { class: 'f-input', placeholder: 'Osoba kontaktowa (opcjonalnie)', autocomplete: 'off' });
  const note = h('textarea', { class: 'f-input f-area', placeholder: 'Notatka (opcjonalnie)', rows: 2 });

  // --- branże ---
  const typeBox = h('div', { class: 'f-chips' });
  const allTypes = [...o.types];
  const renderTypes = () => typeBox.replaceChildren(...allTypes.map((t) => {
    const b = h('button', { class: `chip ${chosenTypes.has(t) ? 'on' : ''}`, type: 'button' }, t);
    b.addEventListener('click', () => { chosenTypes.has(t) ? chosenTypes.delete(t) : chosenTypes.add(t); renderTypes(); validate(); });
    return b;
  }));
  const newType = h('input', { class: 'f-input', placeholder: 'Nowa kategoria, np. Mrożonki', autocomplete: 'off' });
  const addType = () => {
    const t = newType.value.trim();
    if (!t) return;
    const label = t.charAt(0).toUpperCase() + t.slice(1);
    if (!allTypes.some((x) => x.toLowerCase() === label.toLowerCase())) allTypes.push(label);
    chosenTypes.add(allTypes.find((x) => x.toLowerCase() === label.toLowerCase())!);
    newType.value = '';
    renderTypes();
    validate();
  };
  newType.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addType(); } });
  renderTypes();

  // --- priorytet ---
  const prioBox = h('div', { class: 'seg' });
  const renderPrio = () => prioBox.replaceChildren(...(['A', 'B', 'C'] as const).map((p) =>
    h('button', { class: `seg-btn prio-${p} ${priority === p ? 'on' : ''}`, type: 'button', onclick: () => { priority = p; renderPrio(); } }, p)));
  renderPrio();

  // --- lokalizacja ---
  const placeLabel = h('div', { class: 'f-place muted' }, 'Nie wybrano lokalizacji');
  const placeInput = h('input', { class: 'f-input', placeholder: 'Adres lub miejscowość', autocomplete: 'off' });
  const placeList = h('div', { class: 'f-suggest' });
  let seq = 0;
  placeInput.addEventListener('input', async () => {
    const my = ++seq;
    const q = placeInput.value.trim();
    if (q.length < 3) { placeList.replaceChildren(); return; }
    const res = await searchPlaces(q);
    if (my !== seq) return;
    placeList.replaceChildren(...res.map((r) => h('button', { class: 'suggest-row', type: 'button', onclick: () => setPlace(r.label + (r.sub ? ` (${r.sub})` : ''), r.lngLat) },
      h('span', { class: 'suggest-text' }, h('span', { class: 'suggest-label' }, r.label), r.sub ? h('span', { class: 'suggest-sub' }, r.sub) : null))));
  });
  const gpsBtn = h('button', { class: 'btn btn-ghost btn-block', type: 'button' }, '📍 Jestem przy tej firmie (GPS)');
  gpsBtn.addEventListener('click', async () => {
    gpsBtn.textContent = 'Ustalam położenie…';
    try { setPlace('Moja obecna lokalizacja', await o.geolocate()); } catch { placeLabel.textContent = 'Brak dostępu do lokalizacji — wpisz adres.'; }
    gpsBtn.textContent = '📍 Jestem przy tej firmie (GPS)';
  });
  function setPlace(label: string, lngLat: LngLat) {
    place = { label, lngLat };
    placeLabel.textContent = `✓ ${label}`;
    placeLabel.classList.remove('muted');
    placeList.replaceChildren();
    placeInput.value = '';
    validate();
  }

  const save = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, 'Zapisz firmę');
  const hint = h('div', { class: 'f-hint muted' });
  function validate() {
    const missing = [!name.value.trim() && 'nazwa', !chosenTypes.size && 'kategoria', !place && 'lokalizacja'].filter(Boolean);
    save.disabled = missing.length > 0;
    hint.textContent = missing.length ? `Uzupełnij: ${missing.join(', ')}` : 'Firma zostanie zapisana tylko na tym telefonie.';
  }
  name.addEventListener('input', validate);
  validate();

  const close = () => (history.state?.ui === 'modal' ? history.back() : modal.remove());
  save.addEventListener('click', () => {
    if (!place) return;
    const city = place.label.replace(/\s*\(.*\)$/, '');
    o.onSave(makeOwnFirm({ name: name.value, types: [...chosenTypes], priority, city, lngLat: place.lngLat, phone: phone.value, person: person.value, note: note.value }));
    close();
  });

  const modal = h('div', { class: 'modal', onclick: (e: Event) => e.target === modal && close() },
    h('div', { class: 'modal-card tall' },
      h('div', { class: 'modal-title' }, 'Dodaj firmę'),
      h('div', { class: 'f-scroll' },
        h('label', { class: 'f-label' }, 'Nazwa'), name,
        h('label', { class: 'f-label' }, 'Przetwórstwo'), typeBox,
        h('div', { class: 'f-row' }, newType, h('button', { class: 'btn btn-ghost', type: 'button', onclick: addType }, 'Dodaj')),
        h('label', { class: 'f-label' }, 'Priorytet'), prioBox,
        h('label', { class: 'f-label' }, 'Lokalizacja'), placeLabel, gpsBtn, placeInput, placeList,
        h('label', { class: 'f-label' }, 'Kontakt'), phone, person, note,
      ),
      hint,
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: close }, 'Anuluj'),
        save,
      ),
    ));
  history.pushState({ ui: 'modal' }, '');
  document.body.append(modal);
  name.focus();
}
