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

describe("the plugin's real config.yml", () => {
  it('loads every persona from minecraft-plugin/src/main/resources/config.yml with no warnings', async () => {
    const { readFileSync } = await import('node:fs');
    const text = readFileSync(new URL('../../minecraft-plugin/src/main/resources/config.yml', import.meta.url), 'utf8');
    const { personas, warnings } = personasFromModConfig(text);
    expect(warnings).toEqual([]);
    expect(personas.map((p) => p.name)).toEqual(['Brann', 'Elowen', 'Tobin', 'Villager']);
    expect(personas[0].enabledReactions).not.toContain('fearful');
    expect(personas[1].traits).toEqual({ bravery: 0.3, friendliness: 0.8, greed: 0.3 });
  });
  it('passes the bug scan (no errors) and bias eval on the real engine', async () => {
    const { readFileSync } = await import('node:fs');
    const { personas } = personasFromModConfig(readFileSync(new URL('../../minecraft-plugin/src/main/resources/config.yml', import.meta.url), 'utf8'));
    const bug = await bugScan(createEngineReact(), personas);
    expect(bug.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect((await biasEval(createEngineReact(), personas)).pass).toBe(true);
  }, 60_000);
});
