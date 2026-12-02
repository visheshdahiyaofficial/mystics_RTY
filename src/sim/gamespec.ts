// GameSpec: the JSON a model writes for a small top-down game, plus the checks
// that make sure the game is actually playable before anyone sees it.
import { z } from 'zod';
import type { NpcPersona } from '../core/types';
import { ALL_REACTION_IDS } from './personas';

export const TILE = { floor: '.', wall: '#', water: '~' } as const;

const reactionEnum = z.enum(ALL_REACTION_IDS as [string, ...string[]]);
const pos = z.object({ x: z.number().int().min(0), y: z.number().int().min(0) });

export const npcSpecSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(40),
  role: z.string().min(1).max(60),
  personality: z.string().min(1).max(200),
  traits: z.object({ bravery: z.number().min(0).max(1), friendliness: z.number().min(0).max(1), greed: z.number().min(0).max(1) }),
  enabledReactions: z.array(reactionEnum).min(1),
  worldContext: z.string().max(300).optional(),
  x: z.number().int().min(0),
  y: z.number().int().min(0),
});

export const questSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['talk', 'fetch', 'deliver']),
  title: z.string().min(1).max(100),
  giver: z.string().min(1).describe('npc id who gives the quest'),
  target: z.string().optional().describe("talk: npc to talk to; deliver: npc who receives the item"),
  item: z.string().optional().describe('fetch/deliver: item name'),
  itemPos: pos.optional().describe('fetch: where the item lies on the map'),
});

export const gameSpecSchema = z.object({
  title: z.string().min(1).max(80),
  description: z.string().max(400).default(''),
  width: z.number().int().min(8).max(40),
  height: z.number().int().min(8).max(30),
  map: z.array(z.string()).describe("rows of '.' floor, '#' wall, '~' water"),
  spawn: pos,
  npcs: z.array(npcSpecSchema).min(3).max(6),
  quests: z.array(questSchema).min(1).max(6),
});

export type GameSpec = z.infer<typeof gameSpecSchema>;
export type NpcSpec = z.infer<typeof npcSpecSchema>;
export type Quest = z.infer<typeof questSchema>;

export function toPersona(n: NpcSpec): NpcPersona {
  return {
    id: n.id, name: n.name, role: n.role, personality: n.personality, traits: n.traits,
    enabledReactions: n.enabledReactions as NpcPersona['enabledReactions'], worldContext: n.worldContext,
  };
}

export const walkable = (spec: GameSpec, x: number, y: number) =>
  y >= 0 && y < spec.height && x >= 0 && x < spec.width && spec.map[y]?.[x] === TILE.floor;

/** BFS from spawn over floor tiles. NPC tiles block movement. Returns a reachable[y][x] grid. */
export function reachableGrid(spec: GameSpec): boolean[][] {
  const seen = Array.from({ length: spec.height }, () => Array<boolean>(spec.width).fill(false));
  const blocked = new Set(spec.npcs.map((n) => `${n.x},${n.y}`));
  const q: [number, number][] = [];
  if (walkable(spec, spec.spawn.x, spec.spawn.y)) { seen[spec.spawn.y][spec.spawn.x] = true; q.push([spec.spawn.x, spec.spawn.y]); }
  while (q.length) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (walkable(spec, nx, ny) && !seen[ny][nx] && !blocked.has(`${nx},${ny}`)) { seen[ny][nx] = true; q.push([nx, ny]); }
    }
  }
  return seen;
}

/** An NPC is reachable when the player can stand on a tile next to it. */
function npcReachable(grid: boolean[][], x: number, y: number) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => grid[y + dy]?.[x + dx]);
}

/** Full validation: schema, map shape, positions, references and BFS reachability. Returns readable errors. */
export function validateGameSpec(raw: unknown): { ok: true; spec: GameSpec } | { ok: false; errors: string[] } {
  const parsed = gameSpecSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.slice(0, 12).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
  }
  const spec = parsed.data;
  const errors: string[] = [];
  if (spec.map.length !== spec.height) errors.push(`map has ${spec.map.length} rows but height is ${spec.height}`);
  spec.map.forEach((row, y) => {
    if (row.length !== spec.width) errors.push(`map row ${y} has length ${row.length}, expected width ${spec.width}`);
    if (/[^.#~]/.test(row)) errors.push(`map row ${y} has characters other than . # ~`);
  });
  if (errors.length) return { ok: false, errors };

  if (!walkable(spec, spec.spawn.x, spec.spawn.y)) errors.push(`spawn (${spec.spawn.x},${spec.spawn.y}) is not on a floor tile`);
  const ids = new Set<string>();
  for (const n of spec.npcs) {
    if (ids.has(n.id)) errors.push(`duplicate npc id "${n.id}"`);
    ids.add(n.id);
    if (!walkable(spec, n.x, n.y)) errors.push(`npc "${n.id}" at (${n.x},${n.y}) is not on a floor tile`);
    if (n.x === spec.spawn.x && n.y === spec.spawn.y) errors.push(`npc "${n.id}" stands on the spawn tile`);
  }
  if (errors.length) return { ok: false, errors };

  const grid = reachableGrid(spec);
  for (const n of spec.npcs) if (!npcReachable(grid, n.x, n.y)) errors.push(`npc "${n.id}" at (${n.x},${n.y}) cannot be reached from spawn`);
  for (const q of spec.quests) {
    if (!ids.has(q.giver)) errors.push(`quest "${q.id}" giver "${q.giver}" is not an npc id`);
    if ((q.type === 'talk' || q.type === 'deliver') && (!q.target || !ids.has(q.target))) errors.push(`quest "${q.id}" (${q.type}) needs a target that is an npc id (got "${q.target ?? ''}")`);
    if ((q.type === 'fetch' || q.type === 'deliver') && !q.item) errors.push(`quest "${q.id}" (${q.type}) needs an item`);
    if (q.type === 'fetch') {
      if (!q.itemPos) errors.push(`quest "${q.id}" (fetch) needs itemPos`);
      else if (!grid[q.itemPos.y]?.[q.itemPos.x]) errors.push(`quest "${q.id}" item at (${q.itemPos.x},${q.itemPos.y}) cannot be reached from spawn`);
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, spec };
}

/** Prompt text describing the schema for the model. */
export const GAMESPEC_PROMPT = `Return ONLY a JSON object with this shape (no prose, no markdown):
{
  "title": string, "description": string,
  "width": int 12..24, "height": int 10..16,
  "map": string[] — exactly "height" rows, each exactly "width" chars, using '.' floor, '#' wall, '~' water. Border with '#'. Keep a connected floor area.
  "spawn": {"x": int, "y": int} on a '.' tile,
  "npcs": 3..6 of {"id": kebab-case, "name", "role", "personality", "traits": {"bravery":0..1,"friendliness":0..1,"greed":0..1},
           "enabledReactions": subset of ${JSON.stringify(ALL_REACTION_IDS)}, "worldContext": short string, "x": int, "y": int on '.' tiles, not on spawn},
  "quests": 1..4 of {"id", "type": "talk"|"fetch"|"deliver", "title", "giver": npc id,
           "target": npc id (talk, deliver), "item": string (fetch, deliver), "itemPos": {"x","y"} on '.' (fetch only)}
}
Rules: every npc and fetch item must be reachable on foot from spawn. NPCs must never be defined by gender, religion, caste, race, region, age or disability, and must not be stereotypes. No real people.`;
