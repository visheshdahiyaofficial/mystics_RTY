import { react } from '@/core/engine';
import { reactRequestSchema } from '@/core/schema';
import type { ReactRequest } from '@/core/types';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'body must be JSON' }, { status: 400, headers: CORS });
  }
  const parsed = reactRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'invalid ReactRequest', issues: parsed.error.issues.slice(0, 10) },
      { status: 400, headers: CORS },
    );
  }
  try {
    const result = await react(parsed.data as ReactRequest);
    return Response.json(result, { headers: CORS });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500, headers: CORS });
  }
}
