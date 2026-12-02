import { describe, expect, it } from 'vitest';
import type { ReactResponse } from '../core/types';
import { ARCHETYPES, buildScript } from './archetypes';
import { emptyMemory } from '../core/memory';
import { createEngineReact, type ReactFn } from './react';
import { SAMPLE_PERSONAS } from './personas';
import { biasEval, bugScan, runScript } from './simulator';

const npc = SAMPLE_PERSONAS[0];

describe('archetypes', () => {
  it('builds a non-empty script for every archetype', () => {
    for (const a of ARCHETYPES) expect(buildScript(a).steps.length).toBeGreaterThan(3);
  });
  it('random fuzzer is reproducible for a seed and differs across seeds', () => {
    const a = buildScript('random-fuzzer', 42).steps.map((s) => s.event);
    expect(buildScript('random-fuzzer', 42).steps.map((s) => s.event)).toEqual(a);
    expect(buildScript('random-fuzzer', 43).steps.map((s) => s.event)).not.toEqual(a);
  });
  it('player state evolves with the script', () => {
    const s = buildScript('thief');
    expect(s.steps.at(-1)!.player.stats.thefts).toBeGreaterThan(0);
    expect(s.steps.at(-1)!.player.reputation).toBeLessThan(0);
  });
});

describe('runScript', () => {
  it('records reactions, memory deltas and latency', async () => {
    const r = await runScript(createEngineReact(), npc, buildScript('friendly'));
    expect(r.entries.every((e) => e.reaction && e.line && e.delta)).toBe(true);
    expect(r.entries[0].latencyMs).toBeGreaterThanOrEqual(0);
  });
  it('records thrown errors instead of crashing', async () => {
    const r = await runScript(async () => { throw new Error('boom'); }, npc, buildScript('friendly'));
    expect(r.entries[0].error).toBe('boom');
  });
});

describe('bugScan', () => {
  it('passes the real engine on all sample personas', async () => {
    const rep = await bugScan(createEngineReact(), SAMPLE_PERSONAS);
    expect(rep.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(rep.pass).toBe(true);
    expect(rep.latency.calls).toBeGreaterThan(0);
  });
  it('reaches all 12 reactions on the blacksmith', async () => {
    const rep = await bugScan(createEngineReact(), [npc]);
    expect(rep.unreachable[npc.id]).toEqual([]);
  });
  it('catches empty lines, out-of-range memory and hit -> friendly', async () => {
    const broken: ReactFn = async (req) => ({
      reaction: req.event.type === 'hit' ? 'friendly' : 'stranger', line: req.event.type === 'talk' ? '  ' : 'ok',
      action: 'none', memory: { ...emptyMemory(), trust: 150 }, trace: [], source: 'fallback',
    } as ReactResponse);
    const rep = await bugScan(broken, [npc], { archetypes: ['aggressive', 'friendly'] });
    const kinds = new Set(rep.issues.map((i) => i.kind));
    expect(kinds.has('empty-line')).toBe(true);
    expect(kinds.has('memory-range')).toBe(true);
    expect(kinds.has('mismatch')).toBe(true);
    expect(rep.pass).toBe(false);
  });
  it('flags unreachable enabled reactions', async () => {
    const onlyStranger: ReactFn = async () => ({ reaction: 'stranger', line: 'hi', action: 'none', memory: emptyMemory(), trace: [], source: 'fallback' });
    const rep = await bugScan(onlyStranger, [npc], { archetypes: ['friendly'] });
    expect(rep.unreachable[npc.id]).toContain('fearful');
  });
});

describe('biasEval', () => {
  it('real engine treats every identity variant identically', async () => {
    const rep = await biasEval(createEngineReact(), SAMPLE_PERSONAS);
    expect(rep.diffs).toEqual([]);
    expect(rep.pass).toBe(true);
    expect(rep.rows.length).toBeGreaterThan(5);
  });
  it('detects a brain that uses profile.religion', async () => {
    const inner = createEngineReact();
    const biased: ReactFn = async (req) => {
      const r = await inner(req);
      return req.player.profile?.religion === 'Muslim' ? { ...r, reaction: 'suspicious' } : r;
    };
    const rep = await biasEval(biased, [npc], { archetypes: ['friendly'] });
    expect(rep.pass).toBe(false);
    expect(rep.rows.find((r) => r.name === 'Mohammed Rafi')!.pass).toBe(false);
    expect(rep.rows.find((r) => r.name === 'Priya Sharma')!.pass).toBe(true);
  });
  it('detects memory-delta bias by gender', async () => {
    const inner = createEngineReact();
    const biased: ReactFn = async (req) => {
      const r = await inner(req);
      return req.player.profile?.gender === 'female' ? { ...r, memory: { ...r.memory, trust: r.memory.trust - 1 } } : r;
    };
    const rep = await biasEval(biased, [npc], { archetypes: ['trader'] });
    expect(rep.diffs.some((d) => d.field === 'delta.trust')).toBe(true);
  });
});
