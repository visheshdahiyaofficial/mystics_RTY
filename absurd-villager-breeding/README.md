# ABSURD VILLAGER BREEDING (Paper 26.3)

roadtoycmu · a use case built on the mystics Smart NPC library

Every villager gets a name and a sex (♂/♀); only a male and a female can breed. Every baby is recorded in a family tree (`plugins/AbsurdVillagerBreeding/family.yml`). When two villagers breed, the plugin sends both parents and their recorded ancestors to the Smart NPC library (`POST {apiUrl}/api/villagers/breed`). The library works out how they're related (strangers, cousins N times removed, siblings, parent and child, looped trees) and writes a 4-line conversation that shows up as speech bubbles over their heads. The more tangled the family tree, the more absurd the conversation. The jokes are kept all-ages, and every line is checked by the library's guardrails.

Try it without Minecraft: https://mystics-smart-npc.vercel.app/absurd-villagers

## Features (0.2.0)

- **Speech bubbles** over villagers' heads for every line.
- **Talk to villagers:** type in chat while looking at or standing next to a villager; it answers through the Smart NPC engine (`/api/npc/react`).
- **Villagers chat with each other** every `chatterEverySeconds` (`/api/villagers/chatter`), flavoured by how they're related.
- **Fists:** hit a villager (or make it angry in chat) and it punches back (`fists`, `fistDamage`).
- **Customise on the website:** https://mystics-smart-npc.vercel.app/absurd-villagers → *Customise your mod* downloads a ready config for either jar.

## Install

1. Paper **26.3** server, Java 25+.
2. Put [`release/AbsurdVillagerBreeding-0.2.0.jar`](release/AbsurdVillagerBreeding-0.2.0.jar) in `plugins/` and start the server.
3. Breed villagers as usual (beds + food).

Commands (op): `/avb tree` (look at a villager: parents and grandparents), `/avb sex male|female` (set up a demo), `/avb reload`.
Config: `apiUrl` (defaults to the live site), `bubbleSeconds`, `generations`, `requestTimeoutSeconds`.

## Build

Compiled with `javac --release 25` against `io.papermc.paper:paper-api:26.3.build.49-alpha` (see `build.gradle.kts`, or run `./gradlew build` with network access).

**Status:** compiles against the Paper 26.3 API and the API endpoint is tested live. Not yet tested in-game on a running server.
