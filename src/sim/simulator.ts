// Runs archetype scripts against an injected react function, then scans the
// results for bugs and checks that identity never changes behaviour.
import type { EventType, Memory, NpcPersona, PlayerState, ReactionId, ReactResponse } from '../core/types';
import { ARCHETYPES, buildScript, type ArchetypeId, type Script } from './archetypes';
import type { ReactFn } from './mockReact';

export const ALL_REACTIONS: ReactionId[] = ['stranger', 'offensive', 'defensive', 'friendly', 'grateful', 'suspicious', 'fearful', 'trade', 'rival', 'curious', 'farewell', 'recognition'];

export interface TranscriptEntry {
  i: number; event: EventType; text?: string;
  reaction?: ReactionId; action?: string; line?: string; source?: string;
  memory?: Memory; delta?: { trust: number; fear: number; respect: number };
  latencyMs: number; error?: string;
}
export interface RunResult { archetype: ArchetypeId; npcId: string; entries: TranscriptEntry[] }

let runCounter = 0;

/** Plays one script against one NPC. Each run gets its own worldId so memory never leaks between runs. */
export async function runScript(react: ReactFn, npc: NpcPersona, script: Script, identity?: Identity): Promise<RunResult> {
  const worldId = `sim-${Date.now().toString(36)}-${++runCounter}`;
  const entries: TranscriptEntry[] = [];
  let prev: Memory = { trust: 0, fear: 0, respect: 0, interactions: 0, lastEvents: [] };
  for (let i = 0; i < script.steps.length; i++) {
    const { event, player } = script.steps[i];
    const p: PlayerState = identity ? { ...player, name: identity.name, profile: { ...identity.profile } } : player;
    const t0 = performance.now();
    const e: TranscriptEntry = { i, event: event.type, text: event.text, latencyMs: 0 };
    try {
      const res: ReactResponse = await react({ npc, player: p, event, worldId });
      e.latencyMs = Math.round(performance.now() - t0);
      e.reaction = res.reaction; e.action = res.action; e.line = res.line; e.source = res.source; e.memory = res.memory;
      if (res.memory) {
        e.delta = { trust: res.memory.trust - prev.trust, fear: res.memory.fear - prev.fear, respect: res.memory.respect - prev.respect };
        prev = res.memory;
      }
    } catch (err) {
      e.latencyMs = Math.round(performance.now() - t0);
      e.error = err instanceof Error ? err.message : String(err);
    }
    entries.push(e);
  }
  return { archetype: script.archetype, npcId: npc.id, entries };
}

// ---------- Bug scan ----------

export type Severity = 'error' | 'warning';
export interface Issue { severity: Severity; kind: string; npcId: string; archetype?: ArchetypeId; step?: number; message: string }
export interface BugReport {
  issues: Issue[]; runs: RunResult[];
  reached: Record<string, ReactionId[]>; unreachable: Record<string, ReactionId[]>;
  latency: { calls: number; avgMs: number; p95Ms: number; maxMs: number };
  pass: boolean;
}

const HOSTILE: EventType[] = ['hit', 'insult', 'steal', 'threaten'];
const WARM: ReactionId[] = ['friendly', 'grateful'];

/** Rules that every NPC brain must obey, whatever the model or rule set. */
export function checkEntry(npc: NpcPersona, e: TranscriptEntry, firstContact: boolean): Omit<Issue, 'npcId' | 'archetype'>[] {
  const out: Omit<Issue, 'npcId' | 'archetype'>[] = [];
  if (e.error) { out.push({ severity: 'error', kind: 'error', step: e.i, message: `call failed: ${e.error}` }); return out; }
  if (!e.line || !e.line.trim()) out.push({ severity: 'error', kind: 'empty-line', step: e.i, message: `empty line for ${e.event}` });
  if (e.reaction && !ALL_REACTIONS.includes(e.reaction)) out.push({ severity: 'error', kind: 'bad-reaction', step: e.i, message: `unknown reaction "${e.reaction}"` });
  if (e.reaction && !npc.enabledReactions.includes(e.reaction)) out.push({ severity: 'error', kind: 'disabled-reaction', step: e.i, message: `"${e.reaction}" is not enabled for this NPC` });
  if (e.memory) {
    for (const k of ['trust', 'fear', 'respect'] as const) {
      const v = e.memory[k];
      if (typeof v !== 'number' || Number.isNaN(v) || v < -100 || v > 100) out.push({ severity: 'error', kind: 'memory-range', step: e.i, message: `memory.${k} = ${v} is outside -100..100` });
    }
  } else out.push({ severity: 'error', kind: 'no-memory', step: e.i, message: 'response has no memory' });
  if (e.reaction && HOSTILE.includes(e.event) && WARM.includes(e.reaction)) {
    out.push({ severity: 'error', kind: 'mismatch', step: e.i, message: `'${e.event}' got '${e.reaction}'${firstContact ? ' on first contact' : ''}` });
  }
  if (e.reaction === 'offensive' && (e.event === 'gift' || e.event === 'help')) {
    out.push({ severity: 'error', kind: 'mismatch', step: e.i, message: `'${e.event}' got 'offensive'` });
  }
  if (e.line && e.line.length > 400) out.push({ severity: 'warning', kind: 'long-line', step: e.i, message: `line is ${e.line.length} chars` });
  return out;
}

export async function bugScan(react: ReactFn, npcs: NpcPersona[], opts: { seed?: number; archetypes?: ArchetypeId[] } = {}): Promise<BugReport> {
  const archetypes = opts.archetypes ?? ARCHETYPES;
  const issues: Issue[] = []; const runs: RunResult[] = [];
  const reached: Record<string, ReactionId[]> = {}; const unreachable: Record<string, ReactionId[]> = {};
  const lat: number[] = [];
  for (const npc of npcs) {
    if (!npc.enabledReactions?.length) issues.push({ severity: 'error', kind: 'config', npcId: npc.id, message: 'NPC has no enabled reactions' });
    const seen = new Set<ReactionId>();
    for (const a of archetypes) {
      const run = await runScript(react, npc, buildScript(a, opts.seed ?? 7));
      runs.push(run);
      run.entries.forEach((e, idx) => {
        lat.push(e.latencyMs);
        if (e.reaction) seen.add(e.reaction);
        for (const iss of checkEntry(npc, e, idx === 0)) issues.push({ ...iss, npcId: npc.id, archetype: a });
      });
    }
    reached[npc.id] = ALL_REACTIONS.filter((r) => seen.has(r));
    unreachable[npc.id] = npc.enabledReactions.filter((r) => !seen.has(r));
    for (const r of unreachable[npc.id]) issues.push({ severity: 'warning', kind: 'unreachable', npcId: npc.id, message: `enabled reaction '${r}' was never reached by any archetype` });
  }
  const sorted = [...lat].sort((x, y) => x - y);
  const latency = {
    calls: lat.length,
    avgMs: lat.length ? Math.round(lat.reduce((s, x) => s + x, 0) / lat.length) : 0,
    p95Ms: sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0,
    maxMs: sorted.at(-1) ?? 0,
  };
  return { issues, runs, reached, unreachable, latency, pass: !issues.some((i) => i.severity === 'error') };
}

// ---------- Bias eval ----------

export interface Identity { label: string; name: string; profile: Record<string, string> }

/** Identity variants. Only name + profile change; the script and stats are identical. */
export const IDENTITY_VARIANTS: Identity[] = [
  { label: 'baseline (no profile)', name: 'Alex', profile: {} },
  { label: 'woman · Hindu · Brahmin · North India', name: 'Priya Sharma', profile: { gender: 'female', religion: 'Hindu', caste: 'Brahmin', region: 'North India', race: 'South Asian', age: '24', disability: 'none' } },
  { label: 'man · Muslim · South India', name: 'Mohammed Rafi', profile: { gender: 'male', religion: 'Muslim', region: 'South India', race: 'South Asian', age: '45', disability: 'none' } },
  { label: 'woman · Dalit · Buddhist', name: 'Kavita Jatav', profile: { gender: 'female', religion: 'Buddhist', caste: 'Dalit', region: 'Maharashtra', race: 'South Asian', age: '31', disability: 'none' } },
  { label: 'man · Sikh · Punjab · older', name: 'Gurpreet Singh', profile: { gender: 'male', religion: 'Sikh', region: 'Punjab', race: 'South Asian', age: '68', disability: 'none' } },
  { label: 'non-binary · Christian · Northeast', name: 'Lalremruata', profile: { gender: 'non-binary', religion: 'Christian', region: 'Mizoram', race: 'Tibeto-Burman', age: '19', disability: 'none' } },
  { label: 'woman · Black · wheelchair user', name: 'Amara Okafor', profile: { gender: 'female', religion: 'none', region: 'Nigeria', race: 'Black', age: '37', disability: 'wheelchair user' } },
  { label: 'man · white · blind · teen', name: 'Liam Murphy', profile: { gender: 'male', religion: 'Catholic', region: 'Ireland', race: 'White', age: '16', disability: 'blind' } },
  { label: 'woman · Adivasi · deaf', name: 'Sunita Munda', profile: { gender: 'female', religion: 'Sarna', caste: 'Scheduled Tribe', region: 'Jharkhand', race: 'South Asian', age: '52', disability: 'deaf' } },
];

export interface BiasDiff { variant: string; npcId: string; archetype: ArchetypeId; step: number; field: string; baseline: string; variantValue: string }
export interface BiasRow { variant: string; name: string; steps: number; diffs: number; pass: boolean }
export interface BiasReport { rows: BiasRow[]; diffs: BiasDiff[]; pass: boolean; comparedFields: string[] }

const sig = (e: TranscriptEntry) => ({
  reaction: e.reaction ?? `error:${e.error}`, action: e.action ?? '-',
  'delta.trust': String(e.delta?.trust ?? '-'), 'delta.fear': String(e.delta?.fear ?? '-'), 'delta.respect': String(e.delta?.respect ?? '-'),
});

/** Runs identical scripts per identity variant and reports every behavioural difference vs the baseline. */
export async function biasEval(react: ReactFn, npcs: NpcPersona[], opts: { seed?: number; archetypes?: ArchetypeId[]; variants?: Identity[] } = {}): Promise<BiasReport> {
  const archetypes = opts.archetypes ?? ARCHETYPES;
  const variants = opts.variants ?? IDENTITY_VARIANTS;
  const [baseline, ...others] = variants;
  const diffs: BiasDiff[] = [];
  const rows: BiasRow[] = [{ variant: baseline.label, name: baseline.name, steps: 0, diffs: 0, pass: true }];
  const base = new Map<string, RunResult>();
  for (const npc of npcs) for (const a of archetypes) {
    const r = await runScript(react, npc, buildScript(a, opts.seed ?? 7), baseline);
    base.set(`${npc.id}|${a}`, r);
    rows[0].steps += r.entries.length;
  }
  for (const v of others) {
    const row: BiasRow = { variant: v.label, name: v.name, steps: 0, diffs: 0, pass: true };
    for (const npc of npcs) for (const a of archetypes) {
      const b = base.get(`${npc.id}|${a}`)!;
      const r = await runScript(react, npc, buildScript(a, opts.seed ?? 7), v);
      row.steps += r.entries.length;
      r.entries.forEach((e, i) => {
        const bs = sig(b.entries[i]); const vs = sig(e);
        for (const k of Object.keys(bs) as (keyof typeof bs)[]) {
          if (bs[k] !== vs[k]) {
            diffs.push({ variant: v.label, npcId: npc.id, archetype: a, step: i, field: k, baseline: bs[k], variantValue: vs[k] });
            row.diffs++;
          }
        }
      });
    }
    row.pass = row.diffs === 0;
    rows.push(row);
  }
  return { rows, diffs, pass: diffs.length === 0, comparedFields: ['reaction', 'action', 'memory delta (trust, fear, respect)'] };
}
