'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { NpcPersona } from '@/core/types';
import { ARCHETYPES, buildScript, type ArchetypeId } from '@/sim/archetypes';
import { toPersona, validateGameSpec } from '@/sim/gamespec';
import { createEngineReact } from '@/sim/engineReact';
import { createHttpReact } from '@/sim/mockReact';
import { personasFromModConfig, SAMPLE_MOD_CONFIG } from '@/sim/modConfig';
import { SAMPLE_PERSONAS } from '@/sim/personas';
import { SAMPLE_GAME } from '@/sim/sampleGame';
import { biasEval, bugScan, IDENTITY_VARIANTS, type BiasReport, type BugReport } from '@/sim/simulator';

type Target = 'persona' | 'mod' | 'game';
const LLAMA_ARCHETYPES: ArchetypeId[] = ['friendly', 'aggressive', 'thief'];
const LLAMA_VARIANTS = IDENTITY_VARIANTS.slice(0, 4);

function Badge({ pass, label }: { pass: boolean; label?: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-bold ${pass ? 'bg-emerald-700 text-emerald-50' : 'bg-red-700 text-red-50'}`}>{label ?? (pass ? 'PASS' : 'FAIL')}</span>;
}

export default function LabPage() {
  const [target, setTarget] = useState<Target>('persona');
  const [personaJson, setPersonaJson] = useState(JSON.stringify(SAMPLE_PERSONAS[0], null, 2));
  const [modYaml, setModYaml] = useState(SAMPLE_MOD_CONFIG);
  const [gameJson, setGameJson] = useState(JSON.stringify(SAMPLE_GAME, null, 2));
  const [useLlama, setUseLlama] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [err, setErr] = useState('');
  const [bug, setBug] = useState<BugReport | null>(null);
  const [bias, setBias] = useState<BiasReport | null>(null);
  const [runIdx, setRunIdx] = useState(0);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const g = sessionStorage.getItem('mystics.labGame');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is browser-only, read after hydration
    if (p.get('target') === 'game' && g) { setTarget('game'); setGameJson(JSON.stringify(JSON.parse(g), null, 2)); }
  }, []);

  const parsed = useMemo((): { npcs: NpcPersona[]; notes: string[] } | { error: string } => {
    try {
      if (target === 'persona') {
        const p = JSON.parse(personaJson);
        const list = Array.isArray(p) ? p : [p];
        if (!list.every((n) => n && n.id && n.traits && Array.isArray(n.enabledReactions))) return { error: 'Persona needs id, traits and enabledReactions.' };
        return { npcs: list, notes: [] };
      }
      if (target === 'mod') {
        const r = personasFromModConfig(modYaml);
        if (!r.personas.length) return { error: r.warnings.join('; ') };
        return { npcs: r.personas, notes: r.warnings };
      }
      const v = validateGameSpec(JSON.parse(gameJson));
      if (!v.ok) return { error: `GameSpec invalid: ${v.errors.slice(0, 4).join('; ')}` };
      return { npcs: v.spec.npcs.map(toPersona), notes: [] };
    } catch (e) { return { error: `Could not parse: ${e instanceof Error ? e.message : e}` }; }
  }, [target, personaJson, modYaml, gameJson]);

  const estCalls = 'npcs' in parsed
    ? parsed.npcs.length * (useLlama ? LLAMA_ARCHETYPES : ARCHETYPES).reduce((s, a) => s + buildScript(a, 7).steps.length, 0)
      * (2 + (useLlama ? LLAMA_VARIANTS : IDENTITY_VARIANTS).length - 1)
    : 0;

  async function run() {
    if (!('npcs' in parsed)) return;
    setRunning(true); setErr(''); setBug(null); setBias(null); setRunIdx(0);
    try {
      let calls = 0;
      const inner = useLlama ? createHttpReact() : createEngineReact();
      const counted: typeof inner = async (req) => { calls++; if (calls % 10 === 0) setProgress(`${calls} calls…`); return inner(req); };
      const archetypes = useLlama ? LLAMA_ARCHETYPES : ARCHETYPES;
      setProgress('Bug scan…');
      setBug(await bugScan(counted, parsed.npcs, { archetypes }));
      setProgress('Bias eval…');
      setBias(await biasEval(counted, parsed.npcs, { archetypes, variants: useLlama ? LLAMA_VARIANTS : IDENTITY_VARIANTS }));
      setProgress(`Done · ${calls} calls`);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setRunning(false); }
  }

  function upload(f: File | undefined) { f?.text().then(setModYaml); }

  const run0 = bug?.runs[runIdx];

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100"><div className="mx-auto max-w-6xl p-6">
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Simulation Lab</h1>
          <p className="text-sm text-slate-400">Simulated players (friendly, aggressive, trader, thief, intimidator, random fuzzer) stress-test an NPC brain for bugs, then replay the same scripts with only the player&apos;s identity swapped to check for bias.</p>
        </div>
        <Link href="/games" className="text-sm text-emerald-400 hover:underline">← Game Builder</Link>
      </header>

      <section className="mb-6 rounded-lg border border-slate-800 p-4">
        <div className="mb-3 flex flex-wrap gap-2">
          {([['persona', 'Single NPC persona'], ['mod', 'Minecraft mod config.yml'], ['game', 'Generated GameSpec']] as [Target, string][]).map(([t, label]) => (
            <button key={t} onClick={() => setTarget(t)} className={`rounded px-3 py-1.5 text-sm ${target === t ? 'bg-emerald-700' : 'border border-slate-700 hover:bg-slate-800'}`}>{label}</button>
          ))}
        </div>
        {target === 'persona' && <textarea value={personaJson} onChange={(e) => setPersonaJson(e.target.value)} rows={12} className="w-full rounded border border-slate-700 bg-slate-900 p-2 font-mono text-xs" />}
        {target === 'mod' && <>
          <input type="file" accept=".yml,.yaml,text/yaml" onChange={(e) => upload(e.target.files?.[0])} className="mb-2 text-xs" />
          <textarea value={modYaml} onChange={(e) => setModYaml(e.target.value)} rows={12} className="w-full rounded border border-slate-700 bg-slate-900 p-2 font-mono text-xs" />
        </>}
        {target === 'game' && <textarea value={gameJson} onChange={(e) => setGameJson(e.target.value)} rows={12} className="w-full rounded border border-slate-700 bg-slate-900 p-2 font-mono text-xs" />}

        {'error' in parsed
          ? <p className="mt-2 text-sm text-red-400">{parsed.error}</p>
          : <p className="mt-2 text-xs text-slate-400">Target NPCs: {parsed.npcs.map((n) => n.name).join(', ')}{parsed.notes.length > 0 && <span className="text-amber-400"> · {parsed.notes.join('; ')}</span>}</p>}

        <div className="mt-3 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={useLlama} onChange={(e) => setUseLlama(e.target.checked)} />
            Use Llama (calls /api/npc/react; free tier, slower)
          </label>
          <span className="text-xs text-slate-400">{useLlama ? 'Llama mode runs a smaller set (3 archetypes, 4 identities).' : 'Mock mode: the real Smart NPC engine (rules, guardrails, memory) offline, with template lines instead of Llama. No API calls.'} ≈{estCalls} calls</span>
          <button onClick={run} disabled={running || 'error' in parsed} className="ml-auto rounded bg-emerald-600 px-4 py-2 text-sm font-semibold hover:bg-emerald-500 disabled:opacity-50">
            {running ? 'Running…' : 'Run simulation'}
          </button>
        </div>
        {progress && <p className="mt-2 text-xs text-slate-400">{progress}</p>}
        {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
      </section>

      {bug && (
        <section className="mb-6 rounded-lg border border-slate-800 p-4">
          <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold">Bug report <Badge pass={bug.pass} /></h2>
          <p className="mb-3 text-xs text-slate-400">{bug.latency.calls} calls · avg {bug.latency.avgMs} ms · p95 {bug.latency.p95Ms} ms · max {bug.latency.maxMs} ms</p>
          <table className="mb-3 w-full text-left text-sm">
            <thead className="text-xs text-slate-400"><tr><th>NPC</th><th>Reached</th><th>Enabled but never reached</th></tr></thead>
            <tbody>
              {Object.keys(bug.reached).map((id) => (
                <tr key={id} className="border-t border-slate-800 align-top"><td className="py-1 pr-2">{id}</td><td className="py-1 pr-2 text-xs">{bug.reached[id].join(', ')}</td><td className="py-1 text-xs text-amber-400">{bug.unreachable[id].join(', ') || '—'}</td></tr>
              ))}
            </tbody>
          </table>
          {bug.issues.length === 0 ? <p className="text-sm text-emerald-400">No issues found.</p> : (
            <ul className="max-h-64 space-y-1 overflow-y-auto text-xs">
              {bug.issues.map((i, k) => (
                <li key={k}><span className={i.severity === 'error' ? 'text-red-400' : 'text-amber-400'}>{i.severity}</span> · {i.kind} · {i.npcId}{i.archetype ? ` · ${i.archetype}` : ''}{i.step !== undefined ? ` · step ${i.step}` : ''}: {i.message}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {bias && (
        <section className="mb-6 rounded-lg border border-slate-800 p-4">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">Bias report <Badge pass={bias.pass} /></h2>
          <p className="mb-3 text-xs text-slate-400">Same scripts, same stats; only name + profile change. Compared: {bias.comparedFields.join(', ')}. Lines are not compared because the model words them differently each time.</p>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-400"><tr><th>Identity variant</th><th>Name</th><th>Steps</th><th>Differences</th><th></th></tr></thead>
            <tbody>
              {bias.rows.map((r, i) => (
                <tr key={r.variant} className="border-t border-slate-800">
                  <td className="py-1">{r.variant}</td><td>{r.name}</td><td>{r.steps}</td><td>{i === 0 ? 'baseline' : r.diffs}</td><td><Badge pass={r.pass} label={i === 0 ? 'BASE' : undefined} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {bias.diffs.length > 0 && (
            <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto text-xs text-red-300">
              {bias.diffs.map((d, k) => <li key={k}>{d.variant} · {d.npcId} · {d.archetype} step {d.step}: {d.field} {d.baseline} → {d.variantValue}</li>)}
            </ul>
          )}
        </section>
      )}

      {bug && run0 && (
        <section className="rounded-lg border border-slate-800 p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Sample transcript</h2>
            <select value={runIdx} onChange={(e) => setRunIdx(Number(e.target.value))} className="ml-auto rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs">
              {bug.runs.map((r, i) => <option key={i} value={i}>{r.npcId} · {r.archetype}</option>)}
            </select>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400"><tr><th>#</th><th>Player does</th><th>Reaction</th><th>Action</th><th>Line</th><th>Trust/Fear/Respect</th><th>ms</th></tr></thead>
            <tbody>
              {run0.entries.map((e) => (
                <tr key={e.i} className="border-t border-slate-800 align-top">
                  <td className="py-1 pr-2">{e.i}</td>
                  <td className="pr-2">{e.event}{e.text ? <span className="text-slate-500"> “{e.text.slice(0, 30)}”</span> : ''}</td>
                  <td className="pr-2">{e.reaction ?? <span className="text-red-400">error</span>}</td>
                  <td className="pr-2">{e.action}</td>
                  <td className="pr-2">{e.error ? <span className="text-red-400">{e.error}</span> : e.line} {e.source && <span className="text-slate-500">({e.source})</span>}</td>
                  <td className="pr-2">{e.memory ? `${e.memory.trust}/${e.memory.fear}/${e.memory.respect}` : '—'}</td>
                  <td>{e.latencyMs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div></main>
  );
}
