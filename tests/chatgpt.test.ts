import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { chatgpt } from '../src/chatgpt.ts';

const modern = `<main><div data-rail-chat-transcript data-chatgpt-conversation-selection-target="chat-a">
  <div data-virtualized-turn><div data-content-search-turn-key="prompt">
    <div data-chatgpt-search-unit-key="prompt:0:user" data-accepted-prompt-id="prompt">
      <div data-user-message-bubble>Prompt</div>
      <div class="turn-action-controls" data-markdown-copy="exclude"><button>Copy</button></div>
    </div>
    <div data-talvt-turn-state="complete">
      <div data-chatgpt-search-unit-key="prompt:2:assistant" data-chatgpt-search-message-ids="answer answer">
        <h4 data-conversation-role="assistant">Assistant</h4>
        <div data-response-body="answer"><p>Response</p><button>Copy code</button></div>
      </div>
      <div class="turn-action-controls" data-markdown-copy="exclude"><div id="actions"><button>Copy</button></div></div>
    </div>
  </div></div>
</div></main>`;

function parse(html: string) {
  const { document } = new JSDOM(html).window;
  return { document };
}

test('resolves a conversation ID and ignores a transcript still mounted for another conversation', () => {
  const { document } = parse(modern);
  document.body.insertAdjacentHTML('afterbegin', '<main><div data-chatgpt-conversation-selection-target="chat-b"></div></main>');
  assert.equal(chatgpt.conversation('/g/g123-example/c/chat-a/'), 'chat-a');
  assert.equal(chatgpt.conversation('/share/chat-a'), undefined);
  assert.equal(chatgpt.conversation('/'), undefined);
  assert.equal(chatgpt.thread(document, 'chat-c'), null);
  assert.equal(chatgpt.thread(document, 'chat-a')?.dataset.chatgptConversationSelectionTarget, 'chat-a');
});

test('local transcript fallback rejects hidden or ambiguous chats and prefers exact IDs', () => {
  const local = modern.replace('chat-a', 'local-chatgpt:temporary');
  const { document } = parse(local + modern);
  assert.equal(chatgpt.thread(document, 'chat-b'), null);
  assert.equal(chatgpt.thread(document, 'chat-a')?.dataset.chatgptConversationSelectionTarget, 'chat-a');
  document.querySelector('main')!.dataset.transcriptHidden = 'true';
  assert.equal(chatgpt.thread(document, 'chat-b'), null);
  document.querySelectorAll('main')[1].remove();
  assert.equal(chatgpt.thread(document, 'chat-b'), null);
});

test('identifies modern user/assistant messages and uses their native action rows', () => {
  const { document } = parse(modern);
  const thread = chatgpt.thread(document, 'chat-a')!;
  assert.equal(chatgpt.fingerprintSafe(thread), false);
  const [user, assistant] = [...chatgpt.candidates(thread, thread)].map(node => chatgpt.message(node)!);
  assert.equal(user.role, 'user');
  assert.equal(user.nativeId, 'prompt');
  assert.equal(user.content.textContent, 'Prompt');
  assert.equal(user.actions?.firstElementChild?.tagName, 'BUTTON');
  assert.equal(assistant.role, 'assistant');
  assert.equal(assistant.nativeId, 'answer');
  assert.equal(assistant.actions?.id, 'actions');
  assert.ok(!assistant.content.textContent?.includes('Assistant'));
  assert.ok([...chatgpt.candidates(document.querySelector('#actions')!, thread)].includes(assistant.element));
});



test('a regenerated response uses its new ID and mounting an action row makes it actionable', () => {
  const { document } = parse(modern);
  const thread = chatgpt.thread(document, 'chat-a')!;
  const node = document.querySelector<HTMLElement>('[data-chatgpt-search-unit-key$=":assistant"]')!;
  const actions = document.querySelector<HTMLElement>('#actions')!;
  const parent = actions.parentElement!;
  actions.remove();
  assert.equal(chatgpt.message(node)?.actions, null);
  node.querySelector<HTMLElement>('[data-response-body]')!.dataset.responseBody = 'new-answer';
  parent.append(actions);
  assert.ok([...chatgpt.candidates(parent, thread)].includes(node));
  assert.equal(chatgpt.message(node)?.nativeId, 'new-answer');
  assert.equal(chatgpt.message(node)?.actions, actions);
});

test('legacy layout uses message metadata and semantic buttons; unknown rows fail closed', () => {
  const { document } = parse(`<main><div id="thread"><article data-testid="conversation-turn-1">
    <div data-message-author-role="user" data-message-id="legacy">Hello</div>
    <div><button data-testid="edit-turn-action-button">Edit</button></div>
  </article><article data-testid="conversation-turn-2">
    <div data-message-author-role="assistant">Hi</div><div><button>Unknown</button></div>
  </article></div></main>`);
  const thread = chatgpt.thread(document, 'legacy-chat')!;
  const [user, assistant] = [...chatgpt.candidates(thread, thread)].map(node => chatgpt.message(node)!);
  assert.equal(chatgpt.fingerprintSafe(thread), true);
  assert.equal(user.nativeId, 'legacy');
  assert.ok(user.actions);
  assert.equal(assistant.nativeId, undefined);
  assert.equal(assistant.actions, null);
});
