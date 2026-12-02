// Reads NPC personas out of a Minecraft mod config.yml. The parser is lenient
// because the plugin's config format may still change: it accepts `personas:` (the
// plugin and Mod Builder format) or `npcs:`, as a
// list or a map, and reactions as a list or as `reaction: true/false`.
import { parse } from 'yaml';
import type { NpcPersona, ReactionId } from '../core/types';
import { ALL_REACTION_IDS } from './personas';

const num = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' && v.trim() ? v.trim() : d);

export function personasFromModConfig(text: string): { personas: NpcPersona[]; warnings: string[] } {
  const warnings: string[] = [];
  let doc: unknown;
  try { doc = parse(text); } catch (e) { return { personas: [], warnings: [`YAML error: ${e instanceof Error ? e.message : e}`] }; }
  const root = (doc ?? {}) as Record<string, unknown>;
  const rawNpcs = root.personas ?? root.npcs ?? root.NPCs ?? root.villagers;
  const globalReactions = readReactions(root.reactions ?? root.enabledReactions, warnings, 'global');
  let entries: [string, Record<string, unknown>][] = [];
  if (Array.isArray(rawNpcs)) entries = rawNpcs.map((n, i) => [String((n as Record<string, unknown>)?.id ?? `npc-${i + 1}`), (n ?? {}) as Record<string, unknown>]);
  else if (rawNpcs && typeof rawNpcs === 'object') entries = Object.entries(rawNpcs as Record<string, Record<string, unknown>>);
  if (!entries.length) {
    warnings.push('no `personas:` (or `npcs:`) section found; using one default villager with the global settings');
    entries = [['villager', {}]];
  }
  const personas = entries.map(([id, n]) => {
    const t = (n.traits ?? {}) as Record<string, unknown>;
    const own = readReactions(n.reactions ?? n.enabledReactions, warnings, id);
    return {
      id: str(n.id, id), name: str(n.name, id), role: str(n.role ?? n.profession, 'villager'),
      personality: str(n.personality, 'an ordinary villager'),
      traits: { bravery: num(t.bravery ?? n.bravery, 0.5), friendliness: num(t.friendliness ?? n.friendliness, 0.5), greed: num(t.greed ?? n.greed, 0.5) },
      enabledReactions: own ?? globalReactions ?? [...ALL_REACTION_IDS],
      worldContext: str(n.worldContext ?? root.worldContext, 'A Minecraft village'),
    } satisfies NpcPersona;
  });
  return { personas, warnings };
}

function readReactions(v: unknown, warnings: string[], where: string): ReactionId[] | undefined {
  if (v == null) return undefined;
  let ids: string[] = [];
  if (Array.isArray(v)) ids = v.map(String);
  else if (typeof v === 'object') ids = Object.entries(v as Record<string, unknown>).filter(([, on]) => on === true || (typeof on === 'object' && on !== null && (on as { enabled?: boolean }).enabled !== false)).map(([k]) => k);
  const valid = ids.filter((r): r is ReactionId => (ALL_REACTION_IDS as string[]).includes(r));
  const bad = ids.filter((r) => !valid.includes(r as ReactionId));
  if (bad.length) warnings.push(`${where}: unknown reactions ignored: ${bad.join(', ')}`);
  return valid;
}

export const SAMPLE_MOD_CONFIG = `# Smart NPC plugin config (example)
worldContext: "A Minecraft plains village"
reactions: [stranger, offensive, defensive, friendly, grateful, suspicious, fearful, trade, rival, curious, farewell, recognition]
personas:
  - id: armorer
    name: Bram
    role: armorer
    personality: gruff but honest
    traits: { bravery: 0.8, friendliness: 0.4, greed: 0.5 }
  - id: librarian
    name: Ivy
    role: librarian
    personality: nervous bookworm
    traits: { bravery: 0.2, friendliness: 0.7, greed: 0.2 }
    reactions: { stranger: true, fearful: true, friendly: true, grateful: true, curious: true, farewell: true, recognition: true, suspicious: true, trade: true, defensive: true, offensive: false, rival: false }
`;
