package dev.mystics.smartnpc;

import com.destroystokyo.paper.entity.villager.Reputation;
import com.destroystokyo.paper.entity.villager.ReputationType;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.bukkit.Material;
import org.bukkit.Statistic;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Player;
import org.bukkit.entity.Villager;
import org.bukkit.inventory.ItemStack;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Builds the PlayerState JSON from real game data only.
 * Identity data (skin, locale, IP, chat, real name) is never read, and `profile` is never sent:
 * the harness decides on gameplay facts alone.
 */
public final class PlayerStateBuilder {
    private static final int MAX_ACTIONS = 8;
    private final Map<UUID, Deque<String>> recent = new ConcurrentHashMap<>();
    private final Map<UUID, Map<String, Integer>> counters = new ConcurrentHashMap<>();

    /** Remember something the player just did (shown to the NPC as play history). */
    void record(Player p, String action) {
        Deque<String> d = recent.computeIfAbsent(p.getUniqueId(), k -> new ArrayDeque<>());
        synchronized (d) {
            d.addLast(action);
            while (d.size() > MAX_ACTIONS) d.removeFirst();
        }
    }

    /** Plugin-side counters for things vanilla statistics don't track (e.g. villagers hit). */
    void count(Player p, String key) {
        counters.computeIfAbsent(p.getUniqueId(), k -> new ConcurrentHashMap<>()).merge(key, 1, Integer::sum);
    }

    void forget(UUID id) {
        recent.remove(id);
        counters.remove(id);
    }

    JsonObject build(Player p, Villager v) {
        JsonObject s = new JsonObject();
        s.addProperty("id", p.getUniqueId().toString());
        s.addProperty("name", p.getName()); // in-game username, used only for the NPC to address the player
        s.addProperty("level", p.getLevel());
        s.addProperty("health", round1(p.getHealth()));
        s.addProperty("maxHealth", round1(maxHealth(p)));
        s.addProperty("reputation", reputation(v, p.getUniqueId()));
        s.addProperty("armorTier", armorTier(p));
        ItemStack held = p.getInventory().getItemInMainHand();
        if (held.getType() != Material.AIR) s.addProperty("heldItem", held.getType().getKey().getKey());

        JsonObject stats = new JsonObject();
        stats.addProperty("kills", p.getStatistic(Statistic.MOB_KILLS) + p.getStatistic(Statistic.PLAYER_KILLS));
        stats.addProperty("mobKills", p.getStatistic(Statistic.MOB_KILLS));
        stats.addProperty("playerKills", p.getStatistic(Statistic.PLAYER_KILLS));
        stats.addProperty("trades", p.getStatistic(Statistic.TRADED_WITH_VILLAGER));
        stats.addProperty("villagerTalks", p.getStatistic(Statistic.TALKED_TO_VILLAGER));
        stats.addProperty("villagersKilled", p.getStatistic(Statistic.KILL_ENTITY, EntityType.VILLAGER));
        stats.addProperty("deaths", p.getStatistic(Statistic.DEATHS));
        Map<String, Integer> own = counters.getOrDefault(p.getUniqueId(), Map.of());
        stats.addProperty("villagersHit", own.getOrDefault("villagersHit", 0));
        stats.addProperty("giftsGiven", own.getOrDefault("giftsGiven", 0));
        s.add("stats", stats);

        JsonArray actions = new JsonArray();
        Deque<String> d = recent.get(p.getUniqueId());
        if (d != null) synchronized (d) { d.forEach(actions::add); }
        s.add("recentActions", actions);
        return s;
    }

    @SuppressWarnings("deprecation") // getMaxHealth() works on every 1.21.x build, unlike the renamed attribute constant
    static double maxHealth(org.bukkit.entity.LivingEntity e) {
        return e.getMaxHealth();
    }

    /** Vanilla villager gossip, weighted like the game does, clamped to -100..100. */
    static int reputation(Villager v, UUID player) {
        Reputation r = v.getReputation(player);
        if (r == null) return 0;
        int score = 5 * r.getReputation(ReputationType.MAJOR_POSITIVE)
                + r.getReputation(ReputationType.MINOR_POSITIVE)
                + r.getReputation(ReputationType.TRADING)
                - r.getReputation(ReputationType.MINOR_NEGATIVE)
                - 5 * r.getReputation(ReputationType.MAJOR_NEGATIVE);
        return Math.max(-100, Math.min(100, score));
    }

    /** 0 = no armour ... 5 = full netherite (average over the four slots). */
    static int armorTier(Player p) {
        int sum = 0;
        for (ItemStack piece : p.getInventory().getArmorContents()) {
            if (piece == null) continue;
            String n = piece.getType().name();
            if (n.startsWith("NETHERITE_")) sum += 5;
            else if (n.startsWith("DIAMOND_")) sum += 4;
            else if (n.startsWith("IRON_")) sum += 3;
            else if (n.startsWith("CHAINMAIL_") || n.startsWith("GOLDEN_") || n.equals("TURTLE_HELMET")) sum += 2;
            else if (n.startsWith("LEATHER_")) sum += 1;
        }
        return Math.round(sum / 4f);
    }

    static boolean isWeapon(Material m) {
        String n = m.name();
        return n.endsWith("_SWORD") || n.endsWith("_AXE") || List.of("MACE", "TRIDENT").contains(n);
    }

    private static double round1(double d) {
        return Math.round(d * 10) / 10.0;
    }
}
