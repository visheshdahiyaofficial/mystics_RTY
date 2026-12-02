package dev.mystics.smartnpc;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.bukkit.Material;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.FileConfiguration;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.logging.Logger;

/** Typed view of config.yml. Personas are kept as JSON in the NpcPersona shape. */
public final class SmartNpcConfig {
    static final Set<String> REACTIONS = Set.of("stranger", "offensive", "defensive", "friendly", "grateful",
            "suspicious", "fearful", "trade", "rival", "curious", "farewell", "recognition");

    final String apiUrl;
    final String worldId;
    final int timeoutSeconds;
    final long cooldownMillis;
    final double threatenRadius;
    final double lowHealthFraction;
    final double hearingRadius;
    final Material giftItem;
    final boolean debug;
    final Map<String, JsonObject> personas = new HashMap<>();
    final Map<String, String> professions = new HashMap<>();

    SmartNpcConfig(FileConfiguration c, Logger log) {
        String url = c.getString("apiUrl", "http://localhost:3000").trim();
        apiUrl = url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
        worldId = c.getString("worldId", "minecraft");
        timeoutSeconds = Math.max(1, c.getInt("requestTimeoutSeconds", 10));
        cooldownMillis = Math.max(0, (long) (c.getDouble("cooldownSeconds", 3) * 1000));
        threatenRadius = c.getDouble("threatenRadius", 4);
        lowHealthFraction = c.getDouble("lowHealthFraction", 0.5);
        hearingRadius = c.getDouble("hearingRadius", 16);
        Material g = Material.matchMaterial(c.getString("giftItem", "BREAD"));
        giftItem = g == null ? Material.BREAD : g;
        debug = c.getBoolean("debug", false);

        for (Map<?, ?> raw : c.getMapList("personas")) {
            JsonObject p = toPersona(raw, log);
            if (p != null) personas.put(p.get("id").getAsString(), p);
        }
        ConfigurationSection prof = c.getConfigurationSection("professions");
        if (prof != null) {
            for (String k : prof.getKeys(false)) {
                String id = prof.getString(k);
                if (id != null && personas.containsKey(id)) professions.put(k.toUpperCase(Locale.ROOT), id);
                else log.warning("professions." + k + " points to unknown persona '" + id + "'");
            }
        }
        if (personas.isEmpty()) log.warning("No valid personas in config.yml - villagers will stay silent.");
    }

    /** Persona for a villager profession key (e.g. "LIBRARIAN"), or null. */
    JsonObject personaFor(String professionKey) {
        String id = professions.getOrDefault(professionKey.toUpperCase(Locale.ROOT), professions.get("DEFAULT"));
        return id == null ? null : personas.get(id);
    }

    private static JsonObject toPersona(Map<?, ?> raw, Logger log) {
        Object id = raw.get("id"), name = raw.get("name");
        if (id == null || name == null) {
            log.warning("Skipping persona without id/name: " + raw);
            return null;
        }
        JsonObject p = new JsonObject();
        p.addProperty("id", id.toString());
        p.addProperty("name", name.toString());
        p.addProperty("role", String.valueOf(raw.containsKey("role") ? raw.get("role") : "villager"));
        p.addProperty("personality", String.valueOf(raw.containsKey("personality") ? raw.get("personality") : "polite"));
        JsonObject traits = new JsonObject();
        Map<?, ?> t = raw.get("traits") instanceof Map<?, ?> m ? m : Map.of();
        for (String k : List.of("bravery", "friendliness", "greed")) {
            double v = t.get(k) instanceof Number n ? n.doubleValue() : 0.5;
            traits.addProperty(k, Math.max(0, Math.min(1, v)));
        }
        p.add("traits", traits);
        JsonArray reactions = new JsonArray();
        if (raw.get("enabledReactions") instanceof List<?> list) {
            for (Object r : list) {
                if (REACTIONS.contains(String.valueOf(r))) reactions.add(String.valueOf(r));
                else log.warning("Persona " + id + ": unknown reaction '" + r + "' ignored");
            }
        }
        if (reactions.isEmpty()) REACTIONS.forEach(reactions::add);
        p.add("enabledReactions", reactions);
        if (raw.get("worldContext") != null) p.addProperty("worldContext", raw.get("worldContext").toString());
        return p;
    }
}
