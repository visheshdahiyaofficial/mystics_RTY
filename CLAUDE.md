# mystics_RTY — Smart NPC harness (team rules for every Claude Code session)

RTY Buildathon #2, Track 01. **Deadline 7:00 PM IST. Feature freeze 18:15.** Team: Vishesh Dahiya, Arpit Babani, Sehaj Preet Singh.

## Never
- Touch `RTY-BRIEF.md` or `START.md`. Never make another start commit. Never force-push, rebase or rewrite `main`.
- Commit API keys. Use `.env.local` (git-ignored); keep `.env.example` updated.
- Let identity (gender, caste, religion, race, region, age, disability, or the player's name) affect NPC behaviour.
- Publish, post, spend money or change real data without the human confirming first.

## Ownership — only edit your own folders
| Person | Owns |
|---|---|
| Vishesh | `src/core/**`, `src/app/api/npc/**`, `src/app/playground/**`, `src/app/page.tsx`, `src/app/layout.tsx`, README, deploy |
| Arpit | `minecraft-plugin/**`, `src/app/mods/**`, `src/app/api/mods/**` |
| Sehaj | `src/sim/**`, `src/app/games/**`, `src/app/api/games/**`, `src/app/lab/**` |

`src/core/types.ts` is **the contract**: only Vishesh changes it. Need a change? Ask in the team chat.
`package.json`: adding a dependency is fine; mention it in your PR.

## Workflow
- Branch per person: `vishesh/*`, `arpit/*`, `sehaj/*`. Small PRs to `main`, merge often. `git pull --rebase origin main` before pushing your branch.
- Before a PR: `npm run build` and `npm test` pass.
- This is Next.js 16 — read `node_modules/next/dist/docs/` before using an API you're unsure about.

## The engine (use it, don't re-implement it)
```ts
import { react, MockProvider, createMemoryStore, PRESET_NPCS, SAMPLE_PLAYER, listReactions } from '@/core';
const res = await react({ npc, player, event: { type: 'hit' }, worldId }, { llm: new MockProvider(), memory: createMemoryStore() });
```
- HTTP: `POST /api/npc/react` (body `ReactRequest` → `ReactResponse`, CORS open). `GET /api/npc/reactions` → reaction list + preset NPCs + active provider.
- Flow: guardrails strip identity → deterministic `selectReaction` (stats + history + memory) → Llama writes the line → `validateLine` → retry ≤2 → template fallback → memory update. Every step lands in `trace`.
- No key? `LLM_PROVIDER=auto` falls back to the mock provider, so everything runs offline.
- Run `npm test` — `src/core/core.test.ts` includes the bias-swap test.
