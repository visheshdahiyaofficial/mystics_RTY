import { listReactions } from '@/core/reactions/registry';
import { PRESET_NPCS } from '@/core/presets';
import { getLlm } from '@/core/llm';
import { connection } from 'next/server';
import { listModels } from '@/core/groqModels';

/** Reaction registry + preset NPCs, for the Mod Builder, Game Builder and Lab. */
export async function GET() {
  await connection(); // read env at request time, not build time
  const llm = getLlm();
  const model = 'ensureModel' in llm ? await (llm as { ensureModel(): Promise<string> }).ensureModel() : llm.model;
  return Response.json(
    {
      provider: llm.name,
      model: model ?? null,
      availableModels: process.env.GROQ_API_KEY ? await listModels(process.env.GROQ_API_KEY).catch(() => []) : [],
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
