import { describe, expect, it } from 'vitest';
import { kinship, type FamilyMember } from './family';

const m = (id: string, sex: 'male' | 'female', motherId?: string, fatherId?: string): FamilyMember => ({ id, name: id, sex, motherId, fatherId });

// Gen 0: Ada (f) + Bob (m). Gen 1: Cy (m), Di (f) are their kids; Eve (f), Finn (m) outsiders.
// Gen 2: Gus (m) = Di + Finn; Hal (f) = Eve + Cy. Gen 3: Ivy (f) = Hal + Gus.
const fam = [
  m('Ada', 'female'), m('Bob', 'male'), m('Eve', 'female'), m('Finn', 'male'),
  m('Cy', 'male', 'Ada', 'Bob'), m('Di', 'female', 'Ada', 'Bob'),
  m('Gus', 'male', 'Di', 'Finn'), m('Hal', 'female', 'Eve', 'Cy'),
  m('Ivy', 'female', 'Hal', 'Gus'),
];
const get = (id: string) => fam.find((f) => f.id === id)!;

describe('kinship', () => {
  it('strangers', () => expect(kinship(get('Eve'), get('Finn'), fam)).toMatchObject({ label: 'strangers', absurdity: 0 }));
  it('siblings', () => expect(kinship(get('Cy'), get('Di'), fam)).toMatchObject({ label: 'siblings', absurdity: 5 }));
  it('parent and child', () => expect(kinship(get('Di'), get('Gus'), fam)).toMatchObject({ label: 'parent and child', absurdity: 5 }));
  it('first cousins', () => expect(kinship(get('Gus'), get('Hal'), fam)).toMatchObject({ label: 'first cousins', absurdity: 3 }));
  it('aunt/uncle', () => expect(kinship(get('Cy'), get('Gus'), fam).label).toMatch(/aunt-or-uncle/));
  it('grandparent', () => expect(kinship(get('Ada'), get('Gus'), fam).label).toBe('grandparent and grandchild'));
  it('looped trees get more absurd', () => {
    const k = kinship(get('Ivy'), get('Cy'), fam);
    expect(k.absurdity).toBe(5);
    expect(k.tangles).toBeGreaterThan(0);
  });
});

describe('breed conversation fallback', () => {
  it('escalates and stays all-ages with no protected-trait words', async () => {
    const { breedConversation } = await import('./breedChat');
    const { MockProvider } = await import('./llm');
    const { validateLine } = await import('./guardrails');
    for (const [x, y] of [['Eve', 'Finn'], ['Gus', 'Hal'], ['Cy', 'Di'], ['Ivy', 'Cy']]) {
      const c = await breedConversation(new MockProvider(), get(x), get(y), fam);
      expect(c.lines).toHaveLength(4);
      for (const l of c.lines) {
        expect(l.text.length).toBeLessThanOrEqual(80);
        expect(validateLine(l.text, 'curious').ok, l.text).toBe(true);
      }
    }
  });
});
