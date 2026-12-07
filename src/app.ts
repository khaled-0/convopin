import type { Adapter, HostMessage } from './adapter.ts';
import { createPinStore, indexMessages, messageIdentity, messageKey, type PinnedMessage, type Storage } from './pins.ts';
import { addMessageStyles, markPressed, messageButton, ownedSelector, sidebar } from './ui.ts';

type Message = HostMessage & NonNullable<ReturnType<typeof messageIdentity>>;
type Entry = { message: Message; button?: HTMLButtonElement };
const empty: PinnedMessage[] = [];
const messageText = (content: HTMLElement) => (content.innerText ?? content.textContent ?? '').trim();

export function start(adapter: Adapter, storage: Storage) {
  if (document.querySelector('[data-convopin-sidebar]')) return;
  const root = document.documentElement;
  const store = createPinStore(storage, adapter.platform);
  const entries = new Map<HTMLElement, Entry>();
  const dirty = new Set<HTMLElement>();
  const attemptedBackfills = new WeakSet<PinnedMessage>();

  let thread: HTMLElement | null = null;

  let conversation: string | undefined;
  let conversationVersion = 0;
  let pins = empty;
  let ready = false;
  let recheckThread = true;
  let canFingerprint = true;
  let oldMessages = new WeakMap<HTMLElement, string>();
  let frame = 0;
  let highlighted: HTMLElement | undefined;
  let highlightTimer = 0;
  let landing: AbortController | undefined;
  let search: { pin: PinnedMessage; host: HTMLElement; start: number; timer: number;
    lastChange: number; find: () => boolean } | undefined;
  let preferenceChanged = false;
  let preferenceWrite: Promise<void> = Promise.resolve();

  const view = sidebar(open => {
    preferenceChanged = true;
    if (!open) {
      stopSearch(true);
      landing?.abort();
    }
    view.expanded(open);
    preferenceWrite = preferenceWrite.then(() => store.setExpanded(open)).catch(() => {
      view.status('Could not save the sidebar preference.');
    });
  }, jump, pin => {
    if (search?.pin.id === pin.id) stopSearch(true);
    if (isCurrent(pin)) save(store.remove(pin.conversationId, pin.id), pin.conversationId);
  });
  addMessageStyles();
  view.expanded(false);
  void store.expanded().then(open => {
    if (!preferenceChanged) view.expanded(open);
  }).catch(() => view.status('Could not load the sidebar preference.'));

  function schedule() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }

  function add(node: Node) {
    if (!thread) return;
    const element = node.nodeType === 1 ? node as Element : node.parentElement;
    if (element?.closest(ownedSelector)) return;
    for (const candidate of adapter.candidates(node, thread)) dirty.add(candidate);
  }

  const observer = new MutationObserver(records => {
    let changed = false;
    for (const record of records) {
      if (record.type === 'childList') {
        const nodes = [...record.addedNodes, ...record.removedNodes];
        if (nodes.length && nodes.every(node => node.nodeType === 1 && (node as Element).matches(ownedSelector))) continue;
      }
      if (!thread || !thread.isConnected || adapter.threadChanged(thread, record)) recheckThread = true;
      if (record.type === 'characterData' && !canFingerprint && !view.isOpen) continue;
      changed = true;
      add(record.target);
      for (const node of record.addedNodes) add(node);
    }
    if (changed) {
      if (search && dirty.size) search.lastChange = performance.now();
      schedule();
    }
  });

  function watch(scope: HTMLElement | null) {
    observer.disconnect();
    observer.observe(scope ?? document.body, { childList: true, subtree: true, characterData: !!scope,
      attributes: true, attributeFilter: adapter.attributes });
    for (let ancestor = scope?.parentElement; ancestor && ancestor !== root; ancestor = ancestor.parentElement) {
      observer.observe(ancestor, { childList: true });
    }
    observer.observe(root, { childList: true, attributes: true, attributeFilter: ['class', 'data-theme'] });
  }

  function clearHighlight() {
    landing?.abort();
    landing = undefined;
    clearTimeout(highlightTimer);
    highlighted?.removeAttribute('data-convopin-highlight');
    highlighted = undefined;
  }

  function clearEntries() {
    for (const entry of entries.values()) entry.button?.remove();
    entries.clear();
    dirty.clear();
  }

  function readMessage(element: HTMLElement): Message | null {
    const host = adapter.message(element);
    if (!host || (!host.nativeId && !canFingerprint)) return null;
    const identity = messageIdentity(host.role, host.nativeId, host.nativeId ? '' : host.content.textContent ?? '');
    return identity && { ...host, ...identity };
  }


  const currentId = () => adapter.conversation(location.pathname);
  const isCurrent = (pin: PinnedMessage) => pin.conversationId === conversation && conversation === currentId();
  let targets = new Map<string, Message | null>();

  function refresh() {
    frame = 0;

    const next = currentId();
    if (next !== conversation) {
      stopSearch();
      oldMessages = new WeakMap();
      for (const { message } of entries.values()) oldMessages.set(message.element, messageKey(message));
      conversation = next;
      pins = empty;
      ready = false;
      view.status('');
      clearEntries();
      clearHighlight();
      recheckThread = true;
      conversationVersion++;
      if (next) void load(next, conversationVersion);
    }
    if (recheckThread || (thread && !thread.isConnected)) {
      recheckThread = false;
      const scope = next ? adapter.thread(document, next) : null;

      if (scope !== thread) {
        stopSearch();
        clearEntries();
        thread = scope;
        canFingerprint = thread ? adapter.fingerprintSafe(thread) : false;
        watch(thread);
        if (thread) add(thread);
      } else if (thread && entries.size === 0) {
        add(thread);
      }
    }
    view.host.hidden = !conversation;
    const theme = adapter.theme(root) ?? '';
    if (view.host.dataset.theme !== theme) view.host.dataset.theme = theme;
    for (const [element, entry] of entries) {
      if (!thread?.contains(element)) {
        entry.button?.remove();
        entries.delete(element);
      } else if (entry.button && !entry.button.isConnected) {
        dirty.add(element);
      }
    }
    for (const element of dirty) {
      if (!thread?.contains(element)) continue;
      const message = readMessage(element);
      const existing = entries.get(element);
      if (!message || oldMessages.get(element) === messageKey(message)) {
        existing?.button?.remove();
        entries.delete(element);
      } else if (existing) {
        existing.message = message;
      } else {
        entries.set(element, { message });
      }
    }
    dirty.clear();
    paint();
    search?.find();
  }

  function paint() {
    targets = indexMessages(Array.from(entries.values(), entry => entry.message));
    const pinned = new Set(pins.map(pin => pin.id));
    for (const [element, entry] of entries) {
      const { message } = entry;
      const id = messageKey(message);
      const actions = message.actions;
      if (!ready || !actions || !targets.get(id)) {
        entry.button?.remove();
        entry.button = undefined;
        continue;
      }
      entry.button ??= messageButton(() => toggle(element));
      markPressed(entry.button, pinned.has(id));
      if (entry.button.parentElement !== actions) actions.append(entry.button);
    }
    const canSearch = pins.some(pin => !targets.get(pin.id)) && !!thread && !!adapter.scrollHost(thread);
    view.render(pins, pin => Boolean(targets.get(pin.id)), canSearch, search?.pin.id);
    if (!conversation) return;
    const texts = new Map<string, string>();
    for (const pin of pins) {
      if (pin.text !== undefined || attemptedBackfills.has(pin)) continue;
      const message = targets.get(pin.id);
      // Wait for the message actions before taking a snapshot of a legacy pin.
      const text = message?.actions && messageText(message.content);
      if (!text) continue;
      attemptedBackfills.add(pin);
      texts.set(pin.id, text);
    }
    if (texts.size) save(store.fillText(conversation, texts), conversation);
  }

  async function load(id: string, version: number) {
    try {
      const saved = await store.list(id);
      if (version !== conversationVersion || id !== currentId()) return;
      pins = saved;
      ready = true;
      schedule();
    } catch {
      if (version === conversationVersion && id === currentId()) {
        view.status('Could not load pinned messages. Reload to try again.');
      }
    }
  }

  function save(change: Promise<PinnedMessage[]>, id: string) {
    void change.then(saved => {
      if (id !== conversation || id !== currentId()) return;
      pins = saved;
      view.status('');
      schedule();
    }).catch(() => {
      if (id === conversation) view.status('Could not save the change. Try again.');
    });
  }

  function toggle(element: HTMLElement) {
    if (!conversation || conversation !== currentId() || !thread?.contains(element)) return;
    const message = readMessage(element);
    if (!message || targets.get(messageKey(message))?.element !== element) return;
    save(store.toggle(conversation, { ...message, text: messageText(message.content) }), conversation);
  }

  function resolve(pin: PinnedMessage) {
    if (!isCurrent(pin)) return;
    const target = targets.get(pin.id)?.element;
    const message = target && thread?.contains(target) && readMessage(target);
    if (message && pin.id === messageKey(message)) return message;
  }

  function stopSearch(restore = false, status = '') {
    if (!search) return;
    const { pin, host, start, timer } = search;
    search = undefined;
    clearTimeout(timer);
    if (restore && isCurrent(pin) && host.isConnected) host.scrollTo({ top: start, behavior: 'instant' });
    view.status(status);
    schedule();
  }

  function jump(pin: PinnedMessage) {
    if (!isCurrent(pin)) return;
    landing?.abort();
    if (search) {
      const cancelled = search.pin.id === pin.id;
      stopSearch(true, cancelled ? 'Search cancelled.' : '');
      if (cancelled) return;
    }
    const message = resolve(pin);
    if (message) {
      reveal(message);
      return;
    }
    const host = thread && adapter.scrollHost(thread);
    if (!host || !pin.messageId.startsWith('native:')) {
      view.status('This message is not in view.');
      return;
    }
    const start = host.scrollTop;
    const limit = () => Math.max(0, host.scrollHeight - host.clientHeight);
    let direction = start <= limit() / 2 ? -1 : 1;
    let secondPass = false;
    let edgeSince: number | undefined;
    let edgeLimit: number | undefined;
    const deadline = performance.now() + 15_000;
    const active = { pin, host, start, timer: 0, lastChange: -Infinity, find };

    search = active;
    view.status('Searching this conversation…');
    schedule();
    active.timer = window.setTimeout(step, 90);

    function find() {
      const found = resolve(pin);
      if (!found) return false;
      stopSearch();
      reveal(found);
      settleLanding(pin, active.host);
      return true;
    }

    function step() {
      if (search !== active) return;
      const { host } = active;
      if (!isCurrent(pin) || !host.isConnected || !view.isOpen || !thread || !host.contains(thread) ||
        !pins.some(saved => saved.id === pin.id)) {
        stopSearch();
        return;
      }
      if (find()) return;
      const now = performance.now();
      if (now >= deadline) {
        stopSearch(true, 'Search timed out. Scroll closer and retry.');
        return;
      }
      // Stay on this slice while ChatGPT is still updating it.
      const remainingQuietTime = active.lastChange + 100 - now;
      if (remainingQuietTime > 0) {
        active.timer = window.setTimeout(step, Math.min(remainingQuietTime, deadline - now));
        return;
      }
      const stepSize = Math.max(1, host.clientHeight * 0.8);
      const top = host.scrollTop;
      const max = limit();
      const next = Math.max(0, Math.min(max, top + direction * stepSize));
      if (Math.abs(next - top) < 1) {
        if (secondPass) {
          // ChatGPT can load more history after the scroll position reaches the edge.
          if (edgeLimit !== max || edgeSince === undefined) {
            edgeLimit = max;
            edgeSince = now;
          }
          if (now - Math.max(edgeSince, active.lastChange) < 1_250) {
            active.timer = window.setTimeout(step, Math.min(225, deadline - now));
            return;
          }
          stopSearch(true, 'Not found. Scroll closer and retry.');
          return;
        }
        secondPass = true;
        direction *= -1;
        host.scrollTo({ top: start, behavior: 'instant' });
      } else {
        edgeSince = undefined;
        host.scrollTo({ top: next, behavior: 'instant' });
      }
      // A slice may not emit a mutation at all; give it time before moving on.
      active.timer = window.setTimeout(step, Math.min(225, deadline - now));
    }
  }

  function settleLanding(pin: PinnedMessage, host: HTMLElement) {
    const controller = new AbortController();
    landing = controller;
    const { signal } = controller;
    const cancel = () => controller.abort();
    for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown']) {
      host.addEventListener(event, cancel, { passive: true, capture: true, signal });
    }
    // The virtualizer can restore its scroll anchor after the first jump.
    window.setTimeout(() => {
      if (signal.aborted) return;
      cancel();
      if (landing === controller) landing = undefined;
      const message = resolve(pin);
      if (!message || !host.contains(message.content)) return;
      if (message.content !== highlighted) {
        reveal(message);
        return;
      }
      const padding = getComputedStyle(host).scrollPaddingTop;
      const inset = (parseFloat(padding) || 0) * (padding.endsWith('%') ? host.clientHeight / 100 : 1);
      const margin = parseFloat(getComputedStyle(message.content).scrollMarginTop) || 0;
      const offset = message.content.getBoundingClientRect().top - host.getBoundingClientRect().top - host.clientTop;
      const top = Math.max(0, Math.min(host.scrollHeight - host.clientHeight, host.scrollTop + offset - inset - margin));
      if (Math.abs(top - host.scrollTop) > 2) scrollToMessage(message.content);
    }, 140);
  }

  function scrollToMessage(content: HTMLElement) {
    content.scrollIntoView({ behavior: 'instant', block: 'start', inline: 'nearest' });
  }

  function reveal(message: Message) {
    view.status('');
    if (matchMedia('(max-width: 480px)').matches) view.expanded(false);
    const repeat = highlighted === message.content;
    clearHighlight();
    highlighted = message.content;
    // Restart the animation if the same message is selected again.
    if (repeat) void highlighted.offsetWidth;
    highlighted.setAttribute('data-convopin-highlight', message.role);
    scrollToMessage(highlighted);
    highlightTimer = window.setTimeout(clearHighlight, 1400);
  }

  watch(null);
  window.addEventListener('popstate', schedule);
  window.addEventListener('pageshow', schedule);
  // Route commits also cover SPA navigation that does not immediately change the transcript DOM.
  (window as Window & { navigation?: EventTarget }).navigation?.addEventListener('currententrychange', schedule);
  schedule();
}
