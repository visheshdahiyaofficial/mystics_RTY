'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  EventType, GameEvent, NpcPersona, PlayerState, ReactResponse, ReactionId,
} from '@/core/types';
import {
  ALL_REACTIONS, PLUGIN_RELEASE_URL, PLUGIN_SOURCE_URL, PROFESSIONS, defaultConfig, toConfigYaml,
  type ModConfig,
} from '../_lib/minecraft';
import { validatePersona } from '../_lib/persona';

const STORAGE_KEY = 'mystics.modbuilder.minecraft.v1';

const GAMES = [
  { id: 'minecraft', name: 'Minecraft (Paper 1.21)', ready: true, blurb: 'Villagers become Smart NPCs.' },
  { id: 'terraria', name: 'Terraria (tModLoader)', ready: false, blurb: 'Town NPCs' },
  { id: 'godot', name: 'Godot games', ready: false, blurb: 'GDScript addon' },
  { id: 'unity', name: 'Unity games', ready: false, blurb: 'C# package' },
];

const EVENTS: EventType[] = ['approach', 'talk', 'hit', 'insult', 'gift', 'trade', 'steal', 'threaten', 'help', 'leave'];

/** Gameplay-only test players. Identity never appears here; the harness strips it anyway. */
const TEST_PLAYERS: Record<string, PlayerState> = {
  newcomer: {
    id: 'test-newcomer', name: 'Steve', level: 2, health: 20, maxHealth: 20, reputation: 0, armorTier: 0,
    stats: { kills: 3, trades: 0, villagersHit: 0 }, recentActions: ['spawned in the village'],
  },
  hero: {
    id: 'test-hero', name: 'Alex', level: 35, health: 20, maxHealth: 20, reputation: 60, armorTier: 4,
    heldItem: 'diamond sword', stats: { kills: 240, trades: 48, villagersHit: 0 },
    recentActions: ['defended the village from a raid', 'traded for emerald'],
  },
  troublemaker: {
    id: 'test-troublemaker', name: 'Griefer', level: 12, health: 14, maxHealth: 20, reputation: -45, armorTier: 3,
    heldItem: 'iron axe', stats: { kills: 60, trades: 2, villagersHit: 9 },
    recentActions: ['hit a villager', 'hit a villager', 'killed an iron golem'],
  },
};

interface LogEntry { at: number; npc: string; event: GameEvent; player: string; res?: ReactResponse; error?: string }

function loadConfig(origin: string): ModConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as ModConfig;
  } catch { /* storage unavailable: use defaults */ }
  return defaultConfig(origin);
}

export default function ModBuilder() {
  const [game, setGame] = useState('minecraft');
  // Client-only component (loaded with ssr:false), so window/localStorage are available here.
  const [cfg, setCfg] = useState<ModConfig>(() => loadConfig(window.location.origin));
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
  }, [cfg]);

  const persona = cfg.personas[Math.min(selected, cfg.personas.length - 1)];

  const updatePersona = (i: number, p: NpcPersona) =>
    setCfg({ ...cfg, personas: cfg.personas.map((x, j) => (j === i ? p : x)) });

  const addPersona = (p: NpcPersona) => {
    let id = p.id, n = 2;
    while (cfg.personas.some((x) => x.id === id)) id = `${p.id}-${n++}`;
    setCfg({ ...cfg, personas: [...cfg.personas, { ...p, id }] });
    setSelected(cfg.personas.length);
  };

  const removePersona = (i: number) => {
    if (cfg.personas.length <= 1) return;
    const removed = cfg.personas[i].id;
    const professions = Object.fromEntries(Object.entries(cfg.professions).filter(([, id]) => id !== removed));
    setCfg({ ...cfg, personas: cfg.personas.filter((_, j) => j !== i), professions });
    setSelected(0);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 text-zinc-900 dark:text-zinc-100">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Mod Builder</h1>
        <p className="max-w-2xl text-zinc-600 dark:text-zinc-400">
          Turn the NPCs of an existing game into Smart NPCs. Design personas, map them to in-game characters,
          test them against the live harness, then download a config for the mod.
        </p>
      </header>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">1 · Game</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {GAMES.map((g) => (
            <button
              key={g.id}
              disabled={!g.ready}
              onClick={() => setGame(g.id)}
              className={`rounded-xl border p-4 text-left transition ${
                game === g.id ? 'border-emerald-500 ring-2 ring-emerald-500/30' : 'border-zinc-200 dark:border-zinc-800'
              } ${g.ready ? 'hover:border-emerald-400' : 'cursor-not-allowed opacity-50'}`}
            >
              <div className="font-semibold">{g.name}</div>
              <div className="text-sm text-zinc-500">{g.ready ? g.blurb : `${g.blurb} · coming soon`}</div>
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <div>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">2 · Personas</h2>
          <ul className="space-y-1">
            {cfg.personas.map((p, i) => (
              <li key={p.id}>
                <button
                  onClick={() => setSelected(i)}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                    i === selected ? 'bg-emerald-600 text-white' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="font-medium">{p.name}</span>
                  <span className="block text-xs opacity-75">{p.role}</span>
                </button>
              </li>
            ))}
          </ul>
          <button
            onClick={() => addPersona({
              id: 'new-npc', name: 'New NPC', role: 'villager', personality: 'polite and curious',
              traits: { bravery: 0.5, friendliness: 0.6, greed: 0.4 }, enabledReactions: [...ALL_REACTIONS],
              worldContext: persona?.worldContext,
            })}
            className="mt-3 w-full rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-sm hover:border-emerald-500 dark:border-zinc-700"
          >
            + Blank persona
          </button>
          <GeneratePersona onCreate={addPersona} />
        </div>

        {persona && (
          <PersonaEditor
            key={persona.id + selected}
            persona={persona}
            onChange={(p) => updatePersona(selected, p)}
            onDelete={cfg.personas.length > 1 ? () => removePersona(selected) : undefined}
          />
        )}
      </section>

      <ProfessionMap cfg={cfg} setCfg={setCfg} />
      <Preview cfg={cfg} initialPersona={persona?.id} />
      <Export cfg={cfg} setCfg={setCfg} />
    </div>
  );
}

// ---------------------------------------------------------------------------

function GeneratePersona({ onCreate }: { onCreate: (p: NpcPersona) => void }) {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [trace, setTrace] = useState<{ step: string; detail: string }[]>([]);

  async function generate() {
    setBusy(true); setMsg(null); setTrace([]);
    try {
      const res = await fetch('/api/mods/persona', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, game: 'minecraft' }),
      });
      const data = await res.json();
      setTrace(data.trace ?? []);
      if (!res.ok) { setMsg({ ok: false, text: data.error ?? `Failed (HTTP ${res.status})` }); return; }
      onCreate(data.persona);
      setMsg({ ok: true, text: `Created ${data.persona.name} (attempt ${data.attempts}). Review it before exporting.` });
      setPrompt('');
    } catch (e) {
      setMsg({ ok: false, text: `Request failed: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="text-sm font-semibold">Generate persona with AI</div>
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        rows={3}
        maxLength={500}
        placeholder="e.g. a nervous fisherman who loves gifts of cod and hates people who hurt animals"
        className="w-full rounded-lg border border-zinc-300 bg-transparent p-2 text-sm dark:border-zinc-700"
      />
      <button
        onClick={generate}
        disabled={busy || prompt.trim().length < 5}
        className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? 'Generating…' : 'Generate with AI'}
      </button>
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-600' : 'text-red-600'}`}>{msg.text}</p>}
      {trace.length > 0 && (
        <details className="text-xs text-zinc-500">
          <summary className="cursor-pointer">Harness trace ({trace.length} steps)</summary>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4">
            {trace.map((t, i) => <li key={i}><b>{t.step}</b>: {t.detail}</li>)}
          </ol>
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function PersonaEditor({ persona, onChange, onDelete }: {
  persona: NpcPersona; onChange: (p: NpcPersona) => void; onDelete?: () => void;
}) {
  const [draft, setDraft] = useState<NpcPersona>(persona);
  const check = useMemo(() => validatePersona(draft), [draft]);

  // Only commit drafts that pass validation (schema + bias guardrail).
  useEffect(() => { if (check.persona) onChange({ ...check.persona, id: persona.id }); }, [check]); // eslint-disable-line react-hooks/exhaustive-deps

  const field = (label: string, key: 'name' | 'role' | 'personality' | 'worldContext', long = false) => (
    <label className="block text-sm">
      <span className="text-zinc-500">{label}</span>
      {long ? (
        <textarea
          rows={2}
          value={draft[key] ?? ''}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-transparent p-2 dark:border-zinc-700"
        />
      ) : (
        <input
          value={draft[key] ?? ''}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-transparent p-2 dark:border-zinc-700"
        />
      )}
    </label>
  );

  const toggle = (r: ReactionId) => setDraft({
    ...draft,
    enabledReactions: draft.enabledReactions.includes(r)
      ? draft.enabledReactions.filter((x) => x !== r)
      : [...draft.enabledReactions, r],
  });

  return (
    <div className="space-y-4 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-center justify-between">
        <div className="text-xs text-zinc-500">id: <code>{persona.id}</code></div>
        {onDelete && <button onClick={onDelete} className="text-xs text-red-600 hover:underline">Delete persona</button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field('Name', 'name')}
        {field('Role', 'role')}
      </div>
      {field('Personality', 'personality', true)}
      {field('World context', 'worldContext', true)}

      <div className="grid gap-3 sm:grid-cols-3">
        {(['bravery', 'friendliness', 'greed'] as const).map((t) => (
          <label key={t} className="block text-sm">
            <span className="text-zinc-500">{t}: {draft.traits[t].toFixed(2)}</span>
            <input
              type="range" min={0} max={1} step={0.05}
              value={draft.traits[t]}
              onChange={(e) => setDraft({ ...draft, traits: { ...draft.traits, [t]: Number(e.target.value) } })}
              className="w-full accent-emerald-600"
            />
          </label>
        ))}
      </div>

      <div>
        <div className="mb-2 text-sm text-zinc-500">Reactions this NPC may use</div>
        <div className="flex flex-wrap gap-2">
          {ALL_REACTIONS.map((r) => (
            <button
              key={r}
              onClick={() => toggle(r)}
              className={`rounded-full border px-3 py-1 text-xs ${
                draft.enabledReactions.includes(r)
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-zinc-300 text-zinc-500 dark:border-zinc-700'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {check.errors.length > 0 && (
        <ul className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          <li className="font-semibold">Not saved until fixed:</li>
          {check.errors.map((e) => <li key={e}>• {e}</li>)}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ProfessionMap({ cfg, setCfg }: { cfg: ModConfig; setCfg: (c: ModConfig) => void }) {
  const set = (prof: string, id: string) => {
    const professions = { ...cfg.professions };
    if (id) professions[prof] = id; else delete professions[prof];
    setCfg({ ...cfg, professions });
  };
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">3 · Villager professions → personas</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[...PROFESSIONS, 'default'].map((prof) => (
          <label key={prof} className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
            <span className={prof === 'default' ? 'font-semibold' : ''}>{prof === 'default' ? 'Everyone else' : prof.toLowerCase()}</span>
            <select
              value={cfg.professions[prof] ?? ''}
              onChange={(e) => set(prof, e.target.value)}
              className="rounded border border-zinc-300 bg-transparent px-1 py-0.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="">{prof === 'default' ? '(silent)' : '(use default)'}</option>
              {cfg.personas.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

function Preview({ cfg, initialPersona }: { cfg: ModConfig; initialPersona?: string }) {
  const [npcId, setNpcId] = useState(initialPersona ?? cfg.personas[0]?.id);
  const [playerKey, setPlayerKey] = useState<keyof typeof TEST_PLAYERS>('newcomer');
  const [type, setType] = useState<EventType>('approach');
  const [text, setText] = useState('');
  const [item, setItem] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const npc = cfg.personas.find((p) => p.id === npcId) ?? cfg.personas[0];

  async function send() {
    if (!npc) return;
    const event: GameEvent = { type, ...(text ? { text } : {}), ...(item ? { item, amount: 1 } : {}) };
    const player = TEST_PLAYERS[playerKey];
    setBusy(true);
    const entry: LogEntry = { at: Date.now(), npc: npc.name, event, player: player.name };
    try {
      const res = await fetch('/api/npc/react', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // Preview memory is kept apart from the live server's.
        body: JSON.stringify({ npc, player, event, worldId: `${cfg.settings.worldId}-preview` }),
      });
      if (!res.ok) entry.error = `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`;
      else entry.res = (await res.json()) as ReactResponse;
    } catch (e) {
      entry.error = (e as Error).message;
    }
    setLog((l) => [entry, ...l].slice(0, 30));
    setBusy(false);
  }

  const needsText = type === 'talk' || type === 'insult';
  const needsItem = type === 'gift' || type === 'trade' || type === 'steal';

  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">4 · Preview against the live harness</h2>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="space-y-3 rounded-xl border border-zinc-200 p-4 text-sm dark:border-zinc-800">
          <label className="block"><span className="text-zinc-500">NPC</span>
            <select value={npc?.id} onChange={(e) => setNpcId(e.target.value)}
              className="mt-1 w-full rounded border border-zinc-300 bg-transparent p-1.5 dark:border-zinc-700 dark:bg-zinc-900">
              {cfg.personas.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}
            </select>
          </label>
          <label className="block"><span className="text-zinc-500">Test player (gameplay stats only)</span>
            <select value={playerKey} onChange={(e) => setPlayerKey(e.target.value as keyof typeof TEST_PLAYERS)}
              className="mt-1 w-full rounded border border-zinc-300 bg-transparent p-1.5 dark:border-zinc-700 dark:bg-zinc-900">
              <option value="newcomer">Newcomer · lvl 2, no armour</option>
              <option value="hero">Village hero · lvl 35, rep +60</option>
              <option value="troublemaker">Troublemaker · hit 9 villagers, rep −45</option>
            </select>
          </label>
          <div>
            <span className="text-zinc-500">Event</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {EVENTS.map((e) => (
                <button key={e} onClick={() => setType(e)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${type === e ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-zinc-300 dark:border-zinc-700'}`}>
                  {e}
                </button>
              ))}
            </div>
          </div>
          {needsText && (
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="What the player says"
              className="w-full rounded border border-zinc-300 bg-transparent p-1.5 dark:border-zinc-700" />
          )}
          {needsItem && (
            <input value={item} onChange={(e) => setItem(e.target.value)} maxLength={40} placeholder="Item, e.g. emerald"
              className="w-full rounded border border-zinc-300 bg-transparent p-1.5 dark:border-zinc-700" />
          )}
          <button onClick={send} disabled={busy || !npc}
            className="w-full rounded-lg bg-emerald-600 px-3 py-2 font-medium text-white disabled:opacity-50">
            {busy ? 'Waiting for NPC…' : 'Send test event'}
          </button>
        </div>

        <div className="space-y-2">
          {log.length === 0 && <p className="text-sm text-zinc-500">Replies show here with the reaction, action and the harness trace.</p>}
          {log.map((l) => (
            <div key={l.at} className="rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-800">
              <div className="text-xs text-zinc-500">{l.player} → <b>{l.event.type}</b>{l.event.text ? ` “${l.event.text}”` : ''}{l.event.item ? ` (${l.event.item})` : ''}</div>
              {l.error ? (
                <p className="mt-1 text-red-600">NPC API error: {l.error}</p>
              ) : l.res && (
                <>
                  <p className="mt-1"><span className="font-semibold text-amber-600">&lt;{l.npc}&gt;</span> {l.res.line}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">reaction: {l.res.reaction}</span>
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">action: {l.res.action}</span>
                    <span className={`rounded px-1.5 py-0.5 ${l.res.source === 'llm' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'}`}>{l.res.source}</span>
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">trust {l.res.memory.trust} · fear {l.res.memory.fear} · respect {l.res.memory.respect}</span>
                  </div>
                  <details className="mt-1 text-xs text-zinc-500">
                    <summary className="cursor-pointer">trace</summary>
                    <ol className="list-decimal pl-4">{l.res.trace.map((t, i) => <li key={i}><b>{t.step}</b>: {t.detail}</li>)}</ol>
                  </details>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

function Export({ cfg, setCfg }: { cfg: ModConfig; setCfg: (c: ModConfig) => void }) {
  const yaml = useMemo(() => toConfigYaml(cfg), [cfg]);
  const s = cfg.settings;
  const setS = (patch: Partial<typeof s>) => setCfg({ ...cfg, settings: { ...s, ...patch } });

  function download() {
    const url = URL.createObjectURL(new Blob([yaml], { type: 'text/yaml' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'config.yml' });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">5 · Export to your server</h2>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="space-y-3 text-sm">
          <label className="block"><span className="text-zinc-500">Harness API URL</span>
            <input value={s.apiUrl} onChange={(e) => setS({ apiUrl: e.target.value })}
              className="mt-1 w-full rounded border border-zinc-300 bg-transparent p-1.5 dark:border-zinc-700" /></label>
          <label className="block"><span className="text-zinc-500">World id (keeps NPC memory per server)</span>
            <input value={s.worldId} onChange={(e) => setS({ worldId: e.target.value.replace(/[^\w-]/g, '') })}
              className="mt-1 w-full rounded border border-zinc-300 bg-transparent p-1.5 dark:border-zinc-700" /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="text-zinc-500">Cooldown (s)</span>
              <input type="number" min={0} max={60} value={s.cooldownSeconds} onChange={(e) => setS({ cooldownSeconds: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-zinc-300 bg-transparent p-1.5 dark:border-zinc-700" /></label>
            <label className="block"><span className="text-zinc-500">Threaten radius</span>
              <input type="number" min={1} max={16} value={s.threatenRadius} onChange={(e) => setS({ threatenRadius: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-zinc-300 bg-transparent p-1.5 dark:border-zinc-700" /></label>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={s.debug} onChange={(e) => setS({ debug: e.target.checked })} />
            <span>Show reaction in action bar (debug)</span>
          </label>
          <button onClick={download} className="w-full rounded-lg bg-emerald-600 px-3 py-2 font-medium text-white">Download config.yml</button>
          <a href={PLUGIN_RELEASE_URL} className="block w-full rounded-lg border border-zinc-300 px-3 py-2 text-center hover:border-emerald-500 dark:border-zinc-700">
            Download SmartNPC plugin (.jar)
          </a>
          <p className="text-xs text-zinc-500">
            Install: put the jar in <code>plugins/</code>, start the server once, replace <code>plugins/SmartNPC/config.yml</code>
            with this file, then run <code>/smartnpc reload</code>. <a className="underline" href={PLUGIN_SOURCE_URL}>Source &amp; full guide</a>.
          </p>
          <button onClick={() => { if (confirm('Reset all personas and settings to the defaults?')) setCfg(defaultConfig(window.location.origin)); }}
            className="text-xs text-zinc-500 underline">Reset to defaults</button>
        </div>
        <pre className="max-h-[480px] overflow-auto rounded-xl bg-zinc-950 p-4 text-xs text-zinc-100">{yaml}</pre>
      </div>
    </section>
  );
}
