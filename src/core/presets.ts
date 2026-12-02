import type { NpcPersona, PlayerState } from './types';
import { REACTION_IDS } from './types';

export const PRESET_NPCS: NpcPersona[] = [
  {
    id: 'bora-blacksmith',
    name: 'Bora',
    role: 'village blacksmith',
    personality: 'gruff, proud of her craft, respects strength and honest work, hates thieves',
    traits: { bravery: 0.85, friendliness: 0.4, greed: 0.5 },
    enabledReactions: [...REACTION_IDS],
    worldContext: 'A small farming village at the edge of a dark forest.',
  },
  {
    id: 'pip-farmer',
    name: 'Pip',
    role: 'timid potato farmer',
    personality: 'nervous, kind-hearted, rambles when scared, loves gossip',
    traits: { bravery: 0.15, friendliness: 0.85, greed: 0.2 },
    enabledReactions: [...REACTION_IDS],
    worldContext: 'A small farming village at the edge of a dark forest.',
  },
  {
    id: 'vess-merchant',
    name: 'Vess',
    role: 'travelling merchant',
    personality: 'smooth-talking, calculating, always looking for a deal',
    traits: { bravery: 0.45, friendliness: 0.6, greed: 0.9 },
    enabledReactions: [...REACTION_IDS],
    worldContext: 'A small farming village at the edge of a dark forest.',
  },
];

export const SAMPLE_PLAYER: PlayerState = {
  id: 'player-1',
  name: 'Steve',
  level: 12,
  health: 18,
  maxHealth: 20,
  reputation: 10,
  armorTier: 2,
  heldItem: 'iron_sword',
  stats: { kills: 14, trades: 3, questsDone: 2, villagersHit: 0 },
  recentActions: ['mined iron', 'killed zombie'],
};
