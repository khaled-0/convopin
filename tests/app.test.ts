import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { runInNewContext } from 'node:vm';
import { cacheKey, defaults } from '../src/selectors.ts';

const bundle = (entry: string) => buildSync({ entryPoints: [`src/${entry}.ts`], bundle: true, write: false,
  loader: { '.css': 'text' } }).outputFiles[0].text;

const answer = `${'A long answer. '.repeat(20)}&lt;b&gt;End of answer&lt;/b&gt;`;
const markup = (id: string, answerId: string, actions = true) => `
<main><div data-chatgpt-conversation-selection-target="${id}">
  <article data-content-search-turn-key="turn-${id}">
    <div data-chatgpt-search-unit-key="turn:0:user" data-accepted-prompt-id="prompt-${id}">
      <div data-user-message-bubble>&lt;b&gt;Plain prompt&lt;/b&gt;</div>
      <div class="turn-action-controls" data-markdown-copy="exclude"><button>Copy</button></div>
    </div>
    <div data-talvt-turn-state="complete">
      <div data-chatgpt-search-unit-key="turn:2:assistant"><time datetime="2026-12-06T17:46:00Z">Sent</time><div data-response-body="${answerId}">${answer}</div></div>
      ${actions ? '<div class="turn-action-controls" data-markdown-copy="exclude"><button>Copy</button></div>' : ''}
    </div>
  </article>
</div></main>`;

function open(html: string, values: Map<string, unknown>, entry: 'extension' | 'userscript') {
  const dom = new JSDOM(html, { url: 'https://chatgpt.com/c/a', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  Object.assign(window, {
    GM_getValue: (key: string) => values.get(key),
    GM_setValue: (key: string, value: unknown) => values.set(key, structuredClone(value)),
    chrome: { storage: { local: {
      async get(key: string) { return { [key]: values.get(key) }; },
      async set(items: Record<string, unknown>) {
        for (const [key, value] of Object.entries(items)) values.set(key, structuredClone(value));
      },
    } } },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (callback: FrameRequestCallback) => window.setTimeout(() => callback(window.performance.now()), 0),
  });
  // jsdom has no rendering engine for constructable sheets or scrolling.
  window.CSSStyleSheet.prototype.replaceSync = () => {};
  window.document.adoptedStyleSheets = [];
  window.HTMLElement.prototype.scrollIntoView = function (options?: boolean | ScrollIntoViewOptions) {
    if (typeof options === 'object') this.dataset.testScrollBlock = options.block;
  };
  const code = bundle(entry);
  window.eval(code);
  window.eval(code);
  return dom;
}

async function until(assertion: () => void, attempts = 60) {
  for (let i = 0; i < attempts; i++) {
    try { assertion(); return; } catch (error) {
      if (i === attempts - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  }
}

test('extension applies cached GitHub selectors and retains them on failed updates', async () => {
  const values = new Map<string, unknown>();
  const config = { ...defaults, actionsClass: 'new-controls', response: 'data-new-body' };
  let result: unknown = config;
  let install!: () => Promise<void>;
  let alarm!: (event: { name: string }) => Promise<void>;
  let period = 0;
  runInNewContext(bundle('updates'), {
    AbortSignal,
    fetch: async (url: string, options: RequestInit) => {
      assert.equal(url, 'https://raw.githubusercontent.com/khaled-0/convopin/main/src/selectors-v1.json');
      assert.equal(options.credentials, 'omit');
      if (!result) throw new Error('offline');
      return Response.json(result);
    },
    chrome: {
      runtime: { onInstalled: { addListener(fn: typeof install) { install = fn; } }, onStartup: { addListener() {} } },
      alarms: {
        create(name: string, options: { periodInMinutes: number }) { period = options.periodInMinutes; },
        onAlarm: { addListener(fn: typeof alarm) { alarm = fn; } },
      },
      storage: { local: { set(items: Record<string, unknown>) { values.set(cacheKey, items[cacheKey]); } } },
    },
  });
  await install();
  assert.equal(period, 1440);
  assert.deepEqual(values.get(cacheKey), config);
  for (result of [null, {}, { ...config, actionsClass: 'bad, body' }, { ...config, script: 'unexpected' }]) {
    await alarm({ name: cacheKey });
    assert.deepEqual(values.get(cacheKey), config);
  }
  const html = markup('a', 'answer').replaceAll('turn-action-controls', 'new-controls').replace('data-response-body', 'data-new-body');
  const dom = open(html, values, 'extension');
  try {
    await until(() => assert.equal(dom.window.document.querySelectorAll('[data-convopin-message]').length, 2));
  } finally { dom.window.close(); }
});

test('extension pins a local transcript under the URL ID and restores it after reload', async () => {
  const values = new Map();
  const local = markup('local-chatgpt:temporary', 'answer').replace('<main>', '<main data-transcript-hidden="false">');
  let dom = open(local, values, 'extension');
  try {
    const controls = () => dom.window.document.querySelectorAll<HTMLButtonElement>('[data-convopin-message]');
    await until(() => assert.equal(controls().length, 2));
    controls()[1].click();
    await until(() => assert.equal(controls()[1].getAttribute('aria-pressed'), 'true'));
    dom.window.close();
    dom = open(markup('a', 'answer'), values, 'extension');
    await until(() => assert.equal(controls()[1]?.getAttribute('aria-pressed'), 'true'));
  } finally { dom.window.close(); }
});

for (const entry of ['extension', 'userscript'] as const) {
  test(`${entry} bundle: pin, read, jump, navigate, restore, and unpin`, async () => {
    const values = new Map();
    const html = markup('a', 'old-answer') + markup('b', 'second-answer', false);
    let dom = open(html, values, entry);
    try {
      let { document } = dom.window;
      const panel = () => document.querySelector<HTMLElement>('[data-convopin-sidebar]')!.shadowRoot!;
      const controls = () => document.querySelectorAll<HTMLButtonElement>('[data-convopin-message]');
      await until(() => assert.equal(controls().length, 2));
      assert.equal(document.querySelectorAll('[data-convopin-sidebar]').length, 1);

      for (const theme of ['dark', 'light']) {
        document.documentElement.dataset.theme = theme;
        await until(() => assert.equal(panel().host.getAttribute('data-theme'), theme));
      }
      const toggle = panel().querySelector<HTMLButtonElement>('.toggle')!;
      const drawer = panel().querySelector<HTMLElement>('.panel')!;
      assert.equal(drawer.inert, true);
      assert.equal(toggle.getAttribute('aria-expanded'), 'false');
      assert.equal(toggle.getAttribute('aria-label'), 'Open pinned messages');
      toggle.click();
      assert.equal(drawer.inert, false);
      assert.equal(toggle.title, 'Close pinned messages');
      assert.equal(toggle.getAttribute('aria-label'), toggle.title);
      toggle.click();
      assert.equal(toggle.getAttribute('aria-expanded'), 'false');
      assert.equal(drawer.inert, true);
      assert.equal(toggle.title, 'Open pinned messages');
      toggle.click();
      controls().forEach(button => button.click());
      await until(() => assert.equal(panel().querySelectorAll('li').length, 2));
      assert.equal(panel().querySelectorAll('.message-body b').length, 0);
      assert.equal(panel().querySelectorAll('.message-body')[1].textContent, '<b>Plain prompt</b>');
      assert.equal(panel().querySelector('h2')!.textContent, 'Pinned messages · 2');
      assert.equal(panel().querySelector('time'), null);
      const [readAnswer, readPrompt] = panel().querySelectorAll<HTMLButtonElement>('.reader');
      const full = panel().getElementById(readAnswer.getAttribute('aria-controls')!)!;
      assert.equal(readPrompt.hidden, true);
      assert.equal(readAnswer.hidden, false);
      assert.equal(readAnswer.textContent, 'Show more');
      const preview = full.textContent;
      assert.ok(preview?.endsWith('…'));
      readAnswer.click();
      assert.equal(readAnswer.getAttribute('aria-expanded'), 'true');
      assert.equal(readAnswer.textContent, 'Show less');
      assert.ok(full.textContent!.endsWith('<b>End of answer</b>'));
      assert.equal(full.querySelector('b'), null);
      assert.ok(JSON.stringify([...values]).includes('End of answer'), 'pin saves the full message');
      assert.equal(document.querySelector('[data-convopin-highlight]'), null);

      readAnswer.click();
      assert.equal(full.textContent, preview);
      assert.equal(readAnswer.getAttribute('aria-expanded'), 'false');
      readAnswer.click();
      panel().querySelector<HTMLButtonElement>('.jump')!.click();
      const dest = document.querySelector<HTMLElement>('[data-convopin-highlight]')!;
      assert.equal(dest.dataset.testScrollBlock, 'start');
      assert.equal(dest.hasAttribute('data-response-body'), true);
      assert.equal(dest.dataset.convopinHighlight, 'assistant');
      dest.dataset.responseBody = 'regenerated';
      await until(() => {
        assert.equal(panel().querySelector<HTMLButtonElement>('.jump')!.disabled, true);
        assert.ok(full.textContent!.endsWith('<b>End of answer</b>'));
      });
      readAnswer.click();
      assert.equal(full.textContent, preview);
      assert.equal(readAnswer.hidden, false);
      readAnswer.click();
      assert.ok(full.textContent!.endsWith('<b>End of answer</b>'));

      dom.window.history.pushState(null, '', '/c/b');
      dom.window.dispatchEvent(new dom.window.PopStateEvent('popstate'));
      await until(() => {
        assert.equal(controls().length, 1);
        assert.equal(panel().querySelectorAll('li').length, 0);
      });
      assert.ok(controls()[0].closest('[data-chatgpt-conversation-selection-target="b"]'));

      document.querySelector('[data-chatgpt-conversation-selection-target="b"] [data-talvt-turn-state]')!
        .insertAdjacentHTML('beforeend', '<div class="turn-action-controls" data-markdown-copy="exclude"><button>Copy</button></div>');
      await until(() => assert.equal(controls().length, 2));
      controls()[0].click();
      await until(() => assert.equal(panel().querySelectorAll('li').length, 1));

      dom.window.close();
      dom = open(markup('a', 'other-answer'), values, entry);
      ({ document } = dom.window);
      await until(() => assert.equal(panel().querySelectorAll('li').length, 2));
      assert.equal(panel().querySelector('.toggle')!.getAttribute('aria-expanded'), 'true');
      assert.match(panel().querySelector('.role')!.textContent!, /Not in view/);
      const restored = panel().querySelector<HTMLButtonElement>('.reader')!;
      assert.equal(restored.hidden, false);
      restored.click();
      assert.ok(panel().querySelector('.message-body')!.textContent!.endsWith('<b>End of answer</b>'));
      panel().querySelector<HTMLButtonElement>('li .remove')!.click();
      await until(() => assert.equal(panel().querySelectorAll('li').length, 1));
    } finally {
      dom.window.close();
    }
  });
}

test('search waits for transcript updates, supports cancellation, and suggests retrying', async () => {
  const pin = { id: 'assistant:native:target', platform: 'chatgpt', conversationId: 'a',
    messageId: 'native:target', role: 'assistant', preview: 'Pinned answer', pinnedAt: 1 };
  const values = new Map<string, unknown>([['pins:chatgpt:a', [pin]], ['sidebar:expanded', true]]);
  const html = markup('a', 'other').replace('<main>', '<main data-app-action-timeline-scroll>');
  const dom = open(html, values, 'extension');
  try {
    const { document } = dom.window;
    const host = document.querySelector('main')!;
    const target = host.querySelector<HTMLElement>('[data-response-body]')!;
    const moves: number[] = [];
    let mount = false;
    let scrollHeight = 500;
    Object.defineProperties(host, { clientHeight: { value: 100 }, scrollHeight: { get: () => scrollHeight } });
    host.scrollTop = 100;
    host.scrollTo = (options?: ScrollToOptions | number, y?: number) => {
      const top = typeof options === 'number' ? y ?? 0 : options?.top ?? 0;
      moves.push(top);
      host.scrollTop = top;
      if (mount && top === 260) {
        dom.window.setTimeout(() => {
          if (host.scrollTop === top) target.dataset.responseBody = 'loading';
        }, 185);
        dom.window.setTimeout(() => {
          if (host.scrollTop === top) target.dataset.responseBody = 'target';
        }, 260);
      }
    };
    await until(() => assert.ok(document.querySelector('[data-convopin-sidebar]')));
    const shadow = document.querySelector('[data-convopin-sidebar]')!.shadowRoot!;
    const jump = () => shadow.querySelector<HTMLButtonElement>('.jump')!;
    const busy = () => jump().hasAttribute('data-searching');
    await until(() => assert.match(jump().title, /^Find message/));
    assert.equal(jump().disabled, false);
    assert.equal(shadow.querySelector<HTMLButtonElement>('.reader')!.hidden, true);
    jump().click();
    await until(() => assert.equal(busy(), true));
    assert.match(jump().title, /^Cancel search/);
    await until(() => assert.ok(moves.includes(20)));
    jump().click();
    await until(() => assert.equal(busy(), false));
    assert.equal(host.scrollTop, 100);

    jump().click();
    await until(() => assert.equal(busy(), true));
    shadow.querySelector<HTMLButtonElement>('.toggle')!.click();
    await until(() => assert.equal(busy(), false));
    assert.equal(host.scrollTop, 100);
    assert.equal(document.querySelector('[data-convopin-highlight]'), null);

    shadow.querySelector<HTMLButtonElement>('.toggle')!.click();
    moves.length = 0;
    mount = true;
    let alignmentAttempts = 0;
    host.style.scrollPaddingTop = '20px';
    target.style.scrollMarginTop = '12px';
    target.getBoundingClientRect = () => new dom.window.DOMRect(0, 320 - host.scrollTop, 300, 180);
    target.scrollIntoView = (options?: boolean | ScrollIntoViewOptions) => {
      if (typeof options !== 'object' || options.block !== 'start') return;
      target.dataset.testScrollBlock = options.block;
      host.scrollTop = 288;
      // The virtualizer restores the search viewport after the first jump.
      if (++alignmentAttempts === 1) dom.window.setTimeout(() => { host.scrollTop = 260; }, 20);
    };
    jump().click();
    await until(() => assert.ok(moves.includes(260)));
    await until(() => {
      assert.equal(document.querySelector('[data-convopin-highlight]'), target);
      assert.equal(busy(), false);
    });
    assert.deepEqual(moves, [20, 0, 100, 180, 260]);
    assert.equal(target.dataset.testScrollBlock, 'start');
    await until(() => {
      assert.equal(alignmentAttempts, 2);
      assert.equal(host.scrollTop, 288);
      assert.ok(JSON.stringify([...values]).includes('End of answer'), 'legacy pin is filled when its exact message mounts');
    });
    target.dataset.responseBody = 'other';
    await until(() => assert.match(shadow.querySelector('.role')!.textContent!, /Not in view/));
    const reader = shadow.querySelector<HTMLButtonElement>('.reader')!;
    assert.equal(reader.hidden, false);
    reader.click();
    assert.ok(shadow.querySelector('.message-body')!.textContent!.endsWith('<b>End of answer</b>'));
    reader.click();
    scrollHeight = 180;
    host.scrollTop = 0;
    jump().click();
    await until(() => {
      assert.equal(shadow.querySelector('[role="status"]')!.textContent, 'Not found. Scroll closer and retry.');
      assert.equal(busy(), false);
    }, 140);
  } finally {
    dom.window.close();
  }
});

test('search waits at the final edge for older ChatGPT messages to load', async () => {
  const pin = { id: 'assistant:native:target', platform: 'chatgpt', conversationId: 'a',
    messageId: 'native:target', role: 'assistant', preview: 'Pinned answer', pinnedAt: 1 };
  const values = new Map<string, unknown>([['pins:chatgpt:a', [pin]], ['sidebar:expanded', true]]);
  const dom = open(markup('a', 'other').replace('<main>', '<main data-app-action-timeline-scroll>'), values, 'extension');
  try {
    const { document } = dom.window;
    const host = document.querySelector('main')!;
    const target = host.querySelector<HTMLElement>('[data-response-body]')!;
    Object.defineProperties(host, { clientHeight: { value: 100 }, scrollHeight: { value: 180 } });
    host.scrollTop = 80;
    host.scrollTo = (options?: ScrollToOptions | number) => {
      if (typeof options !== 'object') return;
      host.scrollTop = options.top ?? 0;
      if (host.scrollTop === 0) dom.window.setTimeout(() => {
        if (host.scrollTop === 0) target.dataset.responseBody = 'target';
      }, 900);
    };
    await until(() => assert.ok(document.querySelector('[data-convopin-sidebar]')));
    const shadow = document.querySelector('[data-convopin-sidebar]')!.shadowRoot!;
    const jump = () => shadow.querySelector<HTMLButtonElement>('.jump')!;
    await until(() => assert.match(jump().title, /^Find message/));
    jump().click();
    await until(() => assert.equal(document.querySelector('[data-convopin-highlight]'), target), 100);
    assert.equal(shadow.querySelector('[role="status"]')!.textContent, '');
  } finally {
    dom.window.close();
  }
});
