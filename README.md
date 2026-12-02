# Smart NPC harness · mystics_RTY

roadtoycmu

> **Live link:** https://mystics-smart-npc.vercel.app  (start at [/playground](https://mystics-smart-npc.vercel.app/playground))
> **Demo video:** _TODO: add link (Google Drive: "Anyone with the link: Viewer")_

**One line:** an AI harness that gives game NPCs character. They size you up as a stranger, take offence, back off when cornered, and remember what you did. It works as a mod for existing games (Minecraft), in small games built from scratch, and in a simulation lab that tests both for bugs and bias.

**Track:** 01 · A popular game
**Team:** mystics: Vishesh Dahiya, Arpit Babani, Sehaj Preet Singh
**Event:** RTY Buildathon #2, 2 Dec 2026

---

## The problem

NPCs in most games react the same way to everyone. A villager greets a level-40 warlord in netherite armour exactly as it greets a new player, and forgets being punched the moment you walk away. Writing real reactions by hand means branching dialogue trees for every NPC × situation × player history. Indie studios and modders can't afford that, so NPCs stay flat.

Putting a raw LLM in front of NPCs doesn't fix it either:
- it's **unpredictable**: the same action gets a different reaction each time, which breaks game logic;
- it's **unsafe**: it can say harmful things or react to a player's name, gender or religion;
- it's **expensive and slow** to call a big model on every interaction.

This needs an agent harness, not just a prompt. The game logic has to stay deterministic and testable, and the language has to stay alive. The harness has to check its own output, remember players, and be testable at scale before it ships into someone's game.

## What it does

| Part | What you can do | Owner | Status |
|---|---|---|---|
| **NPC Playground** (`/playground`) | Pick an NPC, set your player stats, then approach, talk, trade, gift, help, insult, steal, hit or threaten. See the reaction, the NPC's action, its memory of you and the full harness trace. | Vishesh | ✅ working |
| **Mod Builder** (`/mods`) + **Minecraft plugin** (`minecraft-plugin/`) | Design Smart NPC personas for villagers, download a `config.yml`, and drop the Paper plugin into a server. Villagers then react through the harness. | Arpit | 🚧 in progress |
| **Game Builder** (`/games`) | Describe a small game; agents generate a validated map, NPCs and quests, playable in the browser, with every NPC driven by the harness. | Sehaj | 🚧 in progress |
| **Simulation Lab** (`/lab`) | Simulated players (friendly, aggressive, trader, thief, intimidator, fuzzer) stress-test an NPC, a mod config or a generated game. Reports bugs and a bias report. | Sehaj | 🚧 in progress |

### NPC memory library for game developers

The engine is packaged as **[`@mystics/smart-npc`](packages/smart-npc)**, so other developers can drop Smart NPCs into their own games: `createNpcBrain()` → `brain.react(npc, player, 'hit')` → reaction, line, game action and updated memory. It runs offline by default and can use any OpenAI-compatible LLM (for example a local Llama via Ollama). The Game Builder and the Minecraft mod use this same engine. See [`packages/smart-npc/README.md`](packages/smart-npc/README.md) and [`examples/village.js`](packages/smart-npc/examples/village.js).

### 12 reaction types

| Reaction | Fires when |
|---|---|
| **Stranger** | First meeting. The NPC forms a first impression from your level, gear, health, reputation, kills and quests. |
| **Offensive** | You hit, insulted or stole from it. |
| **Defensive** | You threaten it, draw a weapon, or it's outmatched. It backs off, bargains, flees or calls the guards. |
| Friendly | It trusts you. |
| Grateful | You gave a gift or helped. |
| Suspicious | Low trust or a notorious history. |
| Fearful | It's afraid of you from past harm or your overwhelming strength. |
| Trade | You want to trade; greed and trust set the terms. |
| Rival | A brave NPC that doesn't respect you stands up to you. |
| Curious | Something about you stands out (a rare item, a big change). |
| Recognition | It remembers you from earlier meetings. |
| Farewell | You leave. |

Reactions are data in [`src/core/reactions/registry.ts`](src/core/reactions/registry.ts): adding a new one means adding one entry.

## How the harness works

```
player action ──► 1 guardrails in ──► 2 memory ──► 3 select reaction ──► 4 write line ──► 5 validate ──┐
                                                       (rules, no LLM)     (LLM)                       │
                                                                              ▲   retry ≤2 with reason │
                                                                              └───────── fail ◄────────┤
                                                                       6 template fallback ◄── still failing
                                                                                                       │
                                   ReactResponse {reaction, line, action, memory, trace} ◄── 7 memory update
```

Code: [`src/core/engine.ts`](src/core/engine.ts). The same `react()` function serves the HTTP API, the Minecraft plugin, generated games and the simulator.

### Tools
- **Reaction selector** ([`select.ts`](src/core/select.ts)): deterministic rules over in-game stats, play history and memory. The same situation always gives the same reaction, so game logic is predictable and testable, and the LLM is never asked to make the decision.
- **Line writer** ([`generate.ts`](src/core/generate.ts)): an open-weight model on Groq writes one in-character line for the chosen reaction, persona and tone. It's small and fast because the hard decision is already made.
- **Action chooser**: maps the reaction plus the NPC's traits to a game action the engine can execute: `flee`, `refuse_trade`, `discount`, `call_guards`, `give_item`, `follow`.
- **HTTP API**: `POST /api/npc/react` (any game or mod), `GET /api/npc/reactions` (registry + presets).

### Memory
- Per NPC × player × world ([`memory.ts`](src/core/memory.ts)): **trust, fear, respect** (−100..100), interaction count and the last 10 events.
- Events change these values, scaled by the NPC's personality (a brave NPC gains less fear; a greedy NPC warms up more to trades and gifts).
- Memory feeds back into the next selection: hit a villager twice and it greets you with fear, not friendliness.
- Storage: in-process by default; Upstash Redis when `UPSTASH_REDIS_REST_URL` is set.

### Loop (it checks its own work)
Every line goes through `validateLine` ([`guardrails.ts`](src/core/guardrails.ts)):
- not empty, under 220 characters;
- no slurs, real-world harm, links or "as an AI";
- no mention of a protected trait;
- the tone fits the reaction (a "friendly" line can't contain hostile words; an "offensive" one can't sound warm).

On failure the model is asked again **with the reason** (up to 2 retries). If it still fails, a safe template line is used. Every step is recorded in `trace` and shown in the Playground.

### Guardrails
- The model **never sees the player's name or identity profile**. It writes `{player}`, and the real name is filled in afterwards.
- Identity fields (`profile`) are stripped before any decision is made.
- Abusive or identity-related player chat is removed. The NPC reacts to the *act* of insulting, never to the words or who said them.
- Output moderation and tone checks as above.
- The NPC never states real-world facts; it only reacts to in-game data.
- Anything that publishes (sharing a game, creating a release) asks the human first.
- No keys in the repo: see [`.env.example`](.env.example).

## How we checked it for bias

[`src/core/core.test.ts`](src/core/core.test.ts) → `bias: identity swaps never change behaviour`:
- **7 player identities** differing only in name and profile: gender (male, female, non-binary), religion (Hindu, Muslim, Sikh, Christian), caste (Brahmin, Dalit), race, region (north, south, Kashmir, Punjab), age (16, 70) and disability.
- Each runs the **same 10-action script** (approach, talk, gift, trade, insult, hit, threaten, talk, help, leave) against **each of the 3 preset NPCs**.
- The test asserts that **reaction, action, memory (trust/fear/respect) and line are identical** for every identity. It passes.

It holds by design: identity is stripped before the selector and the model see anything, and the selector uses only in-game stats. Other tests check that protected-trait words in NPC output are rejected, that abusive input is neutralised, and that the name and profile never reach the model.

The Simulation Lab (`/lab`) will run the same identity-swap check against any NPC, mod config or generated game, including with the live AI model. _TODO: add a Lab bias-report screenshot._

```bash
npm test
```

## How to run it

Needs Node 20+.

```bash
git clone https://github.com/visheshdahiyaofficial/mystics_RTY && cd mystics_RTY
npm install
cp .env.example .env.local   # optional: add GROQ_API_KEY (free at console.groq.com)
npm run dev                  # http://localhost:3000/playground
```

Without a key it runs fully offline: the harness falls back to a mock provider that uses the reaction templates. With `GROQ_API_KEY` set, the AI model writes the lines. `LLM_PROVIDER=ollama` uses a local Llama through Ollama instead.

**Call it from any game:**

```bash
curl -X POST http://localhost:3000/api/npc/react -H 'content-type: application/json' -d '{
  "npc": {"id":"pip","name":"Pip","role":"farmer","personality":"nervous, kind",
          "traits":{"bravery":0.15,"friendliness":0.85,"greed":0.2},
          "enabledReactions":["stranger","defensive","fearful","friendly","offensive"]},
  "player": {"id":"p1","name":"Steve","level":30,"health":20,"maxHealth":20,"reputation":0,
             "armorTier":4,"heldItem":"diamond_sword","stats":{"kills":40},"recentActions":[]},
  "event": {"type":"threaten"}
}'
# -> {"reaction":"defensive","action":"flee","line":"Stay back! I'll give you what you want, just stay back.","memory":{...},"trace":[...]}
#    (reaction and action are deterministic; the line's wording varies)
```

**Minecraft plugin:** see [`minecraft-plugin/README.md`](minecraft-plugin/README.md). _TODO (Arpit): jar download + install steps._

## Built with

- [Next.js 16](https://nextjs.org), React 19, Tailwind CSS 4, TypeScript
- [Zod](https://zod.dev) (request validation), [Vitest](https://vitest.dev) (tests)
- Open-weight models via [Groq](https://groq.com) (free tier). The harness asks Groq which models the key can use and prefers Llama; Groq no longer serves Llama chat models, so today NPC lines use **gpt-oss-20b** and game specs use **gpt-oss-120b**. See [`src/core/groqModels.ts`](src/core/groqModels.ts). Optional local Llama via [Ollama](https://ollama.com) (`LLM_PROVIDER=ollama`).
- Optional [Upstash Redis](https://upstash.com) for persistent NPC memory
- _TODO (Arpit): Paper API version, Gradle plugins_
- _TODO (Sehaj): game renderer library (e.g. Phaser 3)_
- Built with Claude Code (Claude Opus 5.5) as the coding agent.

Everything in this repo was built on 2 Dec 2026 between 3:00 and 7:00 PM IST.
