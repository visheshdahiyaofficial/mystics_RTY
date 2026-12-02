import Link from 'next/link';
import { listReactions } from '@/core/reactions/registry';

const TOOLS = [
  { href: '/playground', title: 'NPC Playground', body: 'Meet an NPC, then talk, trade, gift, insult, hit or threaten them. Watch the reaction, memory and harness trace.' },
  { href: '/mods', title: 'Mod Builder', body: 'Turn villagers in an existing game (Minecraft) into Smart NPCs. Design personas, download the mod config.' },
  { href: '/games', title: 'Game Builder', body: 'Describe a small game. Agents build the map, NPCs and quests, all powered by the Smart NPC brain.' },
  { href: '/absurd-villagers', title: 'Use case: ABSURD VILLAGER BREEDING', body: 'A Minecraft mod built on the library: villagers with family trees whose breeding conversations get more absurd as the tree tangles. Try it in the browser.' },
  { href: '/lab', title: 'Simulation Lab', body: 'Simulated players stress-test NPCs, mods and games for bugs, and check that identity never changes behaviour.' },
];

export default function Home() {
  const reactions = listReactions();
  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-14">
      <p className="text-sm font-medium uppercase tracking-widest text-amber-600">mystics · RTY Buildathon #2 · Track 01</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Smart NPC harness</h1>
      <p className="mt-4 max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">
        NPCs that size you up as a stranger, take offence, back off when cornered and remember what you did.
        Rules pick the reaction from your stats and history; an open-weight AI model on Groq writes the line; guardrails check it.
      </p>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {TOOLS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="rounded-xl border border-zinc-200 p-5 transition hover:border-amber-500 hover:shadow-sm dark:border-zinc-800"
          >
            <h2 className="text-lg font-semibold">{t.title} →</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t.body}</p>
          </Link>
        ))}
      </div>

      <h2 className="mt-14 text-xl font-semibold">{reactions.length} reaction types</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {reactions.map((r) => (
          <div key={r.id} className="rounded-lg bg-zinc-50 p-4 dark:bg-zinc-900">
            <div className="font-medium">{r.label}</div>
            <div className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{r.when}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
