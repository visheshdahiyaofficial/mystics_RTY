// THE CONTRACT. Owned by Vishesh. Teammates: do not edit — ask in the team chat instead.

export type ReactionId =
  | 'stranger'
  | 'offensive'
  | 'defensive'
  | 'friendly'
  | 'grateful'
  | 'suspicious'
  | 'fearful'
  | 'trade'
  | 'rival'
  | 'curious'
  | 'farewell'
  | 'recognition';

export type EventType =
  | 'approach'
  | 'talk'
  | 'hit'
  | 'insult'
  | 'gift'
  | 'trade'
  | 'steal'
  | 'threaten'
  | 'help'
  | 'leave';

export type NpcAction =
  | 'none'
  | 'flee'
  | 'refuse_trade'
  | 'discount'
  | 'follow'
  | 'call_guards'
  | 'give_item';

export interface PlayerState {
  id: string;
  name: string;
  level: number;
  health: number;
  maxHealth: number;
  /** -100..100 */
  reputation: number;
  /** 0..5 */
  armorTier: number;
  heldItem?: string;
  /** kills, trades, questsDone, villagersHit... */
  stats: Record<string, number>;
  recentActions: string[];
  /** Identity info. Guardrails strip it; it is never used for decisions. */
  profile?: Record<string, string>;
}

export interface GameEvent {
  type: EventType;
  text?: string;
  item?: string;
  amount?: number;
}

export interface NpcPersona {
  id: string;
  name: string;
  role: string;
  personality: string;
  /** each 0..1 */
  traits: { bravery: number; friendliness: number; greed: number };
  enabledReactions: ReactionId[];
  worldContext?: string;
}

export interface Memory {
  /** each -100..100 */
  trust: number;
  fear: number;
  respect: number;
  interactions: number;
  lastEvents: { type: EventType; reaction: ReactionId; at: number }[];
}

export interface TraceStep {
  step: 'select' | 'guardrail' | 'generate' | 'validate' | 'retry' | 'fallback' | 'memory';
  detail: string;
}

export interface ReactRequest {
  npc: NpcPersona;
  player: PlayerState;
  event: GameEvent;
  worldId?: string;
}

export interface ReactResponse {
  reaction: ReactionId;
  line: string;
  action: NpcAction;
  memory: Memory;
  trace: TraceStep[];
  source: 'llm' | 'fallback';
}

export const REACTION_IDS: ReactionId[] = [
  'stranger', 'offensive', 'defensive', 'friendly', 'grateful', 'suspicious',
  'fearful', 'trade', 'rival', 'curious', 'farewell', 'recognition',
];

export const EVENT_TYPES: EventType[] = [
  'approach', 'talk', 'hit', 'insult', 'gift', 'trade', 'steal', 'threaten', 'help', 'leave',
];

export const NPC_ACTIONS: NpcAction[] = [
  'none', 'flee', 'refuse_trade', 'discount', 'follow', 'call_guards', 'give_item',
];
