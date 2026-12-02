'use client';

import { useState } from 'react';

interface Settings {
  apiUrl: string;
  playerChat: boolean;
  chatterEverySeconds: number;
  chatterRadius: number;
  fists: boolean;
  fistDamage: number;
  bravery: number;
  bubbleSeconds: number;
  personality: string;
  names: string;
}

const q = (s: string) => JSON.stringify(s);

function paperYaml(s: Settings, names: string[]): string {
  return [
    '# ABSURD VILLAGER BREEDING (Paper 26.3). Generated on mystics-smart-npc.vercel.app/absurd-villagers',
    '# Put in plugins/AbsurdVillagerBreeding/config.yml, then /avb reload (or restart).',
    `apiUrl: ${q(s.apiUrl.replace(/\/+$/, ''))}`,
    'requestTimeoutSeconds: 20',
    `bubbleSeconds: ${s.bubbleSeconds}`,
    'generations: 6',
    `playerChat: ${s.playerChat}`,
    `chatterEverySeconds: ${s.chatterEverySeconds}`,
    `chatterRadius: ${s.chatterRadius}`,
    `fists: ${s.fists}`,
    `fistDamage: ${s.fistDamage}`,
    `bravery: ${s.bravery}`,
    `personality: ${q(s.personality)}`,
    `names: [${names.map(q).join(', ')}]`,
    '',
  ].join('\n');
}

function forgeJson(s: Settings, names: string[]): string {
  const { names: _unused, ...rest } = s;
  void _unused;
  return JSON.stringify({ ...rest, apiUrl: s.apiUrl.replace(/\/+$/, ''), names }, null, 2) + '\n';
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Build a config for either jar in the browser. Nothing is uploaded or published. */
export default function Customise() {
  const [s, setS] = useState<Settings>({
    apiUrl: 'https://mystics-smart-npc.vercel.app',
    playerChat: true,
    chatterEverySeconds: 40,
    chatterRadius: 6,
    fists: true,
    fistDamage: 2,
    bravery: 0.6,
    bubbleSeconds: 3.5,
    personality: 'deadpan, says hrmm a lot, gossips about the family tree',
    names: '',
  });
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => ({ ...x, [k]: v }));
  const names = s.names.split(',').map((n) => n.trim()).filter(Boolean).slice(0, 100).map((n) => n.slice(0, 24));

  const num = (k: 'chatterEverySeconds' | 'chatterRadius' | 'fistDamage' | 'bravery' | 'bubbleSeconds', label: string, min: number, max: number, step: number) => (
    <label className="block text-sm">
      <span className="flex justify-between"><span>{label}</span><span className="tabular-nums text-zinc-500">{s[k]}</span></span>
      <input type="range" min={min} max={max} step={step} value={s[k]} onChange={(e) => set(k, Number(e.target.value))} className="w-full accent-emerald-600" />
    </label>
  );

  return (
    <section className="mt-6 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="text-lg font-semibold">Customise your mod</h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        Both jars read a settings file. Pick your settings and download the file for your loader. It is built in your browser; nothing is uploaded.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.playerChat} onChange={(e) => set('playerChat', e.target.checked)} />
            Players can chat with villagers (type in chat near one)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.fists} onChange={(e) => set('fists', e.target.checked)} />
            Villagers punch back with their fists
          </label>
          {num('fistDamage', 'Fist damage (half-hearts)', 0, 10, 0.5)}
          {num('bravery', 'Villager bravery', 0, 1, 0.05)}
          {num('chatterEverySeconds', 'Villagers chat with each other every … seconds', 10, 300, 5)}
          {num('chatterRadius', 'Chat distance between villagers (blocks)', 2, 16, 1)}
          {num('bubbleSeconds', 'Speech bubble seconds', 1.5, 8, 0.5)}
        </div>
        <div className="space-y-3">
          <label className="block text-sm">
            Villager personality
            <textarea value={s.personality} maxLength={300} onChange={(e) => set('personality', e.target.value)} rows={3}
              className="mt-1 w-full rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700" />
          </label>
          <label className="block text-sm">
            Villager names (comma separated, empty = built-in)
            <input value={s.names} onChange={(e) => set('names', e.target.value)} placeholder="Hilda, Bram, Olga…"
              className="mt-1 w-full rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700" />
          </label>
          <label className="block text-sm">
            Smart NPC API
            <input value={s.apiUrl} onChange={(e) => set('apiUrl', e.target.value)}
              className="mt-1 w-full rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700" />
          </label>
          <div className="flex flex-wrap gap-2 pt-2">
            <button onClick={() => download('config.yml', paperYaml(s, names), 'text/yaml')}
              className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500">
              Download config.yml (Paper)
            </button>
            <button onClick={() => download('absurdvillagers.json', forgeJson(s, names), 'application/json')}
              className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
              Download absurdvillagers.json (Forge)
            </button>
          </div>
          <p className="text-xs text-zinc-500">
            Paper: <code>plugins/AbsurdVillagerBreeding/config.yml</code> then <code>/avb reload</code>. Forge: <code>config/absurdvillagers.json</code>, then restart.
          </p>
        </div>
      </div>
    </section>
  );
}
