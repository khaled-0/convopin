import { start } from './app.ts';
import { chatgpt } from './chatgpt.ts';

declare function GM_getValue(key: string): unknown;
declare function GM_setValue(key: string, value: unknown): void;

start(chatgpt, { async get(key) { return GM_getValue(key); }, async set(key, value) { GM_setValue(key, value); } });
