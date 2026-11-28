import { WrongPasswordError, decryptJson, type EncPayload } from '../crypto';
import type { Firm } from '../types';
import { h } from './dom';

const KEY = 'spolex-haslo';

async function loadPayload(): Promise<EncPayload> {
  const res = await fetch('./data.enc.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('Brak danych');
  return res.json();
}

export function logout() {
  localStorage.removeItem(KEY);
  location.reload();
}

export async function showLock(root: HTMLElement, onUnlock: (firms: Firm[]) => void) {
  const payload = await loadPayload();
  const saved = localStorage.getItem(KEY);
  if (saved) {
    let firms: Firm[] | null = null;
    try {
      firms = await decryptJson<Firm[]>(payload, saved);
    } catch {
      localStorage.removeItem(KEY);
    }
    if (firms) { onUnlock(firms); return; }
  }
  const input = h('input', { type: 'password', class: 'lock-input', placeholder: 'Hasło', autocomplete: 'current-password', autocapitalize: 'none', spellcheck: 'false' });
  const msg = h('div', { class: 'lock-msg', role: 'alert' });
  const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Odblokuj');
  const form = h('form', { class: 'lock-card' },
    h('div', { class: 'lock-logo' }, logoSvg()),
    h('h1', {}, 'Trasy klientów'),
    h('p', { class: 'muted' }, 'Wpisz hasło, aby zobaczyć firmy na mapie.'),
    input, msg, btn,
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = input.value.trim();
    if (!pw) return;
    btn.disabled = true;
    btn.textContent = 'Sprawdzam…';
    msg.textContent = '';
    try {
      const firms = await decryptJson<Firm[]>(payload, pw);
      localStorage.setItem(KEY, pw);
      wrap.remove();
      setTimeout(() => onUnlock(firms));
    } catch (err) {
      msg.textContent = err instanceof WrongPasswordError ? 'Nieprawidłowe hasło' : 'Nie udało się otworzyć danych';
      btn.disabled = false;
      btn.textContent = 'Odblokuj';
      input.select();
    }
  });
  const wrap = h('div', { class: 'lock' }, form);
  root.append(wrap);
  input.focus();
}

export function logoSvg(): SVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.innerHTML =
    '<path d="M10 38 C 18 30, 14 22, 24 18 S 36 10, 38 8" fill="none" stroke="#1a73e8" stroke-width="4" stroke-linecap="round"/>' +
    '<circle cx="10" cy="38" r="5" fill="#111"/><circle cx="38" cy="8" r="5" fill="#111"/><circle cx="24" cy="18" r="4" fill="#2f9e6b" stroke="#fff" stroke-width="2"/>';
  return svg;
}
