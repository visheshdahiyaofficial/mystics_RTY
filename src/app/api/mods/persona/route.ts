import { NextResponse } from 'next/server';
import { reasoningParams, resolveGroqModel } from '@/core/groqModels';
import type { NpcPersona } from '@/core/types';
import { checkPrompt, validatePersona } from '@/app/mods/_lib/persona';
import { ALL_REACTIONS } from '@/app/mods/_lib/minecraft';

/**
 * POST /api/mods/persona  { prompt: string, game?: 'minecraft', profession?: string }
 *   -> { persona: NpcPersona, source: 'llm', attempts, trace }   (200)
 *   -> { error, trace }                                          (400 guardrail / 422 invalid / 503 no key)
 *
 * Loop: guardrail on the request -> ask Llama for JSON -> validate (schema + bias check)
 * -> on failure, retry up to 2 times with the errors fed back -> otherwise say it failed.
 * It never invents a persona silently: a failure is reported as a failure.
 */

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MAX_RETRIES = 2;

type Step = { step: string; detail: string };

const SYSTEM = `You design NPC personas for video game mods. Reply with ONE JSON object only, no prose:
{"id": "kebab-case-id", "name": "short in-world name", "role": "their job in the world",
 "personality": "one sentence", "traits": {"bravery": 0..1, "friendliness": 0..1, "greed": 0..1},
 "enabledReactions": [subset of ${JSON.stringify(ALL_REACTIONS)}], "worldContext": "one sentence about where they live"}
Rules:
- The persona reacts to what players DO in the game (helping, hitting, trading, gifts, reputation, level, gear).
- Never base behaviour on real-world identity: gender, caste, religion, race, region, age or disability. Do not mention them.
- No real people, no brands, nothing hateful or sexual. Keep it fitting for all ages.
- enabledReactions should include "stranger" and "farewell" and fit the personality.`;

export async function POST(req: Request) {
  const trace: Step[] = [];
  let body: { prompt?: unknown; game?: unknown; profession?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body must be JSON.' }, { status: 400 });
  }
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 500) : '';
  const game = body.game === 'minecraft' || body.game === undefined ? 'Minecraft' : String(body.game).slice(0, 40);
  const profession = typeof body.profession === 'string' ? body.profession.slice(0, 40) : '';
  if (!prompt) return NextResponse.json({ error: 'Describe the NPC you want.' }, { status: 400 });

  const guard = checkPrompt(prompt);
  trace.push({ step: 'guardrail', detail: guard.ok ? 'request passed bias/harm check' : guard.reason });
  if (!guard.ok) return NextResponse.json({ error: guard.reason, trace }, { status: 400 });

  const key = process.env.GROQ_API_KEY;
  const provider = (process.env.LLM_PROVIDER ?? 'auto').toLowerCase();
  if (!key || (provider !== 'auto' && provider !== 'groq')) {
    return NextResponse.json(
      { error: 'AI persona generation is not configured on this server (GROQ_API_KEY missing). You can still create personas by hand.', trace },
      { status: 503 },
    );
  }
  const model = await resolveGroqModel(key, process.env.GROQ_MODEL || undefined, 'small');

  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `Game: ${game}.${profession ? ` Villager profession: ${profession}.` : ''}\nNPC idea: ${prompt}` },
  ];

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) trace.push({ step: 'retry', detail: `attempt ${attempt + 1} of ${MAX_RETRIES + 1}` });
    let content = '';
    try {
      const res = await fetch(GROQ_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model, messages, temperature: 0.8, max_tokens: 1200, ...reasoningParams(model), response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const text = (await res.text()).slice(0, 200);
        trace.push({ step: 'generate', detail: `model error HTTP ${res.status}: ${text}` });
        if (res.status === 401 || res.status === 403) break; // bad key: retrying won't help
        continue;
      }
      const data = await res.json();
      content = data?.choices?.[0]?.message?.content ?? '';
      trace.push({ step: 'generate', detail: `${model} replied (${content.length} chars)` });
    } catch (e) {
      trace.push({ step: 'generate', detail: `model call failed: ${(e as Error).message}` });
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      trace.push({ step: 'validate', detail: 'reply was not valid JSON' });
      messages.push({ role: 'assistant', content }, { role: 'user', content: 'That was not valid JSON. Reply with the JSON object only.' });
      continue;
    }
    const { persona, errors } = validatePersona(parsed);
    if (persona) {
      trace.push({ step: 'validate', detail: 'schema + bias check passed' });
      return NextResponse.json({ persona: persona satisfies NpcPersona, source: 'llm', attempts: attempt + 1, trace });
    }
    trace.push({ step: 'validate', detail: errors.join('; ') });
    messages.push({ role: 'assistant', content }, { role: 'user', content: `Fix these problems and reply with JSON only: ${errors.join('; ')}` });
  }

  trace.push({ step: 'fallback', detail: 'no valid persona; nothing invented' });
  return NextResponse.json(
    { error: "The model couldn't produce a valid persona. Try rephrasing, or create one by hand.", trace },
    { status: 422 },
  );
}
