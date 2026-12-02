/**
 * Groq retires models over time. Instead of hard-coding one name, ask Groq which
 * models this key can use and pick the best Llama for the job. Cached per process.
 */
const GROQ_BASE = 'https://api.groq.com/openai/v1';
const NOT_CHAT = /(whisper|tts|guard|embed|playai|distil|orpheus|compound)/i;

let cache: { ids: string[]; at: number } | null = null;

async function listModels(key: string): Promise<string[]> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.ids;
  const res = await fetch(`${GROQ_BASE}/models`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(5000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`groq models ${res.status}`);
  const data = (await res.json()) as { data?: { id: string; active?: boolean }[] };
  const ids = (data.data ?? []).filter((m) => m.active !== false).map((m) => m.id);
  cache = { ids, at: Date.now() };
  return ids;
}

/** Score a model id: Llama first, then size preference. */
function score(id: string, size: 'small' | 'large'): number {
  const s = id.toLowerCase();
  let n = s.includes('llama') ? 100 : 0;
  const small = /(8b|instant|scout|17b|small|mini)/.test(s);
  const large = /(70b|maverick|versatile|405b|large)/.test(s);
  if (size === 'small') n += small ? 20 : large ? 5 : 10;
  else n += large ? 20 : small ? 5 : 10;
  const ver = s.match(/llama-?(\d+(?:\.\d+)?)/);
  if (ver) n += Number(ver[1]); // newer Llama wins ties
  return n;
}

/** Return `preferred` if Groq still serves it, otherwise the best available Llama. */
export async function resolveGroqModel(
  key: string,
  preferred: string | undefined,
  size: 'small' | 'large',
): Promise<string> {
  try {
    const ids = await listModels(key);
    if (preferred && ids.includes(preferred)) return preferred;
    const chat = ids.filter((id) => !NOT_CHAT.test(id));
    const best = chat.sort((a, b) => score(b, size) - score(a, size))[0];
    if (best) return best;
  } catch {
    /* fall through to the preferred name */
  }
  return preferred ?? (size === 'small' ? 'llama-3.1-8b-instant' : 'llama-3.3-70b-versatile');
}
