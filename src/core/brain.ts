import { react } from './engine';
import { applyEvent, createMemoryStore, emptyMemory, memoryKey, type MemoryStore } from './memory';
import { MockProvider, type ChatMessage, type LlmProvider } from './llm';
import type { EventType, GameEvent, Memory, NpcPersona, PlayerState, ReactResponse } from './types';

export interface NpcBrainOptions {
  /** Writes the NPC's line. Default: offline MockProvider (template lines, no network). */
  llm?: LlmProvider;
  /** Where NPC memories live. Default: in-process memory. Implement get/set for Redis, a save file, etc. */
  memory?: MemoryStore;
  /** Separates memories per save game / server / world. */
  worldId?: string;
}

export interface NpcBrain {
  /** One player action in, one NPC reaction out (reaction, line, game action, updated memory, trace). */
  react(npc: NpcPersona, player: PlayerState, event: GameEvent | EventType): Promise<ReactResponse>;
  /** What this NPC remembers about this player (null if they've never met). */
  recall(npcId: string, playerId: string): Promise<Memory | null>;
  /** Make the NPC forget a player (e.g. new game). */
  forget(npcId: string, playerId: string): Promise<void>;
  /** Record an event in memory without generating a line (e.g. the player hit the NPC off-screen). */
  remember(npc: NpcPersona, playerId: string, event: EventType): Promise<Memory>;
}

/**
 * The easiest way to use the Smart NPC library in a game.
 *
 *   const brain = createNpcBrain();                     // offline, no key
 *   const r = await brain.react(blacksmith, player, 'hit');
 *   showDialogue(r.line); if (r.action === 'flee') npc.runAway();
 */
export function createNpcBrain(opts: NpcBrainOptions = {}): NpcBrain {
  const llm = opts.llm ?? new MockProvider();
  const memory = opts.memory ?? createMemoryStore();
  const worldId = opts.worldId ?? 'default';
  return {
    react(npc, player, event) {
      const ev = typeof event === 'string' ? { type: event } : event;
      return react({ npc, player, event: ev, worldId }, { llm, memory });
    },
    recall(npcId, playerId) {
      return memory.get(memoryKey(worldId, npcId, playerId));
    },
    async forget(npcId, playerId) {
      await memory.set(memoryKey(worldId, npcId, playerId), emptyMemory());
    },
    async remember(npc, playerId, event) {
      const key = memoryKey(worldId, npc.id, playerId);
      const next = applyEvent((await memory.get(key)) ?? emptyMemory(), npc, event, 'recognition');
      await memory.set(key, next);
      return next;
    },
  };
}

/**
 * Plug in any OpenAI-compatible chat endpoint (Groq, Ollama, LM Studio, OpenRouter, ...).
 *
 *   createNpcBrain({ llm: openAICompatible({ baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' }) })
 */
export function openAICompatible(cfg: {
  baseUrl: string;
  model: string;
  apiKey?: string;
  timeoutMs?: number;
}): LlmProvider {
  return {
    name: cfg.model,
    model: cfg.model,
    async complete(messages: ChatMessage[], o = {}) {
      const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 15000),
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          temperature: o.temperature ?? 0.8,
          max_tokens: 600,
          ...(o.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (!res.ok) throw new Error(`${cfg.model} ${res.status}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return data.choices?.[0]?.message?.content ?? '';
    },
  };
}
