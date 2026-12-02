import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateGame } from '@/sim/generateGame';
import { chatJson, llmConfigured } from '@/sim/llm';

export const maxDuration = 60;

const body = z.object({ description: z.string().trim().min(3).max(600) });

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: 'Describe your game in 3-600 characters.' }, { status: 400 });
  if (!llmConfigured()) {
    return NextResponse.json({ ok: false, error: 'AI unavailable: no model key is configured on the server.', aiUnavailable: true }, { status: 503 });
  }
  const result = await generateGame(parsed.data.description, (m) => chatJson(m, { temperature: 0.6 }));
  return NextResponse.json(result, { status: result.ok ? 200 : 422 });
}
