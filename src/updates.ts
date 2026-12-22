import { cacheKey, validSelectors } from './selectors.ts';

const url = 'https://raw.githubusercontent.com/khaled-0/convopin/main/src/selectors-v1.json';

type Extension = {
  runtime: {
    onInstalled: { addListener(callback: () => void): void };
    onStartup: { addListener(callback: () => void): void };
  };
  alarms: {
    create(name: string, options: { periodInMinutes: number }): void;
    get(name: string): Promise<unknown>;
    onAlarm: { addListener(callback: (alarm: { name: string }) => void): void };
  };
  storage: { local: { set(items: Record<string, unknown>): Promise<void> } };
};

declare const browser: Extension | undefined;
declare const chrome: Extension;
const api = typeof browser !== 'undefined' ? browser : chrome;

async function refresh() {
  try {
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      cache: 'no-cache', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return;
    const config: unknown = await response.json();
    if (validSelectors(config)) await api.storage.local.set({ [cacheKey]: config });
  } catch {
    // Offline or malformed response: keep the previous configuration until the next check.
  }
}

function schedule() {
  api.alarms.create(cacheKey, { periodInMinutes: 1440 });
  return refresh();
}

api.runtime.onInstalled.addListener(schedule);
api.runtime.onStartup.addListener(async () => {
  if (!await api.alarms.get(cacheKey)) await schedule();
});
api.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === cacheKey) return refresh();
});
