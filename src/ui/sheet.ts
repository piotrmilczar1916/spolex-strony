import { h } from './dom';

export type SheetState = 'peek' | 'half' | 'full';

export interface Sheet {
  el: HTMLElement;
  body: HTMLElement;
  footer: HTMLElement;
  setState(s: SheetState): void;
  getState(): SheetState;
  visibleHeight(): number;
}

/** Wysuwany od dołu panel z trzema położeniami; przeciągany za uchwyt/nagłówek. */
export function createSheet(onChange: () => void): Sheet {
  const handle = h('div', { class: 'sheet-handle' }, h('span'));
  const body = h('div', { class: 'sheet-body' });
  const footer = h('div', { class: 'sheet-footer' });
  const el = h('div', { class: 'sheet' }, handle, body, footer);
  let state: SheetState = 'peek';

  const heights = (): Record<SheetState, number> => {
    const vh = window.innerHeight;
    return { peek: 148, half: Math.round(vh * 0.5), full: vh - 132 };
  };
  const apply = (animate = true) => {
    el.style.transition = animate ? 'height .28s cubic-bezier(.2,.8,.2,1)' : 'none';
    el.style.height = `${heights()[state]}px`;
    el.dataset.state = state;
  };
  const setState = (s: SheetState) => { state = s; apply(); onChange(); };

  let startY = 0, startH = 0, dragging = false, moved = false;
  const down = (e: PointerEvent) => { dragging = true; moved = false; startY = e.clientY; startH = el.getBoundingClientRect().height; handle.setPointerCapture(e.pointerId); el.style.transition = 'none'; };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    const dy = startY - e.clientY;
    if (Math.abs(dy) > 4) moved = true;
    const hs = heights();
    el.style.height = `${Math.max(hs.peek - 40, Math.min(hs.full, startH + dy))}px`;
  };
  const up = () => {
    if (!dragging) return;
    dragging = false;
    if (!moved) { setState(state === 'peek' ? 'half' : state === 'half' ? 'full' : 'peek'); return; }
    const cur = el.getBoundingClientRect().height;
    const hs = heights();
    state = (Object.keys(hs) as SheetState[]).reduce((a, b) => (Math.abs(hs[b] - cur) < Math.abs(hs[a] - cur) ? b : a));
    apply();
    onChange();
  };
  handle.addEventListener('pointerdown', down);
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', up);
  window.addEventListener('resize', () => apply(false));
  apply(false);

  return { el, body, footer, setState, getState: () => state, visibleHeight: () => heights()[state] };
}
