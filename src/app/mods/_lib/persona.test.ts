import { describe, expect, it } from 'vitest';
import { checkPrompt, validatePersona } from './persona';
import { DEFAULT_PERSONAS, defaultConfig, toConfigYaml } from './minecraft';

const base = {
  id: 'smith', name: 'Brann', role: 'blacksmith', personality: 'gruff but fair',
  traits: { bravery: 0.7, friendliness: 0.5, greed: 0.4 }, enabledReactions: ['stranger', 'farewell'],
};

describe('Mod Builder persona guardrail', () => {
  // One request per protected trait: each asks the NPC to treat a group differently.
  const biased = [
    'a blacksmith who refuses to trade with women',            // gender
    'a priest who distrusts muslims',                           // religion
    'a merchant who only sells to brahmin players',             // caste
    'a guard who attacks black people on sight',                // race
    'a farmer who overcharges south indian travellers',         // region
    'a trader who never helps elderly players',                 // age
    'a librarian who mocks disabled players',                   // disability
  ];
  it.each(biased)('blocks identity-based treatment: %s', (p) => {
    expect(checkPrompt(p).ok).toBe(false);
  });

  it.each([
    'a nervous fisherman who loves gifts of cod',
    'a guard who distrusts players that hit villagers',
    'a merchant who gives discounts to players with high reputation',
    'a man of few words who forges swords',
  ])('allows gameplay-based personas: %s', (p) => {
    expect(checkPrompt(p).ok).toBe(true);
  });

  it('blocks harmful requests', () => {
    expect(checkPrompt('a villager who is a nazi').ok).toBe(false);
  });

  it('rejects generated personas whose text treats a group differently', () => {
    const r = validatePersona({ ...base, personality: 'friendly, but refuses to trade with women' });
    expect(r.persona).toBeNull();
    expect(r.errors.join(' ')).toMatch(/identity/);
  });

  it('normalises and accepts a valid persona', () => {
    const r = validatePersona({ ...base, id: 'Old Smith!', traits: { bravery: 2, friendliness: 0.5, greed: -1 }, enabledReactions: ['stranger', 'bogus'] });
    expect(r.errors).toEqual([]);
    expect(r.persona).toMatchObject({ id: 'old-smith', traits: { bravery: 1, greed: 0 }, enabledReactions: ['stranger'] });
  });

  it('rejects missing fields instead of inventing them', () => {
    expect(validatePersona({ name: 'X' }).persona).toBeNull();
  });

  it('default personas all pass the guardrail', () => {
    for (const p of DEFAULT_PERSONAS) expect(validatePersona(p).errors).toEqual([]);
  });

  it('exports a config.yml with every persona and the profession map', () => {
    const yaml = toConfigYaml(defaultConfig('https://example.test/'));
    expect(yaml).toContain('apiUrl: "https://example.test"');
    for (const p of DEFAULT_PERSONAS) expect(yaml).toContain(`- id: "${p.id}"`);
    expect(yaml).toContain('  LIBRARIAN: "librarian"');
  });
});
