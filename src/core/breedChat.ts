import { kinship, type FamilyMember, type Kinship } from './family';
import { validateLine } from './guardrails';
import type { ChatMessage, LlmProvider } from './llm';
import type { TraceStep } from './types';

export interface BreedLine {
  speaker: 'a' | 'b';
  text: string;
}

export interface BreedChat {
  kinship: Kinship;
  lines: BreedLine[];
  source: 'llm' | 'fallback';
  trace: TraceStep[];
}

/** Keeps it all-ages: nothing romantic or sexual, just family-tree confusion. */
const NOT_PG = /\b(sex|sexy|kiss|kissing|bed|naked|nude|incest|inbred|inbreeding|hot|romance|romantic|lover|love life|make love|horny|seduce|flirt)\b/i;
const MAX_LINE = 80;

const TEMPLATES: string[][] = [
  // 0 strangers
  ['Hrmm. Nice to meet you, {b}.', 'Hrm! Likewise, {a}. Lovely emeralds.', 'Shall we start a family?', 'Hrmm. Fresh family tree! Smells like oak.'],
  // 1 distant
  ['Hrmm, {b}... your nose looks familiar.', 'Everyone in this village has that nose.', 'Should we check the family tree?', 'Too many branches. Let it grow, hrm.'],
  // 2 second cousins
  ['Wait. Is your grandma {c}?', 'Hrm. Is YOUR grandma {c}?', 'So we are {rel}...', 'Family reunions just got very efficient.'],
  // 3 first cousins
  ['{b}, we are {rel}.', 'Hrmm. Our baby will be its own cousin.', 'Fewer birthday cards to buy, at least.', 'The village librarian just fainted.'],
  // 4 close
  ['Hrm... {b}, you are also my relative.', 'We are {rel}. Is that a problem?', 'The family tree is now a family bush.', 'Grandma {c} would have so many questions.'],
  // 5 circle
  ['{b}... the tree says we are {rel}.', 'Hrmm. The family tree is a circle now.', 'Our baby will be its own grandparent.', 'The cartographer refuses to draw this.'],
];

function fill(t: string, a: FamilyMember, b: FamilyMember, k: Kinship): string {
  return t
    .replaceAll('{a}', a.name)
    .replaceAll('{b}', b.name)
    .replaceAll('{rel}', k.label)
    .replaceAll('{c}', k.commonAncestors[0] ?? 'Hilda');
}

function checkLine(text: string): string | null {
  if (!text.trim()) return 'empty line';
  if (text.length > MAX_LINE) return `line longer than ${MAX_LINE} characters`;
  if (NOT_PG.test(text)) return 'not all-ages';
  const v = validateLine(text, 'curious');
  return v.ok ? null : v.reason ?? 'rejected';
}

const SYSTEM = [
  'You write a tiny comedic conversation between two Minecraft villagers who are about to have a baby villager.',
  'It appears as speech bubbles over their heads, so each line must be under 70 characters.',
  'Style: villager "hrmm" noises, deadpan, absurd, family-friendly (all ages).',
  'The joke is the confusing family tree. The more absurd the tree, the more absurd and self-aware the jokes.',
  'Rules: nothing romantic or sexual, no kissing, no gender jokes, no real people, no slurs. Do not say "incest".',
  'Use only the family facts given; never invent other relatives or events.',
  'Reply as JSON: {"lines": [{"speaker": "a", "text": "..."}, {"speaker": "b", "text": "..."}, ...]} with exactly 4 lines, alternating a, b, a, b.',
].join('\n');

/** Kinship (rules) -> conversation (LLM) -> validate every line -> retry -> template fallback. */
export async function breedConversation(
  llm: LlmProvider,
  a: FamilyMember,
  b: FamilyMember,
  family: FamilyMember[],
): Promise<BreedChat> {
  const k = kinship(a, b, family);
  const trace: TraceStep[] = [
    { step: 'select', detail: `${a.name} + ${b.name}: ${k.label}, absurdity ${k.absurdity}/5, ${k.tangles} tangles` },
  ];
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content: [
        `Villager a: ${a.name}. Villager b: ${b.name}.`,
        `How they are related: ${k.label}.`,
        k.commonAncestors.length ? `Shared ancestors: ${k.commonAncestors.join(', ')}.` : 'They share no ancestors.',
        k.babyFacts.length ? `Family facts: ${k.babyFacts.join('; ')}.` : '',
        `Absurdity level: ${k.absurdity} of 5 (0 = a normal sweet first meeting, 5 = the family tree is a circle and everyone knows it).`,
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  if (llm.name !== 'mock') {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const raw = await llm.complete(messages, { json: true, temperature: 0.9 });
        const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as { lines?: BreedLine[] };
        const lines = (parsed.lines ?? []).slice(0, 4).map((l, i) => ({
          speaker: (i % 2 === 0 ? 'a' : 'b') as 'a' | 'b',
          text: String(l.text ?? '').trim(),
        }));
        trace.push({ step: 'generate', detail: `${llm.name} attempt ${attempt + 1}: ${lines.length} lines` });
        const problems = lines.length < 4 ? ['fewer than 4 lines'] : lines.map((l) => checkLine(l.text)).filter((x): x is string => !!x);
        if (!problems.length) {
          trace.push({ step: 'validate', detail: 'passed: length, all-ages, no protected traits' });
          return { kinship: k, lines, source: 'llm', trace };
        }
        trace.push({ step: 'validate', detail: `failed: ${problems.join('; ')}` });
        messages.push(
          { role: 'assistant', content: raw },
          { role: 'user', content: `Rejected: ${problems.join('; ')}. Write 4 new lines that follow the rules. JSON only.` },
        );
        trace.push({ step: 'retry', detail: 'asking again with the reasons' });
      } catch (err) {
        trace.push({ step: 'generate', detail: `error: ${(err as Error).message}` });
        break;
      }
    }
  }
  trace.push({ step: 'fallback', detail: `template conversation for absurdity ${k.absurdity}` });
  const lines = TEMPLATES[k.absurdity].map((t, i) => ({ speaker: (i % 2 === 0 ? 'a' : 'b') as 'a' | 'b', text: fill(t, a, b, k) }));
  return { kinship: k, lines, source: 'fallback', trace };
}

const CHATTER_TEMPLATES: string[][] = [
  ['Hrmm. Nice weather for emeralds.', 'Hrm. The iron golem looks bored again.'],
  ['Hrmm, {b}, did you see the zombie last night?', 'Hrm! I hid in the bell tower. Very brave.'],
  ['{b}, Grandma {c} says hello.', 'Hrmm. She is also MY grandma, {a}.'],
  ['Hrmm... {b}, how are we related again?', 'Do not ask. The librarian cried last time.'],
];

/** Two villagers chatting idly. Relationship (from the family tree) flavours the small talk. */
export async function villagerChatter(
  llm: LlmProvider,
  a: FamilyMember,
  b: FamilyMember,
  family: FamilyMember[],
): Promise<BreedChat> {
  const k = kinship(a, b, family);
  const trace: TraceStep[] = [{ step: 'select', detail: `${a.name} & ${b.name}: ${k.label}` }];
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: [
        'Write a 2-line idle chat between two Minecraft villagers passing each other in the village.',
        'Speech bubbles: each line under 70 characters. Villager "hrmm" noises, deadpan, funny, all ages.',
        'Topics: emeralds, crops, zombies, iron golems, the weather, the player, their family tree.',
        'If they are related, they may joke about how confusing the family tree is. Nothing romantic or sexual, no gender jokes.',
        'Reply as JSON: {"lines": [{"speaker": "a", "text": "..."}, {"speaker": "b", "text": "..."}]}',
      ].join('\n'),
    },
    { role: 'user', content: `a: ${a.name}. b: ${b.name}. Related as: ${k.label}${k.commonAncestors.length ? ` (shared ancestors: ${k.commonAncestors.join(', ')})` : ''}.` },
  ];
  if (llm.name !== 'mock') {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await llm.complete(messages, { json: true, temperature: 1 });
        const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as { lines?: BreedLine[] };
        const lines = (parsed.lines ?? []).slice(0, 2).map((l, i) => ({ speaker: (i === 0 ? 'a' : 'b') as 'a' | 'b', text: String(l.text ?? '').trim() }));
        const problems = lines.length < 2 ? ['fewer than 2 lines'] : lines.map((l) => checkLine(l.text)).filter((x): x is string => !!x);
        trace.push({ step: 'validate', detail: problems.length ? `failed: ${problems.join('; ')}` : 'passed' });
        if (!problems.length) return { kinship: k, lines, source: 'llm', trace };
        messages.push({ role: 'assistant', content: raw }, { role: 'user', content: `Rejected: ${problems.join('; ')}. Try again, JSON only.` });
      } catch (err) {
        trace.push({ step: 'generate', detail: `error: ${(err as Error).message}` });
        break;
      }
    }
  }
  trace.push({ step: 'fallback', detail: 'template chatter' });
  const t = CHATTER_TEMPLATES[k.absurdity >= 3 ? 3 : k.absurdity >= 1 ? 2 : Math.floor(Math.random() * 2)];
  return { kinship: k, lines: t.map((x, i) => ({ speaker: (i === 0 ? 'a' : 'b') as 'a' | 'b', text: fill(x, a, b, k) })), source: 'fallback', trace };
}
