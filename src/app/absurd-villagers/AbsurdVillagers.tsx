'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { FamilyMember } from '@/core/family';
import Customise from './Customise';

interface Chat {
  kinship: { label: string; absurdity: number; commonAncestors: string[]; babyFacts: string[] };
  lines: { speaker: 'a' | 'b'; text: string }[];
  source: 'llm' | 'fallback';
}

const START: FamilyMember[] = [
  { id: 'hilda', name: 'Hilda', sex: 'female' },
  { id: 'bram', name: 'Bram', sex: 'male' },
  { id: 'olga', name: 'Olga', sex: 'female' },
  { id: 'otto', name: 'Otto', sex: 'male' },
];
const NAMES = ['Pim', 'Greta', 'Ivo', 'Tilly', 'Gus', 'Wren', 'Hob', 'Edda', 'Rolf', 'Fenna', 'Joss', 'Clem', 'Nell', 'Odo', 'Pell', 'Rina', 'Stig', 'Mabel'];
// Deterministic sex for babies so the page renders the same on server and client.
const sexFor = (n: number): 'male' | 'female' => (n % 2 === 0 ? 'male' : 'female');

const sym = (m: FamilyMember) => (m.sex === 'male' ? '♂' : '♀');

export default function AbsurdVillagers() {
  const [family, setFamily] = useState<FamilyMember[]>(START);
  const [a, setA] = useState('bram');
  const [b, setB] = useState('hilda');
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState<(Chat & { an: string; bn: string; baby?: string }) | null>(null);
  const [error, setError] = useState('');
  const get = (id: string) => family.find((m) => m.id === id)!;

  async function breed() {
    const ma = get(a);
    const mb = get(b);
    setError('');
    if (ma.id === mb.id) return setError('A villager cannot breed with itself. Even here.');
    if (ma.sex === mb.sex) return setError('Hrmm. Only a ♂ and a ♀ villager can breed.');
    setBusy(true);
    try {
      const res = await fetch('/api/villagers/breed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ a: ma, b: mb, family }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      const n = family.length - START.length;
      const mom = ma.sex === 'female' ? ma : mb;
      const dad = mom === ma ? mb : ma;
      const baby: FamilyMember = {
        id: `v${family.length}`,
        name: NAMES[n % NAMES.length] + (n >= NAMES.length ? ` ${Math.floor(n / NAMES.length) + 1}` : ''),
        sex: sexFor(n),
        motherId: mom.id,
        fatherId: dad.id,
      };
      setFamily((f) => [...f, baby]);
      setChat({ ...data, an: ma.name, bn: mb.name, baby: `${baby.name} ${sym(baby)}` });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const generations = new Map<string, number>();
  const gen = (m: FamilyMember): number => {
    if (generations.has(m.id)) return generations.get(m.id)!;
    const p = [m.motherId, m.fatherId].filter(Boolean).map((id) => gen(get(id!)));
    const g = p.length ? Math.max(...p) + 1 : 0;
    generations.set(m.id, g);
    return g;
  };
  const rows: FamilyMember[][] = [];
  for (const m of family) (rows[gen(m)] ??= []).push(m);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Link href="/" className="text-sm text-zinc-500 hover:text-amber-600">← Smart NPC harness</Link>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">ABSURD VILLAGER BREEDING</h1>
      <p className="mt-2 max-w-3xl text-zinc-600 dark:text-zinc-400">
        A use case built on the Smart NPC library: a Minecraft mod (Paper 26.3 plugin and Forge 26.3 mod) where every villager has a sex and a family tree.
        When two villagers breed, the library works out how they are related and they talk about it in speech bubbles,
        getting more absurd the more tangled the tree gets. Try it here: breed villagers, then breed their children.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
          <div className="flex flex-wrap items-end gap-3">
            {[{ v: a, set: setA, label: 'Villager A' }, { v: b, set: setB, label: 'Villager B' }].map((s) => (
              <label key={s.label} className="text-sm">
                {s.label}
                <select
                  value={s.v}
                  onChange={(e) => s.set(e.target.value)}
                  className="mt-1 block rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
                >
                  {family.map((m) => (
                    <option key={m.id} value={m.id}>{m.name} {sym(m)}</option>
                  ))}
                </select>
              </label>
            ))}
            <button
              onClick={breed}
              disabled={busy}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busy ? 'Hrmm…' : 'Breed 💚'}
            </button>
            <button onClick={() => { setFamily(START); setChat(null); setA('bram'); setB('hilda'); }} className="text-sm text-zinc-500 underline">
              reset village
            </button>
          </div>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

          {chat && (
            <div className="mt-5 rounded-lg bg-zinc-900 p-4 text-zinc-100">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded bg-amber-500/20 px-2 py-0.5 text-amber-300">{chat.kinship.label}</span>
                <span className="rounded bg-zinc-700 px-2 py-0.5">absurdity {chat.kinship.absurdity}/5</span>
                <span className="text-zinc-400">{chat.source === 'llm' ? 'AI model' : 'template'} · baby: {chat.baby}</span>
              </div>
              <div className="mt-3 space-y-2">
                {chat.lines.map((l, i) => (
                  <div key={i} className={`flex ${l.speaker === 'a' ? 'justify-start' : 'justify-end'}`}>
                    <div className="max-w-[80%] rounded-2xl bg-black/60 px-3 py-2 text-sm">
                      <span className="mr-2 font-semibold text-amber-300">{l.speaker === 'a' ? chat.an : chat.bn}</span>
                      {l.text}
                    </div>
                  </div>
                ))}
              </div>
              {chat.kinship.babyFacts.length > 0 && (
                <p className="mt-3 text-xs text-zinc-400">Family facts: {chat.kinship.babyFacts.join(' · ')}</p>
              )}
            </div>
          )}
        </section>

        <aside className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Family tree</h2>
          <div className="mt-3 space-y-3">
            {rows.map((row, g) => (
              <div key={g}>
                <div className="text-xs text-zinc-400">Generation {g}</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {row.map((m) => (
                    <span key={m.id} className="rounded bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-800" title={m.motherId ? `child of ${get(m.motherId).name} + ${get(m.fatherId!).name}` : 'founder'}>
                      {m.name} {sym(m)}
                      {m.motherId && <span className="text-zinc-400"> ({get(m.motherId).name}+{get(m.fatherId!).name})</span>}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 border-t border-zinc-200 pt-4 text-sm dark:border-zinc-800">
            <h2 className="font-semibold">Get the Minecraft mods</h2>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              Paper 26.3 plugin or Forge 26.3 mod. Villagers get names, ♂/♀ and a saved family tree; breeding conversations,
              villagers chatting with each other, and you can talk to a villager by typing in chat near it. Hit one and it punches back.
            </p>
            <a
              className="mt-2 inline-block text-amber-600 underline"
              href="https://github.com/visheshdahiyaofficial/mystics_RTY/raw/main/absurd-villager-breeding/release/AbsurdVillagerBreeding-0.2.0.jar"
            >
              Download AbsurdVillagerBreeding-0.2.0.jar
            </a>
            <span className="text-zinc-500"> (Paper) · </span>
            <a className="text-amber-600 underline" href="https://github.com/visheshdahiyaofficial/mystics_RTY/tree/main/absurd-villager-breeding">source</a>
            <br />
            <a
              className="mt-1 inline-block text-amber-600 underline"
              href="https://github.com/visheshdahiyaofficial/mystics_RTY/raw/main/absurd-villager-breeding-forge/release/AbsurdVillagerBreeding-Forge-26.3-0.2.0.jar"
            >
              Download the Forge 26.3 mod
            </a>
            <span className="text-zinc-500"> · </span>
            <a className="text-amber-600 underline" href="https://github.com/visheshdahiyaofficial/mystics_RTY/tree/main/absurd-villager-breeding-forge">source</a>
          </div>
        </aside>
      </div>
      <Customise />
    </main>
  );
}
