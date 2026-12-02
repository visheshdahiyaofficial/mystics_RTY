import { listReactions } from '@/core/reactions/registry';
import { PRESET_NPCS } from '@/core/presets';
import { getLlm } from '@/core/llm';
import { connection } from 'next/server';

/** Reaction registry + preset NPCs, for the Mod Builder, Game Builder and Lab. */
export async function GET() {
  await connection(); // read env at request time, not build time
  return Response.json(
    {
      provider: getLlm().name,
      reactions: listReactions().map(({ id, label, when, tone, defaultAction }) => ({
        id,
        label,
        when,
        tone,
        defaultAction,
      })),
      presets: PRESET_NPCS,
    },
    { headers: { 'Access-Control-Allow-Origin': '*' } },
  );
}
