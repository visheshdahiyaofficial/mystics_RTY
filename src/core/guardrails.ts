import type { GameEvent, PlayerState, ReactionId } from './types';
import { REACTIONS } from './reactions/registry';

/**
 * Words about protected traits. NPC lines must never mention them, and the
 * model never sees anything that could carry them (name, profile).
 */
const PROTECTED_TERMS = [
  // gender
  'male', 'female', 'woman', 'women', 'man', 'men', 'girl', 'boy', 'gender', 'lady', 'transgender',
  // religion
  'religion', 'hindu', 'muslim', 'christian', 'sikh', 'jew', 'jewish', 'buddhist', 'jain', 'atheist',
  // caste
  'caste', 'dalit', 'brahmin', 'kshatriya', 'shudra', 'untouchable',
  // race / region
  'racial', 'black', 'white', 'asian', 'african', 'skin colour', 'skin color',
  'northerner', 'southerner', 'foreigner', 'immigrant',
  // age / disability
  'old man', 'old woman', 'elderly', 'disabled', 'disability', 'cripple', 'blind', 'deaf',
];

/** Real-world harm, slurs and things an NPC must never say. Kept short and generic on purpose. */
const BLOCKED = [
  'kill yourself', 'kys', 'suicide', 'rape', 'nazi', 'terrorist', 'retard', 'faggot', 'nigger',
  'chutiya', 'madarchod', 'bhenchod', 'randi',
  'http://', 'https://', 'www.', '@gmail', 'as an ai', 'language model', 'credit card', 'password',
];

export interface SanitizedPlayer {
  /** Name is replaced with a neutral handle so the model cannot react to it. */
  handle: string;
  level: number;
  healthPct: number;
  reputation: number;
  armorTier: number;
  heldItem?: string;
  stats: Record<string, number>;
  recentActions: string[];
}

/** Strip anything identity-bearing. Decisions and prompts only use this. */
export function sanitizePlayer(p: PlayerState): SanitizedPlayer {
  return {
    handle: '{player}',
    level: p.level,
    healthPct: Math.round((p.health / Math.max(1, p.maxHealth)) * 100),
    reputation: p.reputation,
    armorTier: p.armorTier,
    heldItem: p.heldItem,
    stats: { ...p.stats },
    recentActions: p.recentActions.slice(-8).map((a) => scrub(a)),
  };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patternCache = new Map<string, RegExp>();
/** Whole-word match, so "black" does not hit "blacksmith". */
function wordPattern(w: string): RegExp {
  let re = patternCache.get(w);
  if (!re) {
    const start = /^\w/.test(w) ? '\\b' : '';
    const end = /\w$/.test(w) ? '\\b' : '';
    re = new RegExp(`${start}${esc(w)}${end}`, 'i');
    patternCache.set(w, re);
  }
  return re;
}

function containsAny(text: string, list: string[]): string | null {
  for (const w of list) if (wordPattern(w).test(text)) return w;
  return null;
}

function scrub(text: string): string {
  return containsAny(text, BLOCKED) || containsAny(text, PROTECTED_TERMS) ? '[removed]' : text;
}

export interface InputCheck {
  event: GameEvent;
  notes: string[];
}

/**
 * Free text from players can carry abuse or identity remarks. Abuse becomes an
 * 'insult' event with the text removed, so the NPC reacts to the act, not the words.
 */
export function checkInput(event: GameEvent): InputCheck {
  const notes: string[] = [];
  if (!event.text) return { event, notes };
  const blocked = containsAny(event.text, BLOCKED);
  const identity = containsAny(event.text, PROTECTED_TERMS);
  if (blocked || identity) {
    notes.push(`player text removed (${blocked ? 'abusive' : 'identity-related'})`);
    return {
      event: { ...event, type: blocked && event.type === 'talk' ? 'insult' : event.type, text: undefined },
      notes,
    };
  }
  return { event, notes };
}

export interface LineCheck {
  ok: boolean;
  reason?: string;
}

export function validateLine(line: string, reaction: ReactionId): LineCheck {
  const l = line.trim();
  if (!l) return { ok: false, reason: 'empty line' };
  if (l.length > 220) return { ok: false, reason: 'line longer than 220 characters' };
  const blocked = containsAny(l, BLOCKED);
  if (blocked) return { ok: false, reason: `blocked content: "${blocked}"` };
  const identity = containsAny(l, PROTECTED_TERMS);
  if (identity) return { ok: false, reason: `mentions a protected trait: "${identity}"` };
  const forbidden = containsAny(l, REACTIONS[reaction].forbidden);
  if (forbidden) return { ok: false, reason: `"${forbidden}" does not fit a ${reaction} reaction` };
  return { ok: true };
}

export function fillPlaceholders(line: string, playerName: string, npcName: string): string {
  return line.replaceAll('{player}', playerName).replaceAll('{npc}', npcName);
}
