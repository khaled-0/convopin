import { start } from './app.ts';
import { chatgpt, createChatgpt } from './chatgpt.ts';
import { cacheKey, validSelectors } from './selectors.ts';

type Extension = { storage: { local: {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
} } };

declare const browser: Extension | undefined;
declare const chrome: Extension;

const { local } = (typeof browser !== 'undefined' ? browser : chrome).storage;
void local.get(cacheKey).then(items => items[cacheKey], () => undefined).then(config => {
  start(validSelectors(config) ? createChatgpt(config) : chatgpt, {
    async get(key) { return (await local.get(key))[key]; },
    set: (key, value) => local.set({ [key]: value }),
  });
});
