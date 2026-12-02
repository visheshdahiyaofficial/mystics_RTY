# @mystics/smart-npc

roadtoycmu · built by team mystics at RTY Buildathon #2

An NPC memory and reaction library for game developers. Your NPCs size players up as strangers, take offence, back off when cornered, get grateful, hold grudges and remember who did what. The same library powers the [live demo](https://mystics-smart-npc.vercel.app), the Minecraft mod and the generated games in this repo.

- **Deterministic:** fixed rules choose the reaction from in-game stats, play history and memory. The same situation always gives the same reaction, so your game logic stays predictable and testable.
- **Memory:** for every NPC × player × world it keeps trust, fear and respect (−100..100), an interaction count and the last 10 events. Personality traits scale how fast these change.
- **Optional LLM for lines:** any OpenAI-compatible endpoint (local Llama via Ollama, Groq, LM Studio …) writes the line. With no LLM it works fully offline with built-in lines.
- **Guardrails:** the model never sees the player's name or identity. Every line is checked for harmful content, mentions of protected traits and the wrong tone, retried up to 2 times, then replaced with a safe line if it still fails.
- **Bias-tested:** identical actions from players of different gender, religion, caste, race, region, age or disability give identical reactions and memory (see `src/core/core.test.ts`).

## Install

```bash
git clone https://github.com/visheshdahiyaofficial/mystics_RTY && cd mystics_RTY && npm install
cd packages/smart-npc && npm pack     # -> mystics-smart-npc-0.1.0.tgz
# then, in your game:  npm install /path/to/mystics-smart-npc-0.1.0.tgz
```

Node 18+. Works from JavaScript or TypeScript (types included).

## 30-second example

```js
const { createNpcBrain } = require('@mystics/smart-npc');   // or: import { createNpcBrain } from '@mystics/smart-npc'

const brain = createNpcBrain({ worldId: 'save-slot-1' });  // offline; no key, no network

const bora = {
  id: 'bora', name: 'Bora', role: 'village blacksmith',
  personality: 'gruff, proud of her craft, hates thieves',
  traits: { bravery: 0.85, friendliness: 0.4, greed: 0.5 },          // 0..1
  enabledReactions: ['stranger', 'offensive', 'defensive', 'friendly', 'grateful', 'trade', 'recognition', 'farewell'],
};
const player = {
  id: 'player-1', name: 'Asha', level: 12, health: 18, maxHealth: 20,
  reputation: 10, armorTier: 2, heldItem: 'iron_sword',
  stats: { kills: 120, questsDone: 3 }, recentActions: [],
};

const r = await brain.react(bora, player, 'steal');
// r.reaction -> 'offensive'      r.action -> 'refuse_trade'
// r.line     -> e.g. 'Keep your hands to yourself. We are done talking.'
// r.memory   -> { trust: -32, fear: 3, respect: -15, interactions: 1, ... }
// r.trace    -> every harness step (guardrail, select, generate, validate, retry, fallback, memory)
```

Try it: `node examples/village.js` (or `OLLAMA=1 node examples/village.js` with [Ollama](https://ollama.com) running `llama3.2`).

## API

| Function | What it does |
|---|---|
| `createNpcBrain({ llm?, memory?, worldId? })` | Creates a brain. Defaults: offline lines, in-process memory. |
| `brain.react(npc, player, event)` | Main call. `event` is `'talk'` or `{ type: 'gift', item: 'bread', text?: '...' }`. Returns `{ reaction, line, action, memory, trace, source }`. |
| `brain.recall(npcId, playerId)` | What the NPC remembers about this player (`null` if they've never met). |
| `brain.remember(npc, playerId, eventType)` | Update memory without a line (an off-screen event). |
| `brain.forget(npcId, playerId)` | Reset memory (new game). |
| `openAICompatible({ baseUrl, model, apiKey? })` | Use any OpenAI-compatible chat API to write lines. |
| `listReactions()`, `REACTIONS` | The 12 reaction types, with triggers, tone and default action. |
| `selectReaction`, `validateLine`, `sanitizePlayer` | The building blocks, if you want to compose your own pipeline. |

**Events:** `approach`, `talk`, `hit`, `insult`, `gift`, `trade`, `steal`, `threaten`, `help`, `leave`.
**Reactions:** `stranger`, `offensive`, `defensive`, `friendly`, `grateful`, `suspicious`, `fearful`, `trade`, `rival`, `curious`, `farewell`, `recognition`.
**Actions your game executes:** `none`, `flee`, `refuse_trade`, `discount`, `follow`, `call_guards`, `give_item`.

### Saving memory with your game

Pass any object with `get(key)` and `set(key, memory)`:

```js
const saved = new Map(Object.entries(JSON.parse(localStorage.npc || '{}')));
const brain = createNpcBrain({
  memory: {
    get: async (k) => saved.get(k) ?? null,
    set: async (k, m) => { saved.set(k, m); localStorage.npc = JSON.stringify(Object.fromEntries(saved)); },
  },
});
```

### Player stats the rules use

`level`, `health`/`maxHealth`, `armorTier` (0–5), `heldItem` (weapons and rare items are recognised), `reputation` (−100..100), and in `stats`: `kills` (combat experience), `playerKills`, `villagersKilled`, `villagersHit` (notoriety), `trades`, `questsDone`. Extra stats are passed to the LLM as context. Identity data (`name`, `profile`) is **never** used for decisions.

## Not a JavaScript game?

Call the hosted harness over HTTP from Unity, Godot, Unreal or a Minecraft plugin:

```
POST https://mystics-smart-npc.vercel.app/api/npc/react
{ "npc": {...}, "player": {...}, "event": { "type": "hit" }, "worldId": "my-game" }
```

## License

MIT
