import type { PinnedMessage } from './pins.ts';
import sidebarCss from './sidebar.css';
import messageCss from './message.css';


export const ownedSelector = '[data-convopin-sidebar], [data-convopin-message]';

function sheet(css: string) {
  const styles = new CSSStyleSheet();
  styles.replaceSync(css);
  return styles;
}

function icon(kind: 'pin' | 'remove') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.65');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('d', kind === 'pin'
    ? 'M15 4l5 5-3 1-3 3v3l-2 2-6-6 2-2h3l3-3 1-3zM9 15l-5 5'
    : 'M6 6l12 12M18 6 6 18');
  svg.append(path);
  return svg;
}

function button(label: string, kind?: 'pin' | 'remove') {
  const el = document.createElement('button');
  el.type = 'button';
  if (kind) {
    el.className = 'icon';
    el.append(icon(kind));
  }
  el.setAttribute('aria-label', label);
  el.title = label;
  return el;
}

export function messageButton(click: () => void) {
  const el = button('Pin message', 'pin');
  el.removeAttribute('class');
  el.setAttribute('data-convopin-message', '');
  el.addEventListener('click', event => { event.stopPropagation(); click(); });
  return el;
}

export function markPressed(el: HTMLButtonElement, pressed: boolean) {
  const value = String(pressed);
  if (el.getAttribute('aria-pressed') === value) return;
  el.setAttribute('aria-pressed', value);
  el.title = pressed ? 'Unpin message' : 'Pin message';
}

export function addMessageStyles() {
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet(messageCss)];
}

export function sidebar(onExpand: (open: boolean) => void, onJump: (pin: PinnedMessage) => void,
  onRemove: (pin: PinnedMessage) => void) {
  const host = document.createElement('div');
  host.setAttribute('data-convopin-sidebar', '');
  host.hidden = true;
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.adoptedStyleSheets = [sheet(sidebarCss)];
  const toggle = button('Pinned messages', 'pin');
  toggle.classList.add('toggle');
  toggle.setAttribute('aria-controls', 'convopin-panel');
  const panel = document.createElement('aside');
  panel.id = 'convopin-panel';
  panel.className = 'panel';
  panel.setAttribute('aria-labelledby', 'convopin-title');
  const title = document.createElement('h2');
  title.id = 'convopin-title';
  title.textContent = 'Pinned messages';
  const list = document.createElement('ul');
  const empty = document.createElement('p');
  empty.className = 'empty';
  empty.textContent = 'No pinned messages yet.';
  const status = document.createElement('p');
  status.className = 'status';
  status.setAttribute('role', 'status');
  panel.append(title, list, empty);
  shadow.append(toggle, panel, status);
  document.body.append(host);

  let open = false;
  let shownPins: readonly PinnedMessage[] | undefined;
  let rows: { pin: PinnedMessage; jump: HTMLButtonElement; role: HTMLElement }[] = [];
  toggle.addEventListener('click', () => onExpand(!open));
  shadow.addEventListener('keydown', event => {
    if ((event as KeyboardEvent).key !== 'Escape' || !open) return;
    event.stopPropagation();
    onExpand(false);
    toggle.focus();
  });
  return {
    host,
    status(text: string) { if (status.textContent !== text) status.textContent = text; },
    expanded(value: boolean) {
      if (!value && panel.contains(shadow.activeElement)) toggle.focus();
      open = value;
      panel.hidden = !value;
      host.toggleAttribute('data-expanded', value);
      toggle.setAttribute('aria-expanded', String(value));
    },
    render(pins: readonly PinnedMessage[], available: (pin: PinnedMessage) => boolean) {
      if (shownPins !== pins) {
        shownPins = pins;
        const focused = shadow.activeElement?.closest('li');
        const scroll = list.scrollTop;
        const items = document.createDocumentFragment();
        rows = pins.map(pin => {
          const item = document.createElement('li');
          const jump = button(pin.preview);
          jump.removeAttribute('aria-label');
          jump.className = 'jump';
          const role = document.createElement('span');
          role.className = 'role';
          const preview = document.createElement('span');
          preview.className = 'preview';
          preview.textContent = pin.preview;
          jump.append(role, preview);
          jump.addEventListener('click', () => onJump(pin));
          const remove = button(`Unpin: ${pin.preview}`, 'remove');
          remove.addEventListener('click', () => onRemove(pin));
          item.append(jump, remove);
          items.append(item);
          return { pin, jump, role };
        });
        list.replaceChildren(items);
        list.scrollTop = scroll;
        empty.hidden = pins.length > 0;
        list.hidden = pins.length === 0;
        if (focused) toggle.focus({ preventScroll: true });
      }
      for (const { pin, jump, role } of rows) {
        const missing = !available(pin);
        jump.disabled = missing;
        const label = `${pin.role === 'user' ? 'You' : 'Assistant'}${missing ? ' · Not in view' : ''}`;
        if (role.textContent !== label) role.textContent = label;
      }
    },
  };
}
