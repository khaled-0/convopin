import type { Role } from './pins.ts';

export interface HostMessage {
  element: HTMLElement;
  content: HTMLElement;
  role: Role;
  nativeId?: string;
  actions: HTMLElement | null;
}

export interface Adapter {
  platform: string;
  conversation(path: string): string | undefined;
  thread(document: Document, conversationId: string): HTMLElement | null;
  threadChanged(thread: HTMLElement, record: MutationRecord): boolean;
  scrollHost(thread: HTMLElement): HTMLElement | undefined;
  candidates(node: Node, thread: HTMLElement): Iterable<HTMLElement>;
  message(element: HTMLElement): HostMessage | null;

  fingerprintSafe(thread: HTMLElement): boolean;
  attributes: string[];
  theme(root: HTMLElement): 'dark' | 'light' | undefined;
}
