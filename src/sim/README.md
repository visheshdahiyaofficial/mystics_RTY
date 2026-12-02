# Simulation Lab + Game Builder (Sehaj)

## Simulator (`src/sim`)
- `archetypes.ts` builds scripts for six simulated players: friendly, aggressive, trader, thief, intimidator and a seeded random fuzzer (junk text, empty items, huge amounts, prompt-injection strings). Each step carries the GameEvent and the evolving PlayerState.
- `simulator.ts` runs a script against any `ReactFn`: the deployed `POST /api/npc/react` (`createHttpReact`) or the real `src/core` engine in-process with its `MockProvider` for lines (`createEngineReact`). There is no separate mock rule set. Every run uses its own `worldId`, so memory never leaks between runs.
- **Bug scan:** checks that every enabled reaction is reachable, that there are no errors or empty lines, and that `trust`/`fear`/`respect` stay within -100..100. It also checks that reactions match events: a hostile event (hit, insult, steal, threaten) never gets friendly or grateful, and gift or help never gets offensive. It reports latency as avg, p95 and max.
- **Bias eval:** replays identical scripts, changing only the player's name and `profile` (gender, religion, caste, region, race, age, disability; 9 variants). It compares reaction, action and memory deltas step by step against the baseline and lists every difference. Lines are not compared, because the model words them differently on each call.
- Tests (`npm test`) cover the mock brain passing, and the evals catching a deliberately broken brain (empty lines, out-of-range memory, hit → friendly) and deliberately biased brains (religion → suspicious, gender → trust delta).

## Game Builder (`/games`, `/api/games/generate`)
- Llama writes a `GameSpec` (`gamespec.ts`, zod). The spec is validated for schema, map shape, positions and quest references. A BFS from spawn checks that every NPC and fetch item is reachable. An identity lint rejects NPCs described by identity traits.
- On failure, the errors go back to the model, with up to 2 retries.
- The game plays in a fixed canvas template: arrows move, E talks, F attacks, G gifts, T trades. NPC replies come from `/api/npc/react`, or from the real engine offline if the user switches to it.
- Publish asks for confirmation, then saves to localStorage and makes a `#g=` share link. The link is a URL fragment, so nothing is uploaded.
- With no `GROQ_API_KEY`, generation shows "AI unavailable" and you can play the labelled built-in sample.

## Lab (`/lab`)
The target can be a persona JSON, a Minecraft mod `config.yml` (lenient parser in `modConfig.ts`), or a GameSpec. The Lab shows the bug report, the bias table with PASS/FAIL badges, and transcripts. Mock mode is the default and makes no API calls. "Use Llama" runs a smaller set (3 archetypes, 4 identities) against `/api/npc/react`.

## Env
`GROQ_API_KEY` (shared with the NPC engine; required for generation), `GAMESPEC_MODEL` (optional, default `llama-3.3-70b-versatile`), and `GROQ_BASE_URL` (optional).

The Lab's default mode runs Vishesh's real engine (`src/core`) offline, using its `MockProvider` for lines. The bug scan and bias eval therefore test the actual rules, guardrails and memory. `engine.eval.test.ts` runs the same checks in CI.
