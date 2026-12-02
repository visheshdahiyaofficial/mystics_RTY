// The real Smart NPC engine (src/core) run offline: real rules, real guardrails,
// real memory, with the core MockProvider writing lines instead of Llama. No API calls.
import { react } from '../core/engine';
import { MockProvider } from '../core/llm';
import { createMemoryStore } from '../core/memory';
import type { ReactFn } from './mockReact';

export function createEngineReact(): ReactFn {
  const memory = createMemoryStore();
  const llm = new MockProvider();
  return (req) => react(req, { llm, memory });
}
