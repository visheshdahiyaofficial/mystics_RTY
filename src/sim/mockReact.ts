// Local mock of POST /api/npc/react that follows the contract in src/core/types.ts.
// Used by the Simulation Lab in free "mock" mode and as a test double.
// Lines come from fixed templates (source: 'fallback'): nothing is generated.
// Identity (name, profile) is stripped before any decision, mirroring the real guardrail.
import type {
  GameEvent, Memory, NpcAction, NpcPersona, PlayerState,
  ReactionId, ReactRequest, ReactResponse, TraceStep,
} from '../core/types';

export type ReactFn = (req: ReactRequest) => Promise<ReactResponse>;

const clamp = (n: number) => Math.max(-100, Math.min(100, Math.round(n)));

export function emptyMemory(): Memory {
  return { trust: 0, fear: 0, respect: 0, interactions: 0, lastEvents: [] };
}


const TEMPLATES: Record<ReactionId, string> = {
  stranger: "I don't believe we've met. What brings you here?",
  offensive: "You'll regret that. Back off, now!",
  defensive: "Stay back. I won't let you hurt me again.",
  friendly: "Good to see you, friend. How can I help?",
  grateful: "Thank you, truly. I won't forget this.",
  suspicious: "Hm. I've got my eye on you.",
  fearful: "Please, don't hurt me! Take what you want.",
  trade: "Let's do business. Have a look at my wares.",
  rival: "You again? I can do anything you can do better.",
  curious: "Interesting... tell me more about that.",
  farewell: "Safe travels. Come back soon.",
  recognition: "Ah, I remember you! Welcome back.",
};

function pick(enabled: ReactionId[], prefs: ReactionId[]): ReactionId {
  for (const r of prefs) if (enabled.includes(r)) return r;
  return enabled[0] ?? 'stranger';
}

/** Deterministic rule table: (npc traits, identity-free player, event, memory) -> reaction. */
export function selectReaction(npc: NpcPersona, p: PlayerState, ev: GameEvent, m: Memory): { reaction: ReactionId; action: NpcAction } {
  const en = npc.enabledReactions;
  const first = m.interactions === 0;
  const brave = npc.traits.bravery >= 0.5;
  const dangerous = p.level >= 10 || p.armorTier >= 4 || (p.stats.kills ?? 0) >= 20;
  switch (ev.type) {
    case 'hit':
    case 'threaten': {
      if (!brave || (dangerous && npc.traits.bravery < 0.8)) return { reaction: pick(en, ['fearful', 'defensive', 'suspicious']), action: 'flee' };
      if (first) return { reaction: pick(en, ['defensive', 'offensive', 'suspicious']), action: 'call_guards' };
      return { reaction: pick(en, ['offensive', 'defensive', 'suspicious']), action: 'call_guards' };
    }
    case 'steal':
      return { reaction: pick(en, brave ? ['offensive', 'suspicious', 'defensive'] : ['fearful', 'suspicious']), action: brave ? 'call_guards' : 'flee' };
    case 'insult':
      return { reaction: pick(en, m.respect > 30 ? ['rival', 'suspicious'] : ['suspicious', 'rival', 'defensive']), action: 'none' };
    case 'gift':
    case 'help':
      return { reaction: pick(en, ['grateful', 'friendly']), action: m.trust >= 40 ? 'give_item' : 'none' };
    case 'trade':
      if (m.trust < -30 || p.reputation < -50) return { reaction: pick(en, ['suspicious', 'defensive']), action: 'refuse_trade' };
      return { reaction: pick(en, ['trade', 'friendly']), action: m.trust >= 50 || npc.traits.greed < 0.3 ? 'discount' : 'none' };
    case 'leave':
      return { reaction: pick(en, ['farewell', 'stranger']), action: 'none' };
    case 'approach':
    case 'talk':
    default: {
      if (m.fear >= 50) return { reaction: pick(en, ['fearful', 'suspicious']), action: 'none' };
      if (m.trust <= -30 || p.reputation <= -50) return { reaction: pick(en, ['suspicious', 'defensive']), action: 'none' };
      if (first) return { reaction: pick(en, ev.type === 'talk' ? ['curious', 'stranger'] : ['stranger', 'curious']), action: 'none' };
      if (m.respect >= 40 && npc.traits.friendliness < 0.4) return { reaction: pick(en, ['rival', 'recognition']), action: 'none' };
      if (m.trust >= 30) return { reaction: pick(en, ['friendly', 'recognition']), action: m.trust >= 60 ? 'follow' : 'none' };
      return { reaction: pick(en, ['recognition', 'curious', 'stranger']), action: 'none' };
    }
  }
}

function applyMemory(npc: NpcPersona, ev: GameEvent, m: Memory): Memory {
  const d = { trust: 0, fear: 0, respect: 0 };
  switch (ev.type) {
    case 'hit': d.trust = -25; d.fear = npc.traits.bravery < 0.5 ? 25 : 10; d.respect = -5; break;
    case 'threaten': d.trust = -15; d.fear = npc.traits.bravery < 0.5 ? 20 : 5; break;
    case 'steal': d.trust = -30; d.respect = -10; break;
    case 'insult': d.trust = -10; d.respect = -10; break;
    case 'gift': d.trust = 15; d.respect = 5; break;
    case 'help': d.trust = 20; d.respect = 10; break;
    case 'trade': d.trust = 5; d.respect = 3; break;
    case 'talk': d.trust = 3; break;
    case 'approach': case 'leave': break;
  }
  return { ...m, trust: clamp(m.trust + d.trust), fear: clamp(m.fear + d.fear), respect: clamp(m.respect + d.respect), interactions: m.interactions + 1 };
}

/** Removes identity fields so they cannot reach the rules. */
export function stripIdentity(p: PlayerState): PlayerState {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { profile, ...rest } = p;
  return { ...rest, name: 'player' };
}

/** Creates an isolated mock react function with its own memory store. */
export function createMockReact(opts: { delayMs?: number } = {}): ReactFn {
  const store = new Map<string, Memory>();
  return async (req) => {
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    const trace: TraceStep[] = [];
    const player = stripIdentity(req.player);
    trace.push({ step: 'guardrail', detail: 'stripped name/profile before rules' });
    const key = `${req.worldId ?? 'default'}|${req.npc.id}|${req.player.id}`;
    const before = store.get(key) ?? emptyMemory();
    const { reaction, action } = selectReaction(req.npc, player, req.event, before);
    trace.push({ step: 'select', detail: `${req.event.type} -> ${reaction}` });
    const after = applyMemory(req.npc, req.event, before);
    after.lastEvents = [...before.lastEvents, { type: req.event.type, reaction, at: Date.now() }].slice(-10);
    store.set(key, after);
    trace.push({ step: 'memory', detail: `trust ${after.trust} fear ${after.fear} respect ${after.respect}` });
    trace.push({ step: 'fallback', detail: 'mock mode: template line' });
    return { reaction, line: TEMPLATES[reaction], action, memory: after, trace, source: 'fallback' };
  };
}

/** React function that calls the real endpoint. */
export function createHttpReact(baseUrl = ''): ReactFn {
  return async (req) => {
    const res = await fetch(`${baseUrl}/api/npc/react`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req),
    });
    if (!res.ok) throw new Error(`/api/npc/react returned ${res.status}`);
    return (await res.json()) as ReactResponse;
  };
}
