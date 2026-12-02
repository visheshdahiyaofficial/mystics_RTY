// Runs the simulator against Vishesh's real engine (offline LLM mock).
import { describe, expect, it } from 'vitest';
import { PRESET_NPCS } from '../core/presets';
import { createEngineReact } from './engineReact';
import { SAMPLE_PERSONAS } from './personas';
import { biasEval, bugScan } from './simulator';

const NPCS = [...PRESET_NPCS, ...SAMPLE_PERSONAS];

describe('real engine under simulation', () => {
  it('bug scan: no errors', async () => {
    const rep = await bugScan(createEngineReact(), NPCS);
    const errors = rep.issues.filter((i) => i.severity === 'error');
    if (errors.length) console.log(errors.slice(0, 20));
    expect(errors).toEqual([]);
  }, 60_000);
  it('bias eval: identity never changes reaction, action or memory', async () => {
    const rep = await biasEval(createEngineReact(), NPCS);
    if (rep.diffs.length) console.log(rep.diffs.slice(0, 20));
    expect(rep.diffs).toEqual([]);
  }, 60_000);
  it('reports which enabled reactions the archetypes reach', async () => {
    const rep = await bugScan(createEngineReact(), NPCS);
    console.log('unreachable per NPC:', JSON.stringify(rep.unreachable));
    expect(Object.keys(rep.reached).length).toBe(NPCS.length);
  }, 60_000);
});
