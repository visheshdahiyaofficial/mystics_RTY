// Encodes a GameSpec into a URL fragment. The fragment never leaves the browser
// (it is not sent to any server), so a share link publishes nothing by itself.
import { validateGameSpec, type GameSpec } from './gamespec';

export function encodeSpec(spec: GameSpec): string {
  const bytes = new TextEncoder().encode(JSON.stringify(spec));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSpec(s: string): GameSpec | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const v = validateGameSpec(JSON.parse(json));
    return v.ok ? v.spec : null;
  } catch { return null; }
}

export interface PublishedGame { title: string; savedAt: string; hash: string }
const KEY = 'mystics.publishedGames';

export function listPublished(): PublishedGame[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
}

/** Saves to this browser only. Call only after the user confirmed. */
export function savePublished(spec: GameSpec): PublishedGame {
  const entry = { title: spec.title, savedAt: new Date().toISOString(), hash: encodeSpec(spec) };
  localStorage.setItem(KEY, JSON.stringify([entry, ...listPublished().filter((p) => p.hash !== entry.hash)].slice(0, 20)));
  return entry;
}
