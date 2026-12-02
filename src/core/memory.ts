import type { EventType, Memory, NpcPersona, ReactionId } from './types';

export interface MemoryStore {
  get(key: string): Promise<Memory | null>;
  set(key: string, memory: Memory): Promise<void>;
}

export function memoryKey(worldId: string | undefined, npcId: string, playerId: string): string {
  return `npc:${worldId ?? 'default'}:${npcId}:${playerId}`;
}

export function emptyMemory(): Memory {
  return { trust: 0, fear: 0, respect: 0, interactions: 0, lastEvents: [] };
}

const clamp = (n: number) => Math.max(-100, Math.min(100, Math.round(n)));

/** Base deltas per event. Traits scale them. Identity never enters here. */
const DELTAS: Record<EventType, { trust: number; fear: number; respect: number }> = {
  approach: { trust: 0, fear: 0, respect: 0 },
  talk: { trust: 3, fear: -2, respect: 1 },
  hit: { trust: -25, fear: 20, respect: -10 },
  insult: { trust: -12, fear: 0, respect: -8 },
  gift: { trust: 15, fear: -5, respect: 5 },
  trade: { trust: 5, fear: 0, respect: 3 },
  steal: { trust: -30, fear: 5, respect: -15 },
  threaten: { trust: -15, fear: 25, respect: -5 },
  help: { trust: 20, fear: -10, respect: 12 },
  leave: { trust: 0, fear: -3, respect: 0 },
};

export function applyEvent(
  m: Memory,
  npc: NpcPersona,
  event: EventType,
  reaction: ReactionId,
  now = Date.now(),
): Memory {
  const d = DELTAS[event];
  const { bravery, friendliness, greed } = npc.traits;
  const trustScale = d.trust > 0 ? 0.6 + friendliness * 0.8 : 1.4 - friendliness * 0.8;
  const fearScale = d.fear > 0 ? 1.5 - bravery : 1;
  const greedBonus = event === 'gift' || event === 'trade' ? greed * 8 : 0;
  return {
    trust: clamp(m.trust + d.trust * trustScale + greedBonus),
    fear: clamp(m.fear + d.fear * fearScale),
    respect: clamp(m.respect + d.respect),
    interactions: m.interactions + 1,
    lastEvents: [...m.lastEvents, { type: event, reaction, at: now }].slice(-10),
  };
}

class InMemoryStore implements MemoryStore {
  private map = new Map<string, Memory>();
  async get(key: string) {
    return this.map.get(key) ?? null;
  }
  async set(key: string, memory: Memory) {
    this.map.set(key, memory);
  }
}

/** Upstash Redis over REST, no extra package. Used when UPSTASH_REDIS_REST_URL/TOKEN are set. */
class UpstashStore implements MemoryStore {
  constructor(private url: string, private token: string) {}
  private async cmd(args: (string | number)[]) {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`upstash ${res.status}`);
    return (await res.json()) as { result: unknown };
  }
  async get(key: string) {
    const { result } = await this.cmd(['GET', key]);
    return typeof result === 'string' ? (JSON.parse(result) as Memory) : null;
  }
  async set(key: string, memory: Memory) {
    await this.cmd(['SET', key, JSON.stringify(memory), 'EX', 60 * 60 * 24 * 7]);
  }
}

export function createMemoryStore(): MemoryStore {
  return new InMemoryStore();
}

const g = globalThis as unknown as { __npcMemory?: MemoryStore };

/** Process-wide default store (survives hot reload in dev). */
export function defaultMemoryStore(): MemoryStore {
  if (!g.__npcMemory) {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    g.__npcMemory = url && token ? new UpstashStore(url, token) : new InMemoryStore();
  }
  return g.__npcMemory;
}
