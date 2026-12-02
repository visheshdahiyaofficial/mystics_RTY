import { z } from 'zod';
import { breedConversation } from '@/core/breedChat';
import { getLlm } from '@/core/llm';

export const maxDuration = 30;

const member = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(32),
  sex: z.enum(['male', 'female']),
  motherId: z.string().max(64).optional(),
  fatherId: z.string().max(64).optional(),
});
const body = z.object({
  a: member,
  b: member,
  family: z.array(member).max(500).default([]),
});

/**
 * POST /api/villagers/breed  { a, b, family[] }  ->  { kinship, lines[4], source, trace }
 * Used by the ABSURD VILLAGER BREEDING Paper plugin.
 */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'invalid body', issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const { a, b, family } = parsed.data;
  if (a.sex === b.sex) return Response.json({ error: 'only a male and a female villager can breed' }, { status: 422 });
  const chat = await breedConversation(getLlm(), a, b, family);
  return Response.json(chat);
}
