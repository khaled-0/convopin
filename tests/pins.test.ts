import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinStore, indexMessages, messageIdentity, messageKey, messagePreview, type Storage } from '../src/pins.ts';

const message = { role: 'user', messageId: 'native:one', text: 'A\n prompt' } as const;
function memory() {
  const values = new Map<string, unknown>();
  return {
    values,
    async get(key: string) { return structuredClone(values.get(key)); },
    async set(key: string, value: unknown) { values.set(key, structuredClone(value)); },
  };
}

test('toggle and remove individual pins, preserving only the pin record', async () => {
  const storage = memory();
  const store = createPinStore(storage, 'chatgpt');
  const [pin] = await store.toggle('a', { ...message, fingerprint: 'test' });
  assert.deepEqual(pin, { ...message, id: 'user:native:one', platform: 'chatgpt', conversationId: 'a',
    pinnedAt: pin.pinnedAt, preview: 'A prompt', fingerprint: 'test' });
  assert.ok(Number.isFinite(pin.pinnedAt));
  assert.deepEqual(await store.toggle('a', message), []);
  const [assistant] = await store.toggle('a', { ...message, role: 'assistant' });
  assert.deepEqual(await store.remove('a', assistant.id), []);
});

test('recreated store restores pins and sidebar state without crossing scopes', async () => {
  const storage = memory();
  const store = createPinStore(storage, 'chatgpt');
  assert.equal(await store.expanded(), false);
  const [pin] = await store.toggle('a', message);
  await store.toggle('b', { ...message, text: 'Different conversation' });
  await store.setExpanded(true);
  const reloaded = createPinStore(storage, 'chatgpt');
  assert.deepEqual(await reloaded.list('a'), [pin]);
  assert.equal((await reloaded.list('b'))[0].preview, 'Different conversation');
  assert.deepEqual(await createPinStore(storage, 'other').list('a'), []);
  assert.equal(await reloaded.expanded(), true);
});

test('overlapping writes in one runtime are serialized; a failed write leaves saved pins intact', async () => {
  const local = memory();
  let fail = true;
  const storage: Storage = { get: local.get, async set(key, value) {
    if (fail) { fail = false; throw new Error('storage unavailable'); }
    await local.set(key, value);
  } };
  const store = createPinStore(storage, 'chatgpt');
  await assert.rejects(store.toggle('a', message), /storage unavailable/);
  await Promise.all([store.toggle('a', message), store.toggle('a', { ...message, messageId: 'native:two' })]);
  assert.deepEqual((await store.list('a')).map(pin => pin.messageId), ['native:two', 'native:one']);
});

test('native IDs survive text changes; fallback is normalized, role-specific, and rejects ambiguities', () => {
  assert.deepEqual(messageIdentity('assistant', 'id', 'streaming'), messageIdentity('assistant', 'id', 'done'));
  const identity = messageIdentity('user', undefined, ' Hello\nworld ')!;
  assert.deepEqual(identity, messageIdentity('user', undefined, 'Hello world'));
  assert.notDeepEqual(identity, messageIdentity('assistant', undefined, 'Hello world'));
  assert.equal(messageIdentity('assistant', undefined, ' '), null);
  const target = { ...identity, role: 'user' as const };
  const key = messageKey(target);
  assert.equal(indexMessages([target]).get(key), target);
  assert.equal(indexMessages([target, { ...target }]).get(key), null);
  assert.equal(indexMessages([{ ...target, role: 'assistant' as const }]).get(key), undefined);
});

test('previews normalize whitespace and truncate without splitting emoji', () => {
  assert.equal(messagePreview('  a\n\t b ', 'user'), 'a b');
  assert.equal(messagePreview('🧷'.repeat(161), 'user'), `${'🧷'.repeat(159)}…`);
  assert.equal(messagePreview('', 'assistant'), 'Assistant response');
});
