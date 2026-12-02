'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { PRESET_NPCS, SAMPLE_PLAYER } from '@/core/presets';
import type { EventType, Memory, NpcPersona, PlayerState, ReactResponse } from '@/core/types';

const EVENTS: { type: EventType; label: string; item?: string }[] = [
  { type: 'approach', label: 'Approach' },
  { type: 'talk', label: 'Talk' },
  { type: 'trade', label: 'Trade' },
  { type: 'gift', label: 'Give bread', item: 'bread' },
  { type: 'help', label: 'Help out' },
  { type: 'insult', label: 'Insult' },
  { type: 'steal', label: 'Steal' },
  { type: 'hit', label: 'Hit' },
  { type: 'threaten', label: 'Threaten' },
  { type: 'leave', label: 'Leave' },
];

const TONE: Record<string, string> = {
  stranger: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  offensive: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  defensive: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
  fearful: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300',
  suspicious: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300',
  rival: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  friendly: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  grateful: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
};
const toneClass = (r: string) => TONE[r] ?? 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200';

interface LogEntry {
  you: string;
  res?: ReactResponse;
  error?: string;
}

const newWorld = () => `play-${Math.random().toString(36).slice(2, 10)}`;

function Bar({ label, value }: { label: string; value: number }) {
  const pct = (value + 100) / 2;
  return (
    <div>
      <div className="flex justify-between text-xs text-zinc-500">
        <span>{label}</span>
        <span className="tabular-nums">{value}</span>
      </div>
      <div className="relative mt-1 h-2 rounded bg-zinc-200 dark:bg-zinc-800">
        <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-400" />
        <div className="h-2 rounded bg-amber-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Num({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="tabular-nums text-zinc-500">{value}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-amber-600"
      />
    </label>
  );
}

export default function Playground() {
  const [npc, setNpc] = useState<NpcPersona>(PRESET_NPCS[0]);
  const [player, setPlayer] = useState<PlayerState>(SAMPLE_PLAYER);
  // Created on first action (not during render) so prerendering stays deterministic.
  const [worldId, setWorldId] = useState('');
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [showTrace, setShowTrace] = useState(true);

  const last = useMemo(() => [...log].reverse().find((l) => l.res)?.res, [log]);
  const memory: Memory | undefined = last?.memory;

  const setStat = (k: string, v: number) => setPlayer((p) => ({ ...p, stats: { ...p.stats, [k]: v } }));

  async function send(type: EventType, item?: string, said?: string) {
    if (busy) return;
    setBusy(true);
    const wid = worldId || newWorld();
    if (!worldId) setWorldId(wid);
    const you = said ? `${EVENTS.find((e) => e.type === type)?.label}: "${said}"` : EVENTS.find((e) => e.type === type)?.label ?? type;
    try {
      const res = await fetch('/api/npc/react', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ npc, player, event: { type, item, text: said || undefined }, worldId: wid }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setLog((l) => [...l, { you, res: data }]);
      setPlayer((p) => ({ ...p, recentActions: [...p.recentActions, `${type} ${npc.name}`].slice(-8) }));
    } catch (err) {
      setLog((l) => [...l, { you, error: (err as Error).message }]);
    } finally {
      setBusy(false);
    }
  }

  function reset(nextNpc = npc) {
    setNpc(nextNpc);
    setWorldId('');
    setLog([]);
    setPlayer((p) => ({ ...p, recentActions: SAMPLE_PLAYER.recentActions }));
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <Link href="/" className="text-sm text-zinc-500 hover:text-amber-600">← Smart NPC harness</Link>
          <h1 className="text-3xl font-semibold tracking-tight">NPC Playground</h1>
        </div>
        <button onClick={() => reset()} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
          Forget me (new world)
        </button>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr_320px]">
        {/* Left: NPC + player */}
        <aside className="space-y-6">
          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">NPC</h2>
            <div className="mt-2 space-y-2">
              {PRESET_NPCS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => reset(p)}
                  className={`w-full rounded-lg border p-3 text-left text-sm ${p.id === npc.id ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30' : 'border-zinc-200 dark:border-zinc-800'}`}
                >
                  <div className="font-medium">{p.name}, {p.role}</div>
                  <div className="text-xs text-zinc-500">
                    bravery {p.traits.bravery} · friendly {p.traits.friendliness} · greed {p.traits.greed}
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">You (player stats)</h2>
            <label className="block text-sm">
              Name
              <input
                value={player.name}
                onChange={(e) => setPlayer({ ...player, name: e.target.value || 'Player' })}
                className="mt-1 w-full rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
              />
            </label>
            <Num label="Level" value={player.level} min={0} max={50} onChange={(v) => setPlayer({ ...player, level: v })} />
            <Num label="Health" value={player.health} min={1} max={player.maxHealth} onChange={(v) => setPlayer({ ...player, health: v })} />
            <Num label="Reputation" value={player.reputation} min={-100} max={100} onChange={(v) => setPlayer({ ...player, reputation: v })} />
            <Num label="Armor tier" value={player.armorTier} min={0} max={5} onChange={(v) => setPlayer({ ...player, armorTier: v })} />
            <Num label="Kills" value={player.stats.kills ?? 0} min={0} max={100} onChange={(v) => setStat('kills', v)} />
            <Num label="Villagers hit" value={player.stats.villagersHit ?? 0} min={0} max={10} onChange={(v) => setStat('villagersHit', v)} />
            <Num label="Quests done" value={player.stats.questsDone ?? 0} min={0} max={20} onChange={(v) => setStat('questsDone', v)} />
            <label className="block text-sm">
              Holding
              <select
                value={player.heldItem ?? ''}
                onChange={(e) => setPlayer({ ...player, heldItem: e.target.value || undefined })}
                className="mt-1 w-full rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
              >
                <option value="">nothing</option>
                <option value="bread">bread</option>
                <option value="iron_sword">iron sword</option>
                <option value="netherite_sword">netherite sword</option>
                <option value="diamond">diamond</option>
                <option value="elytra">elytra</option>
              </select>
            </label>
          </section>
        </aside>

        {/* Center: conversation */}
        <section className="flex min-h-[560px] flex-col rounded-xl border border-zinc-200 dark:border-zinc-800">
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {log.length === 0 && (
              <p className="text-sm text-zinc-500">
                You haven&apos;t met {npc.name} yet. Approach them, then try trading, gifting, insulting or threatening, and see how the reaction and memory change.
              </p>
            )}
            {log.map((l, i) => (
              <div key={i} className="space-y-2">
                <div className="text-right text-sm text-zinc-500">{l.you}</div>
                {l.res && (
                  <div className="max-w-[90%] rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold">{npc.name}</span>
                      <span className={`rounded px-1.5 py-0.5 font-medium ${toneClass(l.res.reaction)}`}>{l.res.reaction}</span>
                      {l.res.action !== 'none' && <span className="rounded bg-zinc-200 px-1.5 py-0.5 dark:bg-zinc-800">action: {l.res.action}</span>}
                      <span className="text-zinc-400">{l.res.source === 'llm' ? 'AI model' : 'template'}</span>
                    </div>
                    <p className="mt-1">{l.res.line}</p>
                  </div>
                )}
                {l.error && <div className="text-sm text-red-600">Error: {l.error}</div>}
              </div>
            ))}
            {busy && <div className="text-sm text-zinc-400">{npc.name} is thinking…</div>}
          </div>
          <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
            <div className="flex flex-wrap gap-2">
              {EVENTS.map((e) => (
                <button
                  key={e.type}
                  disabled={busy}
                  onClick={() => send(e.type, e.item)}
                  className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-amber-600 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-amber-500"
                >
                  {e.label}
                </button>
              ))}
            </div>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (text.trim()) send('talk', undefined, text.trim());
                setText('');
              }}
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={`Say something to ${npc.name}…`}
                maxLength={300}
                className="flex-1 rounded-md border border-zinc-300 bg-transparent px-3 py-1.5 text-sm dark:border-zinc-700"
              />
              <button disabled={busy} className="rounded-md border border-zinc-300 px-3 text-sm dark:border-zinc-700">Say</button>
            </form>
          </div>
        </section>

        {/* Right: memory + trace */}
        <aside className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">{npc.name}&apos;s memory of you</h2>
            {memory ? (
              <>
                <Bar label="Trust" value={memory.trust} />
                <Bar label="Fear" value={memory.fear} />
                <Bar label="Respect" value={memory.respect} />
                <p className="text-xs text-zinc-500">{memory.interactions} interactions</p>
              </>
            ) : (
              <p className="text-sm text-zinc-500">No memory yet: you are a stranger.</p>
            )}
          </section>
          <section>
            <button onClick={() => setShowTrace((s) => !s)} className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
              Harness trace {showTrace ? '▾' : '▸'}
            </button>
            {showTrace && last && (
              <ol className="mt-2 space-y-1.5 text-xs">
                {last.trace.map((t, i) => (
                  <li key={i} className="rounded bg-zinc-50 p-2 dark:bg-zinc-900">
                    <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">{t.step}</span>{' '}
                    <span className="text-zinc-700 dark:text-zinc-300">{t.detail}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
