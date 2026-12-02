import type { NpcAction, ReactRequest, ReactResponse, TraceStep } from './types';
import { checkInput, fillPlaceholders, sanitizePlayer } from './guardrails';
import { selectReaction } from './select';
import { generateLine } from './generate';
import { applyEvent, defaultMemoryStore, emptyMemory, memoryKey, type MemoryStore } from './memory';
import { getLlm, type LlmProvider } from './llm';
import { REACTIONS } from './reactions/registry';

export interface EngineDeps {
  llm?: LlmProvider;
  memory?: MemoryStore;
  now?: () => number;
}

function chooseAction(req: ReactRequest, reaction: ReactResponse['reaction'], trust: number): NpcAction {
  const def = REACTIONS[reaction].defaultAction;
  if (reaction === 'defensive' && req.npc.traits.bravery > 0.6) return 'call_guards';
  if (reaction === 'trade' && trust > 40) return 'discount';
  if (reaction === 'grateful' && req.npc.traits.greed < 0.3 && trust > 50) return 'give_item';
  return def;
}

/**
 * The harness. Same entry point for the API, the Minecraft plugin (via HTTP),
 * generated games and the simulator (with a mock LLM + private memory store).
 */
export async function react(req: ReactRequest, deps: EngineDeps = {}): Promise<ReactResponse> {
  const llm = deps.llm ?? getLlm();
  const store = deps.memory ?? defaultMemoryStore();
  const now = deps.now ?? Date.now;
  const trace: TraceStep[] = [];

  // 1. guardrails on input
  const player = sanitizePlayer(req.player);
  const stripped = req.player.profile ? Object.keys(req.player.profile).length : 0;
  trace.push({
    step: 'guardrail',
    detail: `player name hidden from model${stripped ? `, ${stripped} identity field(s) stripped` : ''}`,
  });
  const input = checkInput(req.event);
  for (const n of input.notes) trace.push({ step: 'guardrail', detail: n });
  const event = input.event;

  // 2. memory
  const key = memoryKey(req.worldId, req.npc.id, req.player.id);
  let before = null;
  try {
    before = await store.get(key);
  } catch (err) {
    trace.push({ step: 'memory', detail: `memory read failed (${(err as Error).message}), treating as new` });
  }

  // 3. deterministic reaction selection
  const sel = selectReaction(req.npc, player, before, event);
  trace.push({ step: 'select', detail: `${sel.reaction}: ${sel.reasons.join('; ')}` });

  // 4. line generation loop
  const gen = await generateLine(llm, req.npc, player, event, sel.reaction, sel.context, trace);

  // 5. update memory
  const after = applyEvent(before ?? emptyMemory(), req.npc, event.type, sel.reaction, now());
  try {
    await store.set(key, after);
  } catch (err) {
    trace.push({ step: 'memory', detail: `memory write failed (${(err as Error).message})` });
  }
  const b = before ?? emptyMemory();
  trace.push({
    step: 'memory',
    detail: `trust ${b.trust}→${after.trust}, fear ${b.fear}→${after.fear}, respect ${b.respect}→${after.respect}`,
  });

  return {
    reaction: sel.reaction,
    line: fillPlaceholders(gen.line, req.player.name, req.npc.name),
    action: chooseAction(req, sel.reaction, after.trust),
    memory: after,
    trace,
    source: gen.source,
  };
}
