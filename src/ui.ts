import type { PinnedMessage } from './pins.ts';
import sidebarCss from './sidebar.css';
import messageCss from './message.css';


export const ownedSelector = '[data-convopin-sidebar], [data-convopin-message]';

function sheet(css: string) {
  const styles = new CSSStyleSheet();
  styles.replaceSync(css);
  return styles;
}

const paths = {
  pin: 'M15 4l5 5-3 1-3 3v3l-2 2-6-6 2-2h3l3-3 1-3zM9 15l-5 5',

  jump: 'M6 18 18 6M8 6h10v10',
  chevron: 'm6 9 6 6 6-6',
  remove: 'M6 6l12 12M18 6 6 18',
};

function icon(kind: keyof typeof paths) {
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
  path.setAttribute('d', paths[kind]);
  svg.append(path);
  return svg;
}

function button(label: string, kind: keyof typeof paths) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'icon';
  el.append(icon(kind));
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
  const toggle = button('Open pinned messages', 'pin');
  toggle.classList.add('toggle');

  toggle.setAttribute('aria-controls', 'convopin-panel');
  const panel = document.createElement('aside');
  panel.id = 'convopin-panel';
  panel.className = 'panel';
  panel.inert = true;
  panel.setAttribute('aria-labelledby', 'convopin-title');
  const title = document.createElement('h2');
  title.id = 'convopin-title';
  title.textContent = 'Pinned messages';
  const header = document.createElement('header');
  const count = document.createElement('span');
  count.className = 'count';
  title.append(count);
  header.append(title);
  const list = document.createElement('ul');
  const empty = document.createElement('p');
  empty.className = 'empty';
  empty.textContent = 'No pinned messages yet.';
  const status = document.createElement('p');
  status.className = 'status';
  status.setAttribute('role', 'status');
  const content = document.createElement('div');
  content.className = 'panel-content';
  content.append(header, list, empty);
  panel.append(content);
  shadow.append(toggle, panel, status);
  document.body.append(host);

  let open = false;
  let shownPins: readonly PinnedMessage[] | undefined;
  let selected: string | undefined;
  let rows: { pin: PinnedMessage; jump: HTMLButtonElement; role: HTMLElement; expandable: boolean;
    reader: HTMLButtonElement; readerLabel: Text; body: HTMLElement }[] = [];

  function updateReader() {
    for (const { pin, expandable, reader, readerLabel, body } of rows) {
      const expanded = expandable && pin.id === selected;
      if (reader.getAttribute('aria-expanded') !== String(expanded)) {
        reader.setAttribute('aria-expanded', String(expanded));
        readerLabel.data = expanded ? 'Show less' : 'Show more';
      }
      const text = (expanded || !expandable ? pin.text : undefined) || pin.preview;
      if (body.textContent !== text) body.textContent = text;
    }
  }
  toggle.addEventListener('click', () => onExpand(!open));
  shadow.addEventListener('keydown', event => {
    if ((event as KeyboardEvent).key !== 'Escape' || !open) return;
    event.stopPropagation();
    onExpand(false);
    toggle.focus();
  });
  return {
    host,
    get isOpen() { return open; },
    status(text: string) { if (status.textContent !== text) status.textContent = text; },
    expanded(value: boolean) {
      if (!value && panel.contains(shadow.activeElement)) toggle.focus();
      open = value;
      if (!open) selected = undefined;
      updateReader();
      panel.inert = !value;
      host.toggleAttribute('data-expanded', value);
      toggle.setAttribute('aria-expanded', String(value));
      toggle.title = value ? 'Close pinned messages' : 'Open pinned messages';
      toggle.setAttribute('aria-label', toggle.title);
    },
    render(pins: readonly PinnedMessage[], available: (pin: PinnedMessage) => boolean,
      canSearch: boolean, searching: string | undefined) {
      if (shownPins !== pins) {
        shownPins = pins;
        const focused = shadow.activeElement?.closest('li');
        const scroll = list.scrollTop;
        const items = document.createDocumentFragment();
        if (!pins.some(pin => pin.id === selected)) selected = undefined;
        count.textContent = ` · ${pins.length}`;
        rows = pins.map((pin, index) => {
          const item = document.createElement('li');
          const top = document.createElement('div');
          top.className = 'row-header';
          const reader = document.createElement('button');
          reader.type = 'button';
          reader.className = 'reader';
          const expandable = !!pin.text && pin.text.replace(/\s+/g, ' ').trim() !== pin.preview;
          reader.hidden = !expandable;
          const readerLabel = document.createTextNode('Show more');
          reader.append(readerLabel, icon('chevron'));
          const body = document.createElement('p');
          body.className = 'message-body';
          body.id = `convopin-body-${index}`;
          reader.setAttribute('aria-controls', body.id);
          reader.addEventListener('click', () => {
            selected = selected === pin.id ? undefined : pin.id;
            updateReader();
            if (!selected) reader.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
          });
          const jump = button(`Scroll to message: ${pin.preview}`, 'jump');
          jump.classList.add('jump');
          const spinner = document.createElement('span');
          spinner.className = 'spinner';
          spinner.setAttribute('aria-hidden', 'true');
          jump.append(spinner);
          const role = document.createElement('span');
          role.className = 'role';

          jump.addEventListener('click', () => onJump(pin));
          const remove = button(`Unpin: ${pin.preview}`, 'remove');
          remove.classList.add('remove');
          remove.addEventListener('click', () => onRemove(pin));
          top.append(role, jump, remove);
          item.append(top, body, reader);
          items.append(item);
          return { pin, jump, role, reader, readerLabel, body, expandable };
        });
        list.replaceChildren(items);
        list.scrollTop = scroll;
        empty.hidden = pins.length > 0;
        list.hidden = pins.length === 0;
        if (focused) toggle.focus({ preventScroll: true });
        updateReader();
      }
      for (const { pin, jump, role } of rows) {
        const inView = available(pin);
        const busy = searching === pin.id;
        jump.disabled = !busy && !inView && (!canSearch || !pin.messageId.startsWith('native:'));
        jump.toggleAttribute('data-searching', busy);
        const action = busy ? 'Cancel search' : inView ? 'Scroll to message' : 'Find message in conversation';
        const name = `${action}: ${pin.preview}`;
        if (jump.title !== name) {
          jump.title = name;
          jump.setAttribute('aria-label', name);
        }
        const state = busy ? ' · Searching…' : inView ? '' : ' · Not in view';
        const label = `${pin.role === 'user' ? 'You' : 'Assistant'}${state}`;
        if (role.textContent !== label) role.textContent = label;
      }
    },
  };
}
