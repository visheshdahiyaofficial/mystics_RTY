// The two ways the simulator, games and lab talk to the Smart NPC brain.
// Both use the real engine in src/core; there is no separate mock rule set.
import { react } from '../core/engine';
import { MockProvider } from '../core/llm';
import { createMemoryStore } from '../core/memory';
import type { ReactRequest, ReactResponse } from '../core/types';

export type ReactFn = (req: ReactRequest) => Promise<ReactResponse>;

/** Real engine in-process: real rules, guardrails and memory; core MockProvider writes template lines. No API calls. */
export function createEngineReact(): ReactFn {
  const memory = createMemoryStore();
  const llm = new MockProvider();
  return (req) => react(req, { llm, memory });
}

/** The deployed endpoint: real engine + Llama (when GROQ_API_KEY is set on the server). */
export function createHttpReact(baseUrl = ''): ReactFn {
  return async (req) => {
    const res = await fetch(`${baseUrl}/api/npc/react`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req),
    });
    if (!res.ok) throw new Error(`/api/npc/react returned ${res.status}`);
    return (await res.json()) as ReactResponse;
  };
}
