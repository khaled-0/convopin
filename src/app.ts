import type { Adapter, HostMessage } from './adapter.ts';
import { createPinStore, indexMessages, messageIdentity, messageKey, messagePreview, type PinnedMessage, type Storage } from './pins.ts';
import { addMessageStyles, markPressed, messageButton, ownedSelector, sidebar } from './ui.ts';

type Message = HostMessage & NonNullable<ReturnType<typeof messageIdentity>>;
type Entry = { message: Message; button?: HTMLButtonElement };
const empty: PinnedMessage[] = [];

export function start(adapter: Adapter, storage: Storage) {
  if (document.querySelector('[data-convopin-sidebar]')) return;
  const root = document.documentElement;
  const store = createPinStore(storage, adapter.platform);
  const entries = new Map<HTMLElement, Entry>();
  const dirty = new Set<HTMLElement>();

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
  let preferenceChanged = false;
  let preferenceWrite: Promise<void> = Promise.resolve();

  const view = sidebar(open => {
    preferenceChanged = true;
    view.expanded(open);
    preferenceWrite = preferenceWrite.then(() => store.setExpanded(open)).catch(() => {
      view.status('Could not save the sidebar preference.');
    });
  }, jump, pin => {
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
      if (record.type === 'characterData' && !canFingerprint) continue;
      changed = true;
      add(record.target);
      for (const node of record.addedNodes) add(node);
    }
    if (changed) schedule();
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
    view.render(pins, pin => Boolean(targets.get(pin.id)));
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
    const { content, role } = message;
    save(store.toggle(conversation, { ...message, preview: messagePreview(content.innerText ?? content.textContent ?? '', role) }), conversation);
  }

  function jump(pin: PinnedMessage) {
    if (!isCurrent(pin)) return;
    const target = targets.get(pin.id)?.element;
    const message = target && thread?.contains(target) && readMessage(target);
    if (!message || pin.id !== messageKey(message)) {
      view.status('This message is not in view.');
      schedule();
      return;
    }
    view.status('');
    if (matchMedia('(max-width: 480px)').matches) view.expanded(false);
    message.element.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
    clearHighlight();
    highlighted = message.element;
    highlighted.setAttribute('data-convopin-highlight', '');
    highlightTimer = window.setTimeout(clearHighlight, 1400);
  }

  watch(null);
  window.addEventListener('popstate', schedule);
  window.addEventListener('pageshow', schedule);
  // Route commits also cover SPA navigation that does not immediately change the transcript DOM.
  (window as Window & { navigation?: EventTarget }).navigation?.addEventListener('currententrychange', schedule);
  schedule();
}
