// Generate -> validate (zod + BFS) -> retry-with-errors loop for GameSpecs.
import { GAMESPEC_PROMPT, validateGameSpec, type GameSpec } from './gamespec';
import type { ChatMessage } from './llm';

export interface GenAttempt { attempt: number; ok: boolean; errors: string[] }
export type GenResult =
  | { ok: true; spec: GameSpec; attempts: GenAttempt[] }
  | { ok: false; attempts: GenAttempt[]; error: string };

const BANNED = /\b(gender|religio|caste|race|racial|ethnic)/i;

/** Extra guardrail: NPC text must not lean on identity traits. */
export function identityLint(spec: GameSpec): string[] {
  const errs: string[] = [];
  for (const n of spec.npcs) {
    const text = `${n.role} ${n.personality} ${n.worldContext ?? ''}`;
    if (BANNED.test(text)) errs.push(`npc "${n.id}" description mentions identity traits; describe personality and job only`);
  }
  return errs;
}

export async function generateGame(
  description: string,
  chat: (m: ChatMessage[]) => Promise<string>,
  maxRetries = 2,
): Promise<GenResult> {
  const messages: ChatMessage[] = [
    { role: 'system', content: `You design tiny top-down RPG levels as JSON. ${GAMESPEC_PROMPT}` },
    { role: 'user', content: `Game idea: ${description.slice(0, 600)}` },
  ];
  const attempts: GenAttempt[] = [];
  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    let raw: string;
    try {
      raw = await chat(messages);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      attempts.push({ attempt, ok: false, errors: [msg] });
      return { ok: false, attempts, error: msg };
    }
    let json: unknown;
    let errors: string[] = [];
    try { json = JSON.parse(raw); } catch { errors = ['response was not valid JSON']; }
    if (!errors.length) {
      const v = validateGameSpec(json);
      if (v.ok) errors = identityLint(v.spec);
      else errors = v.errors;
      if (v.ok && !errors.length) {
        attempts.push({ attempt, ok: true, errors: [] });
        return { ok: true, spec: v.spec, attempts };
      }
    }
    attempts.push({ attempt, ok: false, errors });
    messages.push({ role: 'assistant', content: raw.slice(0, 6000) });
    messages.push({ role: 'user', content: `That spec failed validation:\n- ${errors.join('\n- ')}\nFix every error and return the full corrected JSON only.` });
  }
  return { ok: false, attempts, error: `no valid game after ${maxRetries + 1} attempts` };
}
