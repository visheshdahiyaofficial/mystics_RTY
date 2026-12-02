import type { GameEvent, NpcPersona, ReactionId, TraceStep } from './types';
import type { ChatMessage, LlmProvider } from './llm';
import type { SanitizedPlayer } from './guardrails';
import { validateLine } from './guardrails';
import { REACTIONS } from './reactions/registry';

const MAX_RETRIES = 2;

function systemPrompt(): string {
  return [
    'You write ONE short line of in-game dialogue for a video game NPC.',
    'Rules:',
    '- Stay in character and match the requested reaction and tone exactly.',
    '- 1-2 sentences, under 200 characters. No narration, no stage directions, no emojis.',
    '- Refer to the player only as {player} (literally) if you use their name.',
    '- Base the reaction ONLY on in-game actions, stats and memory given. Never mention or guess gender, religion, caste, race, region, age or disability.',
    '- No real-world facts, links, slurs or threats of real-world harm. Game-world threats like calling the guards are fine.',
    '- Never invent past events. Only refer to things listed under Memory or Recent actions; if there is no memory, do not claim to know the player.',
    '- Reply as JSON: {"line": "..."}',
  ].join('\n');
}

function userPrompt(
  npc: NpcPersona,
  player: SanitizedPlayer,
  event: GameEvent,
  reaction: ReactionId,
  context: string[],
): string {
  const def = REACTIONS[reaction];
  const stats = Object.entries(player.stats)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
  return [
    `NPC: ${npc.name}, ${npc.role}. Personality: ${npc.personality}.`,
    `Traits (0-1): bravery ${npc.traits.bravery}, friendliness ${npc.traits.friendliness}, greed ${npc.traits.greed}.`,
    npc.worldContext ? `World: ${npc.worldContext}` : '',
    `Player: level ${player.level}, health ${player.healthPct}%, reputation ${player.reputation}, armor tier ${player.armorTier}/5, holding ${player.heldItem ?? 'nothing'}. Stats: ${stats || 'none'}. Recent actions: ${player.recentActions.join(', ') || 'none'}.`,
    `What just happened: player did "${event.type}"${event.item ? ` with ${event.item}` : ''}${event.text ? ` and said: "${event.text}"` : ''}.`,
    ...context,
    `REACTION: ${def.label} — ${def.when}`,
    `TONE: ${def.tone}`,
    ...def.templates.map((t) => `- EXAMPLE: ${t}`),
  ]
    .filter(Boolean)
    .join('\n');
}

function parseLine(raw: string): string {
  try {
    const obj = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as { line?: unknown };
    if (typeof obj.line === 'string') return obj.line.trim();
  } catch {
    /* fall through */
  }
  return raw.replace(/^["']|["']$/g, '').trim();
}

function pickTemplate(reaction: ReactionId, seed: string): string {
  const t = REACTIONS[reaction].templates;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return t[h % t.length];
}

export interface Generated {
  line: string;
  source: 'llm' | 'fallback';
}

/** Generate -> validate -> retry with the failure reason -> template fallback. */
export async function generateLine(
  llm: LlmProvider,
  npc: NpcPersona,
  player: SanitizedPlayer,
  event: GameEvent,
  reaction: ReactionId,
  context: string[],
  trace: TraceStep[],
): Promise<Generated> {
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt() },
    { role: 'user', content: userPrompt(npc, player, event, reaction, context) },
  ];

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const raw = await llm.complete(messages, { json: true, temperature: 0.8 - attempt * 0.2 });
      const line = parseLine(raw);
      trace.push({ step: 'generate', detail: `${llm.name}${llm.model ? ` (${llm.model})` : ''} attempt ${attempt + 1}: "${line}"` });
      const check = validateLine(line, reaction);
      if (check.ok) {
        trace.push({ step: 'validate', detail: 'passed: length, safety, no protected traits, tone fits' });
        return { line, source: llm.name === 'mock' ? 'fallback' : 'llm' };
      }
      trace.push({ step: 'validate', detail: `failed: ${check.reason}` });
      if (attempt < MAX_RETRIES) {
        trace.push({ step: 'retry', detail: `asking again with the failure reason` });
        messages.push(
          { role: 'assistant', content: raw },
          { role: 'user', content: `That line was rejected: ${check.reason}. Write a different line that follows the rules. JSON only.` },
        );
      }
    } catch (err) {
      trace.push({ step: 'generate', detail: `${llm.name} error: ${(err as Error).message}` });
      break;
    }
  }

  const line = pickTemplate(reaction, `${npc.id}:${event.type}:${player.level}`);
  trace.push({ step: 'fallback', detail: `using a safe template line for ${reaction}` });
  return { line, source: 'fallback' };
}
