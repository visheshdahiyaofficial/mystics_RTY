# ABSURD VILLAGER BREEDING (Forge 26.3)

roadtoycmu · Forge version of the [Paper plugin](../absurd-villager-breeding), built on the mystics Smart NPC library

Villagers get a name and a sex (♂/♀) shown on their name tag. Only a male and a female can breed. Every baby is recorded in a family tree (`config/absurdvillagers-family.json`). When villagers breed, the mod sends both parents and their recorded ancestors to the Smart NPC library (`POST https://mystics-smart-npc.vercel.app/api/villagers/breed`). The library works out how they're related and writes a 4-line conversation that gets more absurd as the tree tangles. Each line shows over the speaking villager's head (its name tag briefly turns into the speech bubble) and in nearby players' chat. The action bar shows the relationship and an absurdity level.

Try it without Minecraft: https://mystics-smart-npc.vercel.app/absurd-villagers

## Install

Forge **26.3** (66.x), Java 25. Put [`release/AbsurdVillagerBreeding-Forge-26.3-0.1.0.jar`](release/AbsurdVillagerBreeding-Forge-26.3-0.1.0.jar) in `mods/`. It works on single-player and dedicated servers (all logic is server-side).
Use a different API server with `-Dabsurdvillagers.api=http://localhost:3000`.

## Build

`./gradlew build` (ForgeGradle 7, Forge `26.3-66.1.9`). ForgeGradle also needs a Java 8 JDK for one setup step; it downloads one itself if it has network access.

**Status:** compiles against Forge 26.3-66.1.9 / Minecraft 26.3. Not yet tested in-game.
