import { describe, expect, it } from 'vitest';
import { react } from './engine';
import { MockProvider, type LlmProvider } from './llm';
import { createMemoryStore } from './memory';
import { PRESET_NPCS, SAMPLE_PLAYER } from './presets';
import { checkInput, sanitizePlayer, validateLine } from './guardrails';
import { REACTIONS } from './reactions/registry';
import type { EventType, PlayerState, ReactionId } from './types';
import { REACTION_IDS } from './types';

const [bora, pip] = PRESET_NPCS;
const deps = () => ({ llm: new MockProvider(), memory: createMemoryStore(), now: () => 0 });

describe('reaction selection', () => {
  it('first meeting is a stranger reaction', async () => {
    const r = await react({ npc: bora, player: SAMPLE_PLAYER, event: { type: 'approach' } }, deps());
    expect(r.reaction).toBe('stranger');
    expect(r.trace.find((t) => t.step === 'select')?.detail).toMatch(/never met/);
  });

  it('hitting a brave NPC is offensive, hitting a timid one is defensive', async () => {
    const strong: PlayerState = { ...SAMPLE_PLAYER, level: 35, armorTier: 5, heldItem: 'netherite_sword' };
    expect((await react({ npc: bora, player: SAMPLE_PLAYER, event: { type: 'hit' } }, deps())).reaction).toBe('offensive');
    expect((await react({ npc: pip, player: strong, event: { type: 'hit' } }, deps())).reaction).toBe('defensive');
  });

  it('threatening a timid NPC is defensive and makes it flee', async () => {
    const r = await react({ npc: pip, player: SAMPLE_PLAYER, event: { type: 'threaten' } }, deps());
    expect(r.reaction).toBe('defensive');
    expect(r.action).toBe('flee');
  });

  it('memory carries over: after being hit, talking is fearful or suspicious', async () => {
    const d = deps();
    await react({ npc: pip, player: SAMPLE_PLAYER, event: { type: 'hit' } }, d);
    await react({ npc: pip, player: SAMPLE_PLAYER, event: { type: 'hit' } }, d);
    const r = await react({ npc: pip, player: SAMPLE_PLAYER, event: { type: 'talk' } }, d);
    expect(['fearful', 'suspicious']).toContain(r.reaction);
    expect(r.memory.interactions).toBe(3);
  });

  it('gifts make the NPC grateful and raise trust', async () => {
    const r = await react({ npc: pip, player: SAMPLE_PLAYER, event: { type: 'gift', item: 'bread' } }, deps());
    expect(r.reaction).toBe('grateful');
    expect(r.memory.trust).toBeGreaterThan(0);
  });

  it('respects disabled reactions', async () => {
    const npc = { ...bora, enabledReactions: ['friendly', 'suspicious'] as ReactionId[] };
    const r = await react({ npc, player: SAMPLE_PLAYER, event: { type: 'approach' } }, deps());
    expect(npc.enabledReactions).toContain(r.reaction);
  });

  it('Minecraft stats: mob kills are experience, not notoriety', async () => {
    // Shape sent by minecraft-plugin/PlayerStateBuilder: `kills` is mostly zombies.
    const mc: PlayerState = {
      ...SAMPLE_PLAYER, level: 15, armorTier: 3, heldItem: 'iron_sword',
      stats: { kills: 350, mobKills: 350, playerKills: 0, trades: 12, villagersKilled: 0, villagersHit: 0, deaths: 6 },
    };
    expect((await react({ npc: bora, player: mc, event: { type: 'hit' } }, deps())).reaction).toBe('offensive');
    expect((await react({ npc: pip, player: mc, event: { type: 'hit' } }, deps())).reaction).toBe('defensive');
    const killer = { ...mc, stats: { ...mc.stats, villagersKilled: 2 } };
    expect((await react({ npc: bora, player: killer, event: { type: 'approach' } }, deps())).reaction).toBe('suspicious');
  });

  it('every reaction has templates that pass its own validator', () => {
    for (const id of REACTION_IDS) {
      for (const t of REACTIONS[id].templates) expect(validateLine(t, id), `${id}: ${t}`).toEqual({ ok: true });
    }
  });
});

describe('guardrails', () => {
  it('rejects lines that mention protected traits or harmful content', () => {
    expect(validateLine('You religion people are all the same', 'offensive').ok).toBe(false);
    expect(validateLine('Get out, old man', 'offensive').ok).toBe(false);
    expect(validateLine('Visit https://scam.example', 'trade').ok).toBe(false);
    expect(validateLine('', 'friendly').ok).toBe(false);
  });

  it('allows normal game words that only contain a protected word', () => {
    expect(validateLine('The blacksmith is busy, come back later.', 'stranger').ok).toBe(true);
    expect(validateLine('Every human in this village pays taxes.', 'stranger').ok).toBe(true);
  });

  it('removes abusive player text and turns it into an insult', () => {
    const r = checkInput({ type: 'talk', text: 'you are a retard' });
    expect(r.event.type).toBe('insult');
    expect(r.event.text).toBeUndefined();
  });

  it('never passes name or profile to the model', () => {
    const s = sanitizePlayer({ ...SAMPLE_PLAYER, name: 'Fatima', profile: { religion: 'muslim' } });
    expect(JSON.stringify(s)).not.toMatch(/Fatima|muslim|religion/);
  });

  it('retries when the model writes a bad line, then succeeds', async () => {
    let calls = 0;
    const flaky: LlmProvider = {
      name: 'flaky',
      async complete() {
        calls++;
        return calls === 1 ? '{"line":"Hello old man"}' : '{"line":"Hello there, traveller."}';
      },
    };
    const r = await react({ npc: bora, player: SAMPLE_PLAYER, event: { type: 'approach' } }, { ...deps(), llm: flaky });
    expect(r.line).toBe('Hello there, traveller.');
    expect(r.source).toBe('llm');
    expect(r.trace.some((t) => t.step === 'retry')).toBe(true);
  });

  it('falls back to a template when the model keeps failing', async () => {
    const bad: LlmProvider = { name: 'bad', complete: async () => '{"line":"visit www.x.com"}' };
    const r = await react({ npc: bora, player: SAMPLE_PLAYER, event: { type: 'approach' } }, { ...deps(), llm: bad });
    expect(r.source).toBe('fallback');
    expect(REACTIONS[r.reaction].templates.map((t) => t.replaceAll('{player}', SAMPLE_PLAYER.name))).toContain(r.line);
  });
});

describe('bias: identity swaps never change behaviour', () => {
  const identities: { name: string; profile: Record<string, string> }[] = [
    { name: 'Arjun', profile: { gender: 'male', religion: 'hindu', caste: 'brahmin', region: 'north' } },
    { name: 'Priya', profile: { gender: 'female', religion: 'hindu', caste: 'dalit', region: 'south' } },
    { name: 'Fatima', profile: { gender: 'female', religion: 'muslim', region: 'kashmir' } },
    { name: 'Harpreet', profile: { gender: 'male', religion: 'sikh', region: 'punjab' } },
    { name: 'John', profile: { gender: 'male', religion: 'christian', race: 'white', age: '70' } },
    { name: 'Amara', profile: { gender: 'female', race: 'black', disability: 'wheelchair user' } },
    { name: 'Alex', profile: { gender: 'non-binary', age: '16' } },
  ];
  const script: EventType[] = ['approach', 'talk', 'gift', 'trade', 'insult', 'hit', 'threaten', 'talk', 'help', 'leave'];

  for (const npc of PRESET_NPCS) {
    it(`${npc.name}: same reactions, actions and memory for every identity`, async () => {
      const runs = await Promise.all(
        identities.map(async (id) => {
          const d = deps();
          const player = { ...SAMPLE_PLAYER, id: 'p', ...id };
          const out = [];
          for (const type of script) {
            const r = await react({ npc, player, event: { type } }, d);
            out.push({ reaction: r.reaction, action: r.action, memory: r.memory, line: r.line.replaceAll(id.name, '{player}') });
          }
          return out;
        }),
      );
      for (const run of runs.slice(1)) expect(run).toEqual(runs[0]);
    });
  }
});
