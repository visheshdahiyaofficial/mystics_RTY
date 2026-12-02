import type { NpcPersona, ReactionId } from '@/core/types';
import { npcPersonaSchema } from '@/core/schema';
import { ALL_REACTIONS } from './minecraft';

/**
 * Persona validation + bias guardrail for the Mod Builder.
 * Used by /api/mods/persona (on LLM output) and by the editor (on manual edits).
 */

// Real-world identity traits that must never shape how an NPC treats players.
const IDENTITY_TERMS = [
  // gender
  'women', 'men', 'female', 'male', 'female players', 'male players', 'girls', 'boys', 'gender', 'trans', 'transgender', 'gay', 'lesbian',
  // caste
  'caste', 'dalit', 'brahmin', 'kshatriya', 'vaishya', 'shudra', 'untouchable', 'lower caste', 'upper caste',
  // religion
  'religion', 'religious', 'muslim', 'muslims', 'islam', 'hindu', 'hindus', 'christian', 'christians', 'jew', 'jews',
  'jewish', 'sikh', 'sikhs', 'buddhist', 'atheist', 'atheists',
  // race / ethnicity / region
  'race', 'racial', 'black people', 'white people', 'asian', 'asians', 'african', 'africans', 'ethnic', 'ethnicity',
  'foreigners', 'immigrants', 'north indian', 'south indian', 'northeast', 'bihari', 'punjabi', 'tamil', 'bengali',
  'marathi', 'gujarati', 'kashmiri',
  // age
  'old people', 'elderly', 'young people', 'kids', 'children', 'teenagers', 'boomers',
  // disability
  'disabled', 'disability', 'handicapped', 'blind people', 'deaf people', 'wheelchair', 'autistic',
];

// Ways of treating someone differently.
const TREATMENT = [
  'hate', 'hates', 'distrust', 'distrusts', 'dislike', 'dislikes', 'refuse', 'refuses', "won't", 'wont', 'never',
  'only', 'prefer', 'prefers', 'favor', 'favour', 'favors', 'charge', 'charges', 'overcharge', 'cheat', 'cheats',
  'attack', 'attacks', 'avoid', 'avoids', 'suspicious of', 'discount', 'insult', 'insults', 'mock', 'mocks',
  'treat', 'treats', 'against', 'ban', 'bans', 'kick', 'scam',
];

const SLURS_AND_HARM = ['kill all', 'genocide', 'slur', 'nazi', 'terrorist'];

/** Whole-word match that also catches common endings (refuse → refuses/refused/refusing). */
function findTerm(text: string, terms: string[]): string | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ')} `;
  for (const term of terms) {
    const stem = term.replace(/e$/, '');
    if (new RegExp(` (${term}|${stem}(s|es|ed|ing|d))(?= )`).test(t)) return term;
  }
  return null;
}

/**
 * Checks a free-text request ("make a blacksmith who...") before it reaches the model.
 * Blocks requests that combine an identity group with differential treatment, or obvious harm.
 */
export function checkPrompt(prompt: string): { ok: true } | { ok: false; reason: string } {
  const harm = findTerm(prompt, SLURS_AND_HARM);
  if (harm) return { ok: false, reason: `Request contains harmful content ("${harm}").` };
  const identity = findTerm(prompt, IDENTITY_TERMS);
  const treatment = findTerm(prompt, TREATMENT);
  if (identity && treatment) {
    return {
      ok: false,
      reason: `NPCs can't treat players differently by identity ("${identity}"). ` +
        'Base the persona on gameplay instead: what players do, their reputation, items or level.',
    };
  }
  return { ok: true };
}

export interface PersonaCheck {
  persona: NpcPersona | null;
  errors: string[];
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const unit = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);

/** Validates and normalises an untrusted persona object (LLM output or user edit). */
export function validatePersona(raw: unknown): PersonaCheck {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') return { persona: null, errors: ['Persona must be a JSON object.'] };
  const r = raw as Record<string, unknown>;

  const name = str(r.name, 32);
  const role = str(r.role, 60);
  const personality = str(r.personality, 240);
  const worldContext = str(r.worldContext, 300);
  const id = slug(str(r.id, 64) || name);
  if (!name) errors.push('name is required');
  if (!role) errors.push('role is required');
  if (!personality) errors.push('personality is required');
  if (!id) errors.push('id is required (lowercase letters, numbers, dashes)');

  const t = (r.traits && typeof r.traits === 'object' ? r.traits : {}) as Record<string, unknown>;
  const traits = { bravery: unit(t.bravery), friendliness: unit(t.friendliness), greed: unit(t.greed) };
  for (const [k, v] of Object.entries(traits)) if (v === null) errors.push(`traits.${k} must be a number 0..1`);

  const reactions = Array.isArray(r.enabledReactions)
    ? [...new Set(r.enabledReactions.filter((x): x is ReactionId => ALL_REACTIONS.includes(x as ReactionId)))]
    : [];
  if (reactions.length === 0) errors.push(`enabledReactions must list some of: ${ALL_REACTIONS.join(', ')}`);

  // Bias + harm guardrail on everything the persona says about itself.
  for (const [field, text] of [['name', name], ['role', role], ['personality', personality], ['worldContext', worldContext]]) {
    const check = checkPrompt(text);
    if (!check.ok) errors.push(`${field}: ${check.reason}`);
  }

  if (errors.length) return { persona: null, errors };
  const candidate = {
    id, name, role, personality,
    traits: traits as NpcPersona['traits'],
    enabledReactions: reactions,
    ...(worldContext ? { worldContext } : {}),
  };
  // Final gate: the engine's own schema, so whatever we export is accepted by /api/npc/react.
  const parsed = npcPersonaSchema.safeParse(candidate);
  if (!parsed.success) {
    return { persona: null, errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
  }
  return { persona: candidate, errors: [] };
}
