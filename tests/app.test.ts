import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';

const bundle = (entry: string) => buildSync({ entryPoints: [`src/${entry}.ts`], bundle: true, write: false,
  loader: { '.css': 'text' } }).outputFiles[0].text;

const markup = (id: string, answerId: string, actions = true) => `
<main><div data-chatgpt-conversation-selection-target="${id}">
  <article data-content-search-turn-key="turn-${id}">
    <div data-chatgpt-search-unit-key="turn:0:user" data-accepted-prompt-id="prompt-${id}">
      <div data-user-message-bubble>&lt;b&gt;Plain prompt&lt;/b&gt;</div>
      <div class="turn-action-controls" data-markdown-copy="exclude"><button>Copy</button></div>
    </div>
    <div data-talvt-turn-state="complete">
      <div data-chatgpt-search-unit-key="turn:2:assistant"><div data-response-body="${answerId}">Answer</div></div>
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
  window.HTMLElement.prototype.scrollIntoView = function () { this.dataset.testScrolled = 'true'; };
  const code = bundle(entry);
  window.eval(code);
  window.eval(code);
  return dom;
}

async function until(assertion: () => void) {
  for (let i = 0; i < 30; i++) {
    try { assertion(); return; } catch (error) {
      if (i === 29) throw error;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  }
}

for (const entry of ['extension', 'userscript'] as const) {
  test(`${entry} bundle: pin, jump, navigate, restore, and unpin`, async () => {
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
      assert.equal(toggle.getAttribute('aria-expanded'), 'false');
      toggle.click();
      controls().forEach(button => button.click());
      await until(() => assert.equal(panel().querySelectorAll('li').length, 2));
      assert.equal(panel().querySelectorAll('.preview b').length, 0);
      assert.equal(panel().querySelectorAll('.preview')[1].textContent, '<b>Plain prompt</b>');
      panel().querySelector<HTMLButtonElement>('.jump')!.click();
      const dest = document.querySelector('[data-convopin-highlight]')!;
      assert.equal(dest.getAttribute('data-test-scrolled'), 'true');
      dest.querySelector<HTMLElement>('[data-response-body]')!.dataset.responseBody = 'regenerated';
      await until(() => assert.equal(panel().querySelector<HTMLButtonElement>('.jump')!.disabled, true));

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
      dom = open(html, values, entry);
      ({ document } = dom.window);
      await until(() => assert.equal(panel().querySelectorAll('li').length, 2));
      assert.equal(panel().querySelector('.toggle')!.getAttribute('aria-expanded'), 'true');
      panel().querySelector<HTMLButtonElement>('li .icon')!.click();
      await until(() => assert.equal(panel().querySelectorAll('li').length, 1));
    } finally {
      dom.window.close();
    }
  });
}
