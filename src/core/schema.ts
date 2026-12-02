import { z } from 'zod';
import { EVENT_TYPES, REACTION_IDS } from './types';

const reactionId = z.enum(REACTION_IDS as [string, ...string[]]);
const eventType = z.enum(EVENT_TYPES as [string, ...string[]]);
const unit = z.number().min(0).max(1);

export const npcPersonaSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(64),
  role: z.string().min(1).max(80),
  personality: z.string().min(1).max(500),
  traits: z.object({ bravery: unit, friendliness: unit, greed: unit }),
  enabledReactions: z.array(reactionId).min(1),
  worldContext: z.string().max(500).optional(),
});

export const playerStateSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(64),
  level: z.number().min(0).max(10000),
  health: z.number().min(0),
  maxHealth: z.number().positive(),
  reputation: z.number().min(-100).max(100),
  armorTier: z.number().min(0).max(5),
  heldItem: z.string().max(64).optional(),
  stats: z.record(z.string(), z.number()),
  recentActions: z.array(z.string().max(80)).max(50),
  profile: z.record(z.string(), z.string()).optional(),
});

export const gameEventSchema = z.object({
  type: eventType,
  text: z.string().max(300).optional(),
  item: z.string().max(64).optional(),
  amount: z.number().optional(),
});

export const reactRequestSchema = z.object({
  npc: npcPersonaSchema,
  player: playerStateSchema,
  event: gameEventSchema,
  worldId: z.string().max(128).optional(),
});
