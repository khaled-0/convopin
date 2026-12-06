import { start } from './app.ts';
import { chatgpt } from './chatgpt.ts';

type Extension = { storage: { local: {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
} } };

declare const browser: Extension | undefined;
declare const chrome: Extension;

const { local } = (typeof browser !== 'undefined' ? browser : chrome).storage;
start(chatgpt, { async get(key) { return (await local.get(key))[key]; }, set: (key, value) => local.set({ [key]: value }) });
