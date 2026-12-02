'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type { GameSpec } from '@/sim/gamespec';
import { createEngineReact } from '@/sim/engineReact';
import { createHttpReact, type ReactFn } from '@/sim/mockReact';
import { SAMPLE_GAME } from '@/sim/sampleGame';
import { decodeSpec, listPublished, savePublished, type PublishedGame } from '@/sim/share';
import { GamePlayer } from './GamePlayer';

interface Attempt { attempt: number; ok: boolean; errors: string[] }

export default function GamesPage() {
  const [desc, setDesc] = useState('A foggy harbour town where a lighthouse keeper lost her lantern and the dock workers are wary of strangers.');
  const [spec, setSpec] = useState<GameSpec | null>(null);
  const [sampleNote, setSampleNote] = useState('');
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [status, setStatus] = useState<'idle' | 'working' | 'error'>('idle');
  const [error, setError] = useState('');
  const [aiUnavailable, setAiUnavailable] = useState(false);
  const [mode, setMode] = useState<'live' | 'mock'>('live');
  const [apiError, setApiError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [published, setPublished] = useState<PublishedGame[]>([]);
  const [worldId, setWorldId] = useState('game-0');
  const router = useRouter();

  function loadGame(s: GameSpec, note: string) {
    setSpec(s); setSampleNote(note); setShareUrl(''); setWorldId(`game-${Date.now().toString(36)}`);
  }

  useEffect(() => {
    // Browser-only state (localStorage, URL hash) can only be read after hydration.
    /* eslint-disable react-hooks/set-state-in-effect */
    setPublished(listPublished());
    const m = window.location.hash.match(/^#g=(.+)$/);
    if (m) {
      const s = decodeSpec(m[1]);
      if (s) loadGame(s, 'Loaded from a share link.'); else setError('That share link does not contain a valid game.');
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const react: ReactFn = useMemo(() => {
    if (mode === 'mock') return createEngineReact();
    const http = createHttpReact();
    return async (req) => {
      try { const r = await http(req); setApiError(''); return r; }
      catch (e) { setApiError(e instanceof Error ? e.message : String(e)); throw e; }
    };
  }, [mode]);

  async function generate() {
    setStatus('working'); setError(''); setAttempts([]); setAiUnavailable(false);
    try {
      const res = await fetch('/api/games/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ description: desc }) });
      const data = await res.json();
      if (data.attempts) setAttempts(data.attempts);
      if (data.ok) { loadGame(data.spec, ''); setStatus('idle'); return; }
      setAiUnavailable(Boolean(data.aiUnavailable));
      setError(data.error ?? `Request failed (${res.status})`); setStatus('error');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e)); setStatus('error');
    }
  }

  function confirmPublish() {
    if (!spec) return;
    const entry = savePublished(spec);
    setPublished(listPublished());
    setShareUrl(`${window.location.origin}/games#g=${entry.hash}`);
    setConfirming(false);
  }

  function openInLab() {
    if (!spec) return;
    sessionStorage.setItem('mystics.labGame', JSON.stringify(spec));
    router.push('/lab?target=game');
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100"><div className="mx-auto max-w-6xl p-6">
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Game Builder</h1>
          <p className="text-sm text-slate-400">Describe a small game. Llama writes a GameSpec, we check it (schema + BFS reachability) and retry with the errors, then you play it with Smart NPCs.</p>
        </div>
        <nav className="flex gap-3 text-sm"><Link href="/lab" className="text-emerald-400 hover:underline">Simulation Lab →</Link></nav>
      </header>

      <section className="mb-6 rounded-lg border border-slate-800 p-4">
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={600} rows={3}
          className="w-full rounded border border-slate-700 bg-slate-900 p-2 text-sm" placeholder="Describe your game…" />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button onClick={generate} disabled={status === 'working' || desc.trim().length < 3}
            className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold hover:bg-emerald-500 disabled:opacity-50">
            {status === 'working' ? 'Generating + validating…' : 'Generate game'}
          </button>
          <button onClick={() => loadGame(SAMPLE_GAME, 'This is the hand-written built-in sample, not a generated game.')}
            className="rounded border border-slate-600 px-3 py-2 text-sm hover:bg-slate-800">Load built-in sample</button>
          {spec && <>
            <button onClick={() => setConfirming(true)} className="rounded border border-amber-500 px-3 py-2 text-sm text-amber-300 hover:bg-amber-950">Publish…</button>
            <button onClick={openInLab} className="rounded border border-slate-600 px-3 py-2 text-sm hover:bg-slate-800">Test in Lab</button>
          </>}
        </div>
        {error && <p className="mt-2 text-sm text-red-400">{error}{aiUnavailable && ' You can still play the built-in sample.'}</p>}
        {attempts.length > 0 && (
          <ol className="mt-3 space-y-1 text-xs text-slate-400">
            {attempts.map((a) => (
              <li key={a.attempt}>Attempt {a.attempt}: {a.ok ? <span className="text-emerald-400">valid ✓</span> : <span className="text-amber-400">rejected: {a.errors.slice(0, 3).join('; ')}{a.errors.length > 3 ? ` (+${a.errors.length - 3} more)` : ''}</span>}</li>
            ))}
          </ol>
        )}
      </section>

      {confirming && spec && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-md rounded-lg border border-slate-700 bg-slate-900 p-5">
            <h2 className="mb-2 text-lg font-semibold">Publish “{spec.title}”?</h2>
            <p className="mb-4 text-sm text-slate-300">This saves the game in this browser and gives you a share link that contains the whole game. Nothing is uploaded or posted anywhere; you decide whether to share the link.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirming(false)} className="rounded border border-slate-600 px-3 py-1.5 text-sm">Cancel</button>
              <button onClick={confirmPublish} className="rounded bg-amber-600 px-3 py-1.5 text-sm font-semibold">Yes, publish</button>
            </div>
          </div>
        </div>
      )}

      {shareUrl && (
        <p className="mb-4 break-all rounded border border-emerald-800 bg-emerald-950/40 p-2 text-xs">
          Saved. Share link: <a className="text-emerald-300 underline" href={shareUrl}>{shareUrl.slice(0, 90)}…</a>{' '}
          <button className="ml-2 underline" onClick={() => navigator.clipboard.writeText(shareUrl)}>copy</button>
        </p>
      )}

      {spec && (
        <section className="mb-6">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold">{spec.title}</h2>
            {sampleNote && <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{sampleNote}</span>}
            <label className="ml-auto flex items-center gap-2 text-xs">
              NPC brain:
              <select value={mode} onChange={(e) => setMode(e.target.value as 'live' | 'mock')} className="rounded border border-slate-700 bg-slate-900 px-2 py-1">
                <option value="live">Live: /api/npc/react (rules + Llama)</option>
                <option value="mock">Offline: real engine, template lines</option>
              </select>
            </label>
          </div>
          {spec.description && <p className="mb-3 text-sm text-slate-400">{spec.description}</p>}
          {apiError && mode === 'live' && (
            <p className="mb-3 text-sm text-amber-400">NPC API error: {apiError}. <button className="underline" onClick={() => setMode('mock')}>Switch to offline brain</button></p>
          )}
          <GamePlayer key={worldId + mode} spec={spec} react={react} worldId={worldId} />
        </section>
      )}

      {published.length > 0 && (
        <section className="rounded-lg border border-slate-800 p-4">
          <h3 className="mb-2 text-sm font-semibold">Saved in this browser</h3>
          <ul className="space-y-1 text-sm">
            {published.map((p) => (
              <li key={p.hash}><button className="text-emerald-400 hover:underline" onClick={() => { const s = decodeSpec(p.hash); if (s) loadGame(s, 'Loaded from saved games.'); }}>{p.title}</button> <span className="text-xs text-slate-500">{new Date(p.savedAt).toLocaleString()}</span></li>
            ))}
          </ul>
        </section>
      )}
    </div></main>
  );
}
