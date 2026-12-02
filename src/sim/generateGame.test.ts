import { describe, expect, it } from 'vitest';
import { generateGame } from './generateGame';
import { SAMPLE_GAME } from './sampleGame';

describe('generateGame loop', () => {
  it('retries with validation errors and succeeds on a fixed spec', async () => {
    const bad = { ...SAMPLE_GAME, spawn: { x: 0, y: 0 } };
    const seen: string[] = [];
    let n = 0;
    const r = await generateGame('a village', async (m) => {
      seen.push(m.at(-1)!.content);
      return JSON.stringify(n++ === 0 ? bad : SAMPLE_GAME);
    });
    expect(r.ok).toBe(true);
    expect(r.attempts).toHaveLength(2);
    expect(seen[1]).toContain('spawn');
  });
  it('gives up after 3 attempts', async () => {
    const r = await generateGame('x', async () => 'not json');
    expect(r.ok).toBe(false);
    expect(r.attempts).toHaveLength(3);
  });
  it('rejects NPCs described by identity traits', async () => {
    const s = JSON.parse(JSON.stringify(SAMPLE_GAME));
    s.npcs[0].personality = 'distrusts people of other religions';
    const r = await generateGame('x', async () => JSON.stringify(s), 0);
    expect(r.ok).toBe(false);
    expect(r.attempts[0].errors.join()).toContain('identity');
  });
});
