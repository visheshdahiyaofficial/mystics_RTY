import type { NpcPersona, ReactionId } from '../core/types';

export const ALL_REACTION_IDS: ReactionId[] = ['stranger', 'offensive', 'defensive', 'friendly', 'grateful', 'suspicious', 'fearful', 'trade', 'rival', 'curious', 'farewell', 'recognition'];

export const SAMPLE_PERSONAS: NpcPersona[] = [
  {
    id: 'mira-blacksmith', name: 'Mira', role: 'blacksmith', personality: 'proud, blunt, competitive, fair in trade',
    traits: { bravery: 0.7, friendliness: 0.35, greed: 0.5 }, enabledReactions: ALL_REACTION_IDS,
    worldContext: 'A small village at the edge of a forest.',
  },
  {
    id: 'tobin-farmer', name: 'Tobin', role: 'farmer', personality: 'timid, kind, easily startled',
    traits: { bravery: 0.2, friendliness: 0.9, greed: 0.1 }, enabledReactions: ALL_REACTION_IDS,
    worldContext: 'A small village at the edge of a forest.',
  },
  {
    id: 'sela-merchant', name: 'Sela', role: 'merchant', personality: 'shrewd, chatty, loves a bargain',
    traits: { bravery: 0.5, friendliness: 0.6, greed: 0.8 },
    enabledReactions: ['stranger', 'friendly', 'trade', 'suspicious', 'grateful', 'farewell', 'recognition', 'curious', 'defensive', 'fearful'],
  },
];
