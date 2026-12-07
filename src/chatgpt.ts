import type { Adapter } from './adapter.ts';
import { isRole } from './pins.ts';

// ChatGPT has shipped both transcript layouts. Keep all host selectors here.
const unit = '[data-chatgpt-search-unit-key], [data-message-author-role]';
const owner = '[data-chatgpt-conversation-selection-target]';
const legacyThread = '[data-thread-find-target="conversation"], #thread';
const turn = '[data-content-search-turn-key], [data-testid^="conversation-turn-"], [data-turn-id], article';
const modernActions = '.turn-action-controls[data-markdown-copy="exclude"]';
const legacyActions = '[data-testid="copy-turn-action-button"], [data-testid="edit-turn-action-button"]';

export const chatgpt: Adapter = {
  platform: 'chatgpt',
  conversation: path => /\/c\/([\w-]+)\/?$/.exec(path)?.[1],
  thread(document, conversationId) {
    const modern = document.querySelectorAll<HTMLElement>(`main ${owner}`);
    // ChatGPT can retain other conversations in separate, hidden <main> elements.
    if (modern.length) return Array.from(modern).find(node =>
      node.dataset.chatgptConversationSelectionTarget === conversationId) ?? null;
    const main = document.querySelector('main');
    return main?.querySelector<HTMLElement>(legacyThread) ?? main;
  },
  threadChanged(thread, record) {
    if (!thread.contains(record.target)) return true;
    if (record.attributeName === 'data-chatgpt-conversation-selection-target') return true;
    if (thread.matches(owner)) return false;
    return Array.from(record.addedNodes).some(node => node.nodeType === 1 &&
      ((node as Element).matches(owner) || (node as Element).querySelector(owner)));
  },
  scrollHost(thread) {
    for (let node: HTMLElement | null = thread; node; node = node.parentElement) {
      if (node.clientHeight > 0 && node.scrollHeight - node.clientHeight > 1 &&
        (node.matches('[data-app-action-timeline-scroll], [data-mcp-app-scroll-host]') ||
          /^(auto|scroll)$/.test(getComputedStyle(node).overflowY))) return node;
      if (node.matches('main')) break;
    }
  },
  *candidates(node, thread) {
    const element = node.nodeType === 1 ? node as HTMLElement : node.parentElement;
    if (!element || !thread.contains(element)) return;
    const nearest = element.closest<HTMLElement>(unit);
    if (nearest && thread.contains(nearest)) yield nearest;
    const group = nearest ? null : element.closest<HTMLElement>(turn);
    const root = group && thread.contains(group) ? group : element;
    yield* root.querySelectorAll<HTMLElement>(unit);
  },
  message(element) {
    const { dataset } = element;
    const modern = dataset.chatgptSearchUnitKey !== undefined;
    if (!modern && element.parentElement?.closest('[data-chatgpt-search-unit-key]')) return null;
    const role = modern ? dataset.chatgptSearchUnitKey?.split(':').at(-1) : dataset.messageAuthorRole;
    if (!isRole(role)) return null;
    const group = element.closest(turn);
    const content = modern
      ? role === 'user'
        ? element.querySelector<HTMLElement>('[data-user-message-bubble]')
        : element.querySelector<HTMLElement>('[data-response-body]')
      : element;
    if (!content) return null;
    let nativeId = dataset.messageId || (role === 'user' ? dataset.acceptedPromptId : content.dataset.responseBody);
    if (!nativeId && dataset.chatgptSearchMessageIds) {
      const ids = new Set(dataset.chatgptSearchMessageIds.match(/[^\s,]+/g));
      if (ids.size === 1) nativeId = ids.values().next().value;
    }
    const modernRow = role === 'user' ? element.querySelector(modernActions)
      : group?.querySelector(`[data-talvt-turn-state] > ${modernActions}`);
    // Turn-level actions are only safe when they belong to one message of this role.
    const distinct = group?.querySelectorAll(modern
      ? `[data-chatgpt-search-unit-key$=":${role}"]`
      : `[data-message-author-role="${role}"]`).length === 1;
    const row = modern ? modernRow && (role === 'user' || distinct) ? modernRow : null
      : distinct ? group?.querySelector(legacyActions)?.parentElement : null;
    const actions = row?.querySelector(':scope > button') ? row
      : row?.querySelector(':scope > div:has(> button)');
    return { element, content, role, nativeId, actions: actions as HTMLElement | null ?? null };
  },

  fingerprintSafe: thread => !thread.matches('[data-rail-chat-transcript]') && !thread.querySelector('[data-virtualized-turn]'),
  attributes: ['id', 'data-chatgpt-conversation-selection-target', 'data-chatgpt-search-unit-key',
    'data-chatgpt-search-message-ids', 'data-message-author-role', 'data-message-id', 'data-accepted-prompt-id',
    'data-response-body', 'data-user-message-bubble', 'data-talvt-turn-state', 'data-markdown-copy', 'data-testid'],
  theme(root) {
    if (root.dataset.theme === 'dark' || root.dataset.theme === 'light') return root.dataset.theme;
    if (root.classList.contains('dark')) return 'dark';
    if (root.classList.contains('light')) return 'light';
  },
};
