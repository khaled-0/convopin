export type Role = 'user' | 'assistant';


export interface PinnedMessage {
  id: string;
  platform: string;
  conversationId: string;
  messageId: string;
  role: Role;
  preview: string;
  pinnedAt: number;
  text?: string;
  fingerprint?: string;
}

export interface Storage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export const isRole = (value: unknown): value is Role => value === 'user' || value === 'assistant';
const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();

export function messageIdentity(role: Role, nativeId: string | undefined, text = '') {
  if (nativeId) return { messageId: `native:${nativeId}` };
  const content = normalize(text);
  if (!content) return null;
  let hash = 0xcbf29ce484222325n;
  for (const char of `${role}:${content}`) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0)!)) * 0x100000001b3n);
  }
  const fingerprint = `${content.length}:${hash.toString(16)}`;
  return { messageId: `content:${fingerprint}`, fingerprint };
}

export function messagePreview(text: string, role: Role) {
  const compact = normalize(text);
  if (!compact) return role === 'user' ? 'User message' : 'Assistant response';
  const chars = Array.from(compact.slice(0, 322));
  return chars.length > 160 ? `${chars.slice(0, 159).join('')}…` : compact;
}

export const messageKey = ({ role, messageId }: Pick<PinnedMessage, 'role' | 'messageId'>) => `${role}:${messageId}`;

export function indexMessages<T extends Pick<PinnedMessage, 'messageId' | 'role'>>(messages: Iterable<T>) {
  const targets = new Map<string, T | null>();
  for (const message of messages) {
    const key = messageKey(message);
    targets.set(key, targets.has(key) ? null : message);
  }
  return targets;
}

const scopeKey = (platform: string, conversationId: string) =>
  `pins:${encodeURIComponent(platform)}:${encodeURIComponent(conversationId)}`;

export function createPinStore(storage: Storage, platform: string) {
  async function read(conversationId: string): Promise<PinnedMessage[]> {
    const value = await storage.get(scopeKey(platform, conversationId));
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error('Invalid pin storage');
    return value.filter((pin): pin is PinnedMessage =>
      pin && pin.platform === platform && pin.conversationId === conversationId && isRole(pin.role) &&
      typeof pin.messageId === 'string' && pin.id === messageKey(pin) &&
      typeof pin.preview === 'string' && Number.isFinite(pin.pinnedAt) &&
      (pin.text === undefined || typeof pin.text === 'string'));
  }

  let pending: Promise<unknown> = Promise.resolve();
  function update(conversationId: string, change: (pins: PinnedMessage[]) => PinnedMessage[]) {
    const result = pending.then(async () => {
      const next = change(await read(conversationId));
      await storage.set(scopeKey(platform, conversationId), next);
      return next;
    });
    pending = result.catch(() => {});
    return result;
  }

  return {
    list: (conversationId: string) => pending.then(() => read(conversationId)),
    toggle(conversationId: string, message: Pick<PinnedMessage, 'messageId' | 'role' | 'fingerprint'> & { text: string }) {
      const { messageId, role, fingerprint, text } = message;
      const id = messageKey(message);
      return update(conversationId, pins => pins.some(pin => pin.id === id)
        ? pins.filter(pin => pin.id !== id)
        : [{ id, platform, conversationId, messageId, role, preview: messagePreview(text, role), text,
            pinnedAt: Date.now(), ...(fingerprint ? { fingerprint } : {}) }, ...pins]);
    },
    fillText: (conversationId: string, texts: ReadonlyMap<string, string>) =>
      update(conversationId, pins => pins.map(pin => {
        const text = texts.get(pin.id);
        return pin.text === undefined && text ? { ...pin, text, preview: messagePreview(text, pin.role) } : pin;
      })),
    remove: (conversationId: string, id: string) =>
      update(conversationId, pins => pins.filter(pin => pin.id !== id)),
    async expanded() { return (await storage.get('sidebar:expanded')) === true; },
    setExpanded: (expanded: boolean) => storage.set('sidebar:expanded', expanded),
  };
}
