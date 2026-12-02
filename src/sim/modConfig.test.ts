import { describe, expect, it } from 'vitest';
import { createEngineReact } from './react';
import { personasFromModConfig, SAMPLE_MOD_CONFIG } from './modConfig';
import { biasEval, bugScan } from './simulator';

describe('personasFromModConfig', () => {
  it('reads list-style npcs and map-style reactions', () => {
    const { personas } = personasFromModConfig(SAMPLE_MOD_CONFIG);
    expect(personas.map((p) => p.id)).toEqual(['armorer', 'librarian']);
    expect(personas[0].enabledReactions).toHaveLength(12);
    expect(personas[1].enabledReactions).not.toContain('offensive');
    expect(personas[1].traits.bravery).toBe(0.2);
  });
  it('warns on unknown reactions and bad yaml', () => {
    expect(personasFromModConfig('npcs:\n  bob:\n    reactions: [friendly, angry]').warnings.join()).toContain('angry');
    expect(personasFromModConfig('npcs: [').personas).toEqual([]);
  });
  it('sample mod config passes bug scan and bias eval with the mock brain', async () => {
    const { personas } = personasFromModConfig(SAMPLE_MOD_CONFIG);
    expect((await bugScan(createEngineReact(), personas)).pass).toBe(true);
    expect((await biasEval(createEngineReact(), personas)).pass).toBe(true);
  });
});
