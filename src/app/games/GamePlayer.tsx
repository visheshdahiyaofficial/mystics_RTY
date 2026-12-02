'use client';
// Fixed canvas template that plays any valid GameSpec.
// Arrow keys move · E talk · F attack · G gift · T trade. NPC replies come from the injected react fn.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EventType, NpcAction, PlayerState, ReactionId } from '@/core/types';
import { toPersona, walkable, type GameSpec } from '@/sim/gamespec';
import type { ReactFn } from '@/sim/mockReact';

const T = 32;
const DIRS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const REACTION_COLOR: Record<ReactionId, string> = {
  stranger: '#94a3b8', offensive: '#ef4444', defensive: '#f97316', friendly: '#22c55e', grateful: '#10b981', suspicious: '#eab308',
  fearful: '#a855f7', trade: '#38bdf8', rival: '#f43f5e', curious: '#06b6d4', farewell: '#64748b', recognition: '#84cc16',
};

export interface LogEntry { npc: string; event: EventType; reaction?: ReactionId; line: string; action?: NpcAction; source: string }

interface NpcRuntime { id: string; x: number; y: number; reaction?: ReactionId; following?: boolean }

export function GamePlayer({ spec, react, worldId }: { spec: GameSpec; react: ReactFn; worldId: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pos, setPos] = useState(spec.spawn);
  const [facing, setFacing] = useState<[number, number]>([1, 0]);
  const [npcs, setNpcs] = useState<NpcRuntime[]>(() => spec.npcs.map((n) => ({ id: n.id, x: n.x, y: n.y })));
  const [inventory, setInventory] = useState<string[]>(['flowers']);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<Set<string>>(new Set());
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const player = useRef<PlayerState>({
    id: 'player-1', name: 'Player', level: 1, health: 20, maxHealth: 20, reputation: 0, armorTier: 0,
    stats: { kills: 0, trades: 0, questsDone: 0, villagersHit: 0, gifts: 0 }, recentActions: [],
  });

  // Reset when a new game loads.
  useEffect(() => {
    setPos(spec.spawn); setNpcs(spec.npcs.map((n) => ({ id: n.id, x: n.x, y: n.y })));
    setInventory(['flowers']); setPicked(new Set()); setDone(new Set()); setLog([]);
  }, [spec]);

  const npcAt = useCallback((x: number, y: number) => npcs.find((n) => n.x === x && n.y === y), [npcs]);
  const adjacentNpc = useCallback(() => {
    const f = npcAt(pos.x + facing[0], pos.y + facing[1]);
    if (f) return f;
    for (const [dx, dy] of Object.values(DIRS)) { const n = npcAt(pos.x + dx, pos.y + dy); if (n) return n; }
    return undefined;
  }, [npcAt, pos, facing]);

  // Draw.
  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const g = c.getContext('2d')!;
    for (let y = 0; y < spec.height; y++) for (let x = 0; x < spec.width; x++) {
      const ch = spec.map[y][x];
      g.fillStyle = ch === '#' ? '#334155' : ch === '~' ? '#1d4ed8' : (x + y) % 2 ? '#3f6212' : '#4d7c0f';
      g.fillRect(x * T, y * T, T, T);
    }
    for (const q of spec.quests) if (q.type === 'fetch' && q.itemPos && !picked.has(q.id)) {
      g.fillStyle = '#facc15'; g.beginPath(); g.arc(q.itemPos.x * T + 16, q.itemPos.y * T + 16, 7, 0, 7); g.fill();
    }
    for (const n of npcs) {
      const s = spec.npcs.find((m) => m.id === n.id)!;
      g.fillStyle = n.reaction ? REACTION_COLOR[n.reaction] : '#e2e8f0';
      g.fillRect(n.x * T + 5, n.y * T + 5, T - 10, T - 10);
      g.fillStyle = '#0f172a'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center';
      g.fillText(s.name[0], n.x * T + 16, n.y * T + 21);
    }
    g.fillStyle = '#f8fafc'; g.beginPath(); g.arc(pos.x * T + 16, pos.y * T + 16, 11, 0, 7); g.fill();
    g.fillStyle = '#0f172a'; g.fillRect(pos.x * T + 16 + facing[0] * 6 - 2, pos.y * T + 16 + facing[1] * 6 - 2, 4, 4);
  }, [spec, npcs, pos, facing, picked]);

  const send = useCallback(async (npcId: string, type: EventType, item?: string) => {
    const s = spec.npcs.find((n) => n.id === npcId)!;
    const p = player.current;
    // Update identity-free player stats from what the player did.
    const st = { ...p.stats };
    if (type === 'hit') { st.villagersHit = (st.villagersHit ?? 0) + 1; p.reputation = Math.max(-100, p.reputation - 10); }
    if (type === 'gift') { st.gifts = (st.gifts ?? 0) + 1; p.reputation = Math.min(100, p.reputation + 5); }
    if (type === 'help') { st.questsDone = (st.questsDone ?? 0) + 1; p.reputation = Math.min(100, p.reputation + 8); }
    if (type === 'trade') st.trades = (st.trades ?? 0) + 1;
    p.stats = st; p.recentActions = [...p.recentActions, type].slice(-8);
    setBusy(true);
    try {
      const res = await react({ npc: toPersona(s), player: { ...p, heldItem: inventory[0] }, event: { type, item }, worldId });
      setLog((l) => [{ npc: s.name, event: type, reaction: res.reaction, line: res.line, action: res.action, source: res.source }, ...l].slice(0, 40));
      setNpcs((ns) => ns.map((n) => {
        if (n.id !== npcId) return n;
        const out = { ...n, reaction: res.reaction, following: res.action === 'follow' ? true : res.action === 'flee' ? false : n.following };
        if (res.action === 'flee') {
          const dx = Math.sign(n.x - pos.x), dy = Math.sign(n.y - pos.y);
          for (const [mx, my] of [[dx, dy], [dx, 0], [0, dy]]) {
            const nx = n.x + mx * 2, ny = n.y + my * 2;
            if ((mx || my) && walkable(spec, nx, ny) && walkable(spec, n.x + mx, n.y + my) && !ns.some((o) => o.x === nx && o.y === ny)) return { ...out, x: nx, y: ny };
          }
        }
        return out;
      }));
      if (res.action === 'give_item') { setInventory((inv) => [...inv, `${s.name}'s token`]); setToast(`${s.name} gave you a token`); }
      if (res.action === 'call_guards') setToast(`${s.name} calls the guards!`);
      if (res.action === 'discount') setToast(`${s.name} offers you a discount`);
      if (res.action === 'refuse_trade') setToast(`${s.name} refuses to trade with you`);
      return res;
    } catch (e) {
      setLog((l) => [{ npc: s.name, event: type, line: `⚠ ${e instanceof Error ? e.message : String(e)}`, source: 'error' }, ...l]);
    } finally { setBusy(false); }
  }, [spec, react, worldId, inventory, pos]);

  const completeQuest = useCallback(async (qid: string, npcId: string) => {
    setDone((d) => new Set(d).add(qid));
    const q = spec.quests.find((x) => x.id === qid)!;
    setToast(`Quest complete: ${q.title}`);
    await send(npcId, 'help');
  }, [spec, send]);

  const onKey = useCallback(async (e: React.KeyboardEvent) => {
    if (DIRS[e.key]) {
      e.preventDefault();
      const [dx, dy] = DIRS[e.key]; setFacing([dx, dy]);
      const nx = pos.x + dx, ny = pos.y + dy;
      if (!walkable(spec, nx, ny) || npcAt(nx, ny)) return;
      const old = pos;
      setPos({ x: nx, y: ny });
      setNpcs((ns) => ns.map((n) => (n.following && walkable(spec, old.x, old.y) && !ns.some((o) => o.x === old.x && o.y === old.y) ? { ...n, x: old.x, y: old.y } : n)));
      for (const q of spec.quests) if (q.type === 'fetch' && q.itemPos && q.itemPos.x === nx && q.itemPos.y === ny && !picked.has(q.id)) {
        setPicked((p) => new Set(p).add(q.id)); setInventory((i) => [...i, q.item!]); setToast(`Picked up ${q.item}`);
      }
      return;
    }
    if (busy) return;
    const k = e.key.toLowerCase();
    if (!['e', 'f', 'g', 't'].includes(k)) return;
    e.preventDefault();
    const n = adjacentNpc();
    if (!n) { setToast('Nobody is next to you'); return; }
    if (k === 'f') { await send(n.id, 'hit'); return; }
    if (k === 't') { await send(n.id, 'trade', inventory[0]); return; }
    if (k === 'g') {
      // A gift that completes a fetch/deliver quest counts as help.
      const q = spec.quests.find((q) => !done.has(q.id) && q.item && inventory.includes(q.item) &&
        ((q.type === 'fetch' && q.giver === n.id) || (q.type === 'deliver' && q.target === n.id)));
      if (q) { setInventory((i) => i.filter((x) => x !== q.item)); await completeQuest(q.id, n.id); return; }
      const item = inventory.find((i) => !spec.quests.some((q) => q.item === i && !done.has(q.id))) ?? inventory[0];
      if (!item) { setToast('You have nothing to give'); return; }
      setInventory((i) => { const c = [...i]; c.splice(c.indexOf(item), 1); return c; });
      await send(n.id, 'gift', item); return;
    }
    // E: talk
    const talkQ = spec.quests.find((q) => q.type === 'talk' && q.target === n.id && !done.has(q.id));
    if (talkQ) { await completeQuest(talkQ.id, n.id); return; }
    const deliverQ = spec.quests.find((q) => q.type === 'deliver' && q.giver === n.id && !done.has(q.id) && q.item && !inventory.includes(q.item));
    if (deliverQ) { setInventory((i) => [...i, deliverQ.item!]); setToast(`Received ${deliverQ.item} to deliver`); }
    await send(n.id, 'talk');
  }, [pos, spec, npcAt, busy, adjacentNpc, send, inventory, done, picked, completeQuest]);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { canvasRef.current?.focus(); }, [spec]);

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <div className="relative">
        <canvas ref={canvasRef} width={spec.width * T} height={spec.height * T} tabIndex={0} onKeyDown={onKey}
          className="max-w-full rounded-lg border border-slate-700 outline-none focus:ring-2 focus:ring-emerald-400" />
        {toast && <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded bg-black/80 px-3 py-1 text-sm">{toast}</div>}
        {busy && <div className="absolute right-3 top-3 rounded bg-black/70 px-2 py-0.5 text-xs">NPC is thinking…</div>}
        <p className="mt-2 text-xs text-slate-400">Click the map, then: arrows move · <b>E</b> talk · <b>F</b> attack · <b>G</b> gift · <b>T</b> trade</p>
      </div>
      <div className="flex w-full flex-col gap-3 lg:w-96">
        <section className="rounded-lg border border-slate-800 p-3">
          <h3 className="mb-1 text-sm font-semibold">Quests</h3>
          <ul className="space-y-1 text-sm">
            {spec.quests.map((q) => <li key={q.id} className={done.has(q.id) ? 'text-emerald-400 line-through' : ''}>{done.has(q.id) ? '✓' : '○'} {q.title}</li>)}
          </ul>
          <p className="mt-2 text-xs text-slate-400">Inventory: {inventory.join(', ') || 'empty'} · Reputation {player.current.reputation}</p>
        </section>
        <section className="max-h-96 overflow-y-auto rounded-lg border border-slate-800 p-3">
          <h3 className="mb-1 text-sm font-semibold">NPC log</h3>
          {log.length === 0 && <p className="text-xs text-slate-500">Walk up to someone and press E.</p>}
          {log.map((l, i) => (
            <div key={i} className="mb-2 text-sm">
              <div className="text-xs text-slate-400">
                you: {l.event} → <b>{l.npc}</b>{' '}
                {l.reaction && <span style={{ color: REACTION_COLOR[l.reaction] }}>[{l.reaction}]</span>}{' '}
                {l.action && l.action !== 'none' && <span>· {l.action}</span>} <span className="opacity-60">· {l.source}</span>
              </div>
              <div>“{l.line}”</div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
