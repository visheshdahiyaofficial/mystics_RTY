import type { GameSpec } from './gamespec';
import { ALL_REACTION_IDS } from './personas';

/** Hand-written sample game, used when no model key is set. The UI labels it as a built-in sample. */
export const SAMPLE_GAME: GameSpec = {
  title: 'Willowbrook (built-in sample)',
  description: 'A riverside village. Help the villagers and see how they remember you.',
  width: 18, height: 12,
  map: [
    '##################',
    '#........~~......#',
    '#........~~......#',
    '#..####..~~..###.#',
    '#..#..#......#...#',
    '#..#..#..~~..#...#',
    '#.......~~~......#',
    '#........~~......#',
    '#..###...~~..##..#',
    '#................#',
    '#........~~......#',
    '##################',
  ],
  spawn: { x: 2, y: 9 },
  npcs: [
    { id: 'mira', name: 'Mira', role: 'blacksmith', personality: 'proud, blunt, competitive', traits: { bravery: 0.7, friendliness: 0.35, greed: 0.5 }, enabledReactions: [...ALL_REACTION_IDS], worldContext: 'Willowbrook forge', x: 4, y: 4 },
    { id: 'tobin', name: 'Tobin', role: 'farmer', personality: 'timid and kind', traits: { bravery: 0.2, friendliness: 0.9, greed: 0.1 }, enabledReactions: [...ALL_REACTION_IDS], worldContext: 'Willowbrook fields', x: 14, y: 9 },
    { id: 'sela', name: 'Sela', role: 'merchant', personality: 'shrewd, chatty, loves a bargain', traits: { bravery: 0.5, friendliness: 0.6, greed: 0.8 }, enabledReactions: [...ALL_REACTION_IDS], worldContext: 'Willowbrook market', x: 15, y: 4 },
    { id: 'oren', name: 'Oren', role: 'ferryman', personality: 'quiet, curious about travellers', traits: { bravery: 0.6, friendliness: 0.5, greed: 0.3 }, enabledReactions: [...ALL_REACTION_IDS], worldContext: 'Willowbrook river', x: 7, y: 2 },
  ],
  quests: [
    { id: 'q1', type: 'talk', title: 'Tobin wants you to say hello to Oren by the river', giver: 'tobin', target: 'oren' },
    { id: 'q2', type: 'fetch', title: 'Mira lost her hammer near the east wall', giver: 'mira', item: 'hammer', itemPos: { x: 16, y: 1 } },
    { id: 'q3', type: 'deliver', title: 'Take Sela\'s spices to Tobin', giver: 'sela', target: 'tobin', item: 'spices' },
  ],
};
