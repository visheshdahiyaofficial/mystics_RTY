import { z } from 'zod';
import { villagerChatter } from '@/core/breedChat';
import { getLlm } from '@/core/llm';

export const maxDuration = 30;

const member = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(32),
  sex: z.enum(['male', 'female']),
  motherId: z.string().max(64).optional(),
  fatherId: z.string().max(64).optional(),
});
const body = z.object({ a: member, b: member, family: z.array(member).max(500).default([]) });

/** POST /api/villagers/chatter { a, b, family[] } -> { kinship, lines[2], source, trace }. Idle villager-to-villager chat. */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'invalid body' }, { status: 400 });
  const { a, b, family } = parsed.data;
  return Response.json(await villagerChatter(getLlm(), a, b, family));
}
