/**
 * Family trees for NPCs that breed (e.g. Minecraft villagers).
 * Works out how two NPCs are related from their recorded parents, and how
 * absurd the family tree is getting, so dialogue can escalate the comedy.
 */

export type Sex = 'male' | 'female';

export interface FamilyMember {
  id: string;
  name: string;
  sex: Sex;
  motherId?: string;
  fatherId?: string;
}

export interface Kinship {
  /** Gender-neutral relationship of B to A, e.g. "first cousins", "parent and child", "strangers". */
  label: string;
  /** 0 = unrelated ... 5 = family tree is a circle. */
  absurdity: number;
  /** Ancestors both share (closest first). */
  commonAncestors: string[];
  /** How many ancestors appear more than once in the pair's combined tree. */
  tangles: number;
  /** Fun facts about what the baby will be to its own family. */
  babyFacts: string[];
}

const MAX_DEPTH = 6;

/** id -> shortest depth (1 = parent) and number of distinct paths. */
function ancestors(id: string, tree: Map<string, FamilyMember>): Map<string, { depth: number; paths: number }> {
  const out = new Map<string, { depth: number; paths: number }>();
  let frontier: string[] = [id];
  for (let depth = 1; depth <= MAX_DEPTH && frontier.length; depth++) {
    const next: string[] = [];
    for (const cur of frontier) {
      const m = tree.get(cur);
      if (!m) continue;
      for (const p of [m.motherId, m.fatherId]) {
        if (!p) continue;
        const seen = out.get(p);
        if (seen) seen.paths++;
        else out.set(p, { depth, paths: 1 });
        next.push(p);
      }
    }
    frontier = next;
  }
  return out;
}

const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

function cousinLabel(da: number, db: number): string {
  const degree = Math.min(da, db) - 1;
  const removed = Math.abs(da - db);
  return `${ORD[degree] ?? `${degree}th`} cousins${removed ? ` ${times(removed)} removed` : ''}`;
}

function directLabel(depth: number): string {
  if (depth === 1) return 'parent and child';
  if (depth === 2) return 'grandparent and grandchild';
  return `${'great-'.repeat(depth - 2)}grandparent and great-grandchild`.replace('great-grandchild', depth > 2 ? `${'great-'.repeat(depth - 2)}grandchild` : 'grandchild');
}

export function kinship(a: FamilyMember, b: FamilyMember, family: FamilyMember[]): Kinship {
  const tree = new Map(family.map((m) => [m.id, m]));
  tree.set(a.id, a);
  tree.set(b.id, b);
  const ancA = ancestors(a.id, tree);
  const ancB = ancestors(b.id, tree);
  const name = (id: string) => tree.get(id)?.name ?? 'someone';

  let tangles = 0;
  for (const v of ancA.values()) if (v.paths > 1) tangles++;
  for (const v of ancB.values()) if (v.paths > 1) tangles++;

  const common = [...ancA.keys()]
    .filter((id) => ancB.has(id))
    .map((id) => ({ id, da: ancA.get(id)!.depth, db: ancB.get(id)!.depth, paths: ancA.get(id)!.paths * ancB.get(id)!.paths }))
    .sort((x, y) => x.da + x.db - (y.da + y.db));
  tangles += common.filter((c) => c.paths > 1).length;

  let label = 'strangers';
  let absurdity = 0;
  const facts: string[] = [];

  if (ancB.has(a.id) || ancA.has(b.id)) {
    const depth = ancB.get(a.id)?.depth ?? ancA.get(b.id)!.depth;
    label = directLabel(depth);
    absurdity = 5;
    facts.push(depth === 1 ? 'the baby will be its own sibling AND its own grandchild' : 'the baby will be its own great-aunt-or-uncle, roughly');
  } else if (common.length) {
    const c = common[0];
    if (c.da === 1 && c.db === 1) {
      const both = a.motherId && a.motherId === b.motherId && a.fatherId && a.fatherId === b.fatherId;
      label = both ? 'siblings' : 'half-siblings';
      absurdity = both ? 5 : 4;
      facts.push('the baby will also be its own cousin', 'the baby gets exactly two grandparents instead of four');
    } else if (Math.min(c.da, c.db) === 1) {
      label = c.da + c.db === 3 ? 'aunt-or-uncle and niece-or-nephew' : 'great-aunt-or-uncle and grand-niece-or-nephew';
      absurdity = 4;
      facts.push("the baby's parent is also its great-aunt-or-uncle");
    } else {
      label = cousinLabel(c.da, c.db);
      const degree = Math.min(c.da, c.db) - 1;
      absurdity = degree === 1 ? 3 : degree === 2 ? 2 : 1;
      facts.push(`the baby will be its own ${ORD[degree] ?? ''} cousin, sort of`.replace('  ', ' '));
    }
    if (common.length > 2) facts.push(`they share ${common.length} ancestors, including ${name(common[0].id)}`);
  }
  if (tangles >= 2) {
    absurdity = Math.min(5, absurdity + 1);
    facts.push(`the family tree has looped back on itself ${tangles} times; it is now a family wreath`);
  }

  return { label, absurdity, commonAncestors: common.slice(0, 4).map((c) => name(c.id)), tangles, babyFacts: facts };
}
