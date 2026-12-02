# SmartNPC: Minecraft mod for the mystics Smart NPC harness

`roadtoycmu` · RTY Buildathon #2 · Track 01 (A popular game)

A Paper 1.21 server plugin that turns villagers into **Smart NPCs**. Each interaction becomes a harness event. The harness (`POST /api/npc/react`) uses deterministic rules to pick the reaction from the player's real stats, play history and the NPC's memory. Llama then writes the line, which is validated with up to 2 retries and falls back to a template. The plugin shows the line in chat and the villager acts on it.

## Install (server owners)

1. A **Paper 1.21.x** server on **Java 21**.
2. Download `SmartNPC-0.1.0.jar` from the [latest release](https://github.com/visheshdahiyaofficial/mystics_RTY/releases/latest) (or build it, see below) and put it in `plugins/`.
3. Start the server once. This creates `plugins/SmartNPC/config.yml`.
4. Design your NPCs in the **Mod Builder** (`/mods` on the web app), click **Download config.yml** and replace `plugins/SmartNPC/config.yml` with it. Or edit it by hand.
5. Run `/smartnpc reload`, then `/smartnpc ping` to check the server can reach the API.

## In-game

| You do | Event sent | Example reactions → actions |
|---|---|---|
| Right-click a villager for the first time | `approach` | stranger, suspicious → `refuse_trade` |
| Right-click again later | `talk` | recognition, friendly, curious |
| Say the villager's name in chat ("hi Brann, any swords?") | `talk` + text | friendly, rival |
| Hit a villager (melee or arrow) | `hit` | fearful → `flee`, offensive → `call_guards` |
| Hold a sword/axe/mace/trident within 4 blocks of a hurt or cornered villager | `threaten` | fearful → `flee`, defensive → `call_guards` |
| Sneak + right-click while holding an item | `gift` | grateful → `discount` / `give_item` |
| Take a trade result | `trade` | trade, friendly → `discount` |
| Close the trade screen | `leave` | farewell |

**Actions:** `flee` runs ~12 blocks away · `refuse_trade` closes trading and blocks it for 60 s · `discount` gives Hero of the Village (vanilla price discount) for 2 min · `call_guards` makes nearby iron golems target the player · `follow` walks after the player for 10 s · `give_item` tosses the configured gift item.

**Commands** (op): `/smartnpc status` · `/smartnpc reload` · `/smartnpc ping` (sends a test event to the API) · `/smartnpc inspect` (look at a villager: persona, your reputation, its memory of you).

## What is sent (and what isn't)

The plugin builds `PlayerState` only from gameplay data: XP level, health, armour tier (0–5, from worn armour), held item, vanilla statistics (mob/player kills, villager trades, villager talks, villagers killed, deaths), plugin counters (villagers hit, gifts given), **vanilla villager gossip** as `reputation` (−100..100), and the last 8 actions.

It never reads or sends identity data: no skin, locale, IP address or chat history. The `profile` field is never filled. The player's in-game username is sent only so the NPC can address them.

## Harness behaviour in the plugin

- **Never blocks the game.** HTTP runs on the JDK `HttpClient`'s own threads, and results are applied back on the main thread.
- **Fails safe.** If the API is down, slow (`requestTimeoutSeconds`) or returns something invalid, the plugin logs a warning (at most once per 10 s) and does nothing in-game.
- **Cooldown.** At most one call per player every `cooldownSeconds` for the same kind of event. A *different* event (e.g. a hit right after talking) still gets through. `threaten` has its own 20 s cooldown per villager.
- **Memory is per villager.** Each villager is sent as `<personaId>-<first 8 chars of its UUID>`, so two librarians remember you separately. `worldId` in the config keeps servers apart.

## config.yml

```yaml
apiUrl: "https://<your-deployment>.vercel.app"   # harness base URL
worldId: "minecraft-demo"
requestTimeoutSeconds: 10
cooldownSeconds: 3
threatenRadius: 4
lowHealthFraction: 0.5
hearingRadius: 16          # players this close see the NPC's line
giftItem: BREAD            # item used by the give_item action
debug: true                # show reaction/action/source in the action bar
personas:                  # NpcPersona shape (src/core/types.ts)
  - id: blacksmith
    name: Brann
    role: village blacksmith
    personality: gruff, proud of his work
    traits: { bravery: 0.8, friendliness: 0.4, greed: 0.6 }
    enabledReactions: [stranger, offensive, defensive, friendly, trade, farewell, recognition]
professions:               # villager profession -> persona id
  ARMORER: blacksmith
  default: villager
```

## Build from source

```bash
cd minecraft-plugin
./gradlew shadowJar        # Windows: gradlew.bat shadowJar
# -> build/libs/SmartNPC-0.1.0.jar
```

Needs JDK 21. If Gradle fails with TLS/SSL errors behind antivirus or a corporate proxy on Windows, add `-Djavax.net.ssl.trustStoreType=Windows-ROOT` to `JAVA_TOOL_OPTIONS`.

## Test without the web app

`mock-api/mock-server.mjs` is a deterministic stand-in for `/api/npc/react`, with no LLM and no keys:

```bash
node minecraft-plugin/mock-api/mock-server.mjs   # http://localhost:3000/api/npc/react
```

Set `apiUrl: "http://localhost:3000"` and run `/smartnpc ping`.

## Built with

Paper API 1.21.4, Gson (bundled with Paper), JDK `java.net.http`, Gradle 8.11 + Shadow (`com.gradleup.shadow`).
