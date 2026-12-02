import { describe, expect, it } from 'vitest';
import { validateGameSpec } from './gamespec';
import { SAMPLE_GAME } from './sampleGame';

const clone = () => JSON.parse(JSON.stringify(SAMPLE_GAME));

describe('validateGameSpec', () => {
  it('accepts the sample game', () => {
    const r = validateGameSpec(SAMPLE_GAME);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });
  it('rejects schema problems with readable paths', () => {
    const s = clone(); s.npcs = s.npcs.slice(0, 2);
    const r = validateGameSpec(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toContain('npcs');
  });
  it('rejects bad map size', () => {
    const s = clone(); s.map[3] = '#..';
    const r = validateGameSpec(s);
    expect(!r.ok && r.errors[0]).toContain('row 3');
  });
  it('uses BFS to reject an NPC walled in', () => {
    const s = clone();
    // Mira's room (4,4)-(5,5) opens onto row 6; wall that row off under the room
    s.map[6] = '#..####.~~~......#';
    const r = validateGameSpec(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toContain('"mira"');
  });
  it('rejects an unreachable fetch item and an unknown quest target', () => {
    const s = clone();
    s.quests[1].itemPos = { x: 0, y: 0 };
    s.quests[0].target = 'nobody';
    const r = validateGameSpec(s);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join()).toContain('q2');
      expect(r.errors.join()).toContain('nobody');
    }
  });
  it('rejects an npc on a wall or on spawn', () => {
    const s = clone(); s.npcs[0].x = 0; s.npcs[1].x = 2; s.npcs[1].y = 9;
    const r = validateGameSpec(s);
    expect(!r.ok && r.errors.join()).toMatch(/not on a floor tile[\s\S]*spawn/);
  });
});
