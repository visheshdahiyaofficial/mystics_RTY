package dev.mystics.smartnpc;

import com.google.gson.JsonObject;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Villager;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Smart NPC for Paper: turns villager interactions into harness events, asks the
 * mystics API how the villager reacts, then says the line and applies the action in-game.
 */
public final class SmartNpcPlugin extends JavaPlugin {
    SmartNpcConfig cfg;
    final PlayerStateBuilder players = new PlayerStateBuilder();
    final ApiClient api = new ApiClient();
    final ActionApplier actions = new ActionApplier(this);

    private final Map<UUID, Long> lastCall = new ConcurrentHashMap<>();
    private final Map<UUID, String> lastEventType = new ConcurrentHashMap<>();
    /** Last memory the harness returned, per villager+player, for /smartnpc inspect. */
    final Map<String, JsonObject> lastMemory = new ConcurrentHashMap<>();
    private final AtomicInteger ok = new AtomicInteger(), failed = new AtomicInteger();
    private volatile long lastErrorLog;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        loadSmartConfig();
        VillagerListener listener = new VillagerListener(this);
        getServer().getPluginManager().registerEvents(listener, this);
        // Threat detection: once a second, never on hot paths.
        getServer().getScheduler().runTaskTimer(this, listener::scanThreats, 40L, 20L);
        getLogger().info("Smart NPC ready -> " + cfg.apiUrl + "/api/npc/react (" + cfg.personas.size() + " personas)");
    }

    void loadSmartConfig() {
        reloadConfig();
        cfg = new SmartNpcConfig(getConfig(), getLogger());
    }

    /** Persona JSON for this villager, with a per-villager id so the harness remembers each one separately. */
    JsonObject npcFor(Villager v) {
        JsonObject base = cfg.personaFor(v.getProfession().getKey().getKey());
        if (base == null) return null;
        JsonObject npc = base.deepCopy();
        npc.addProperty("id", base.get("id").getAsString() + "-" + v.getUniqueId().toString().substring(0, 8));
        Component custom = v.customName();
        if (custom != null) {
            npc.addProperty("name", net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer
                    .plainText().serialize(custom));
        }
        return npc;
    }

    /**
     * Send one event to the harness. Must be called on the main thread; the HTTP call runs
     * off-thread and the result is applied back on the main thread.
     */
    void fire(Player p, Villager v, JsonObject event) {
        if (!isEnabled() || !p.isOnline() || !v.isValid()) return;
        String type = event.get("type").getAsString();
        long now = System.currentTimeMillis();
        Long last = lastCall.get(p.getUniqueId());
        // Per-player cooldown. A *different* kind of event (e.g. a hit right after talking) still gets through.
        if (last != null && now - last < cfg.cooldownMillis && type.equals(lastEventType.get(p.getUniqueId()))) return;
        JsonObject npc = npcFor(v);
        if (npc == null) return;
        lastCall.put(p.getUniqueId(), now);
        lastEventType.put(p.getUniqueId(), type);

        JsonObject body = new JsonObject();
        body.add("npc", npc);
        body.add("player", players.build(p, v));
        body.add("event", event);
        body.addProperty("worldId", cfg.worldId);
        if (cfg.debug) getLogger().info("-> " + npc.get("name").getAsString() + " <- " + type + " by " + p.getName());

        UUID pid = p.getUniqueId(), vid = v.getUniqueId();
        String npcName = npc.get("name").getAsString();
        api.react(cfg.apiUrl, body, cfg.timeoutSeconds).whenComplete((res, err) -> {
            if (!isEnabled()) return;
            if (err != null) {
                failed.incrementAndGet();
                logApiError(err);
                return; // API down: do nothing in-game, never crash.
            }
            ok.incrementAndGet();
            Bukkit.getScheduler().runTask(this, () -> {
                try {
                    Player player = Bukkit.getPlayer(pid);
                    Entity e = Bukkit.getEntity(vid);
                    if (player == null || !(e instanceof Villager villager) || !villager.isValid()) return;
                    handle(player, villager, npcName, res);
                } catch (Exception ex) {
                    getLogger().warning("Could not apply NPC reaction: " + ex);
                }
            });
        });
    }

    private void handle(Player p, Villager v, String npcName, JsonObject res) {
        String line = res.get("line").getAsString().trim();
        String reaction = res.get("reaction").getAsString();
        String action = res.has("action") ? res.get("action").getAsString() : "none";
        String source = res.has("source") ? res.get("source").getAsString() : "?";
        if (res.has("memory") && res.get("memory").isJsonObject()) {
            lastMemory.put(v.getUniqueId() + ":" + p.getUniqueId(), res.getAsJsonObject("memory"));
        }

        if (!line.isEmpty()) {
            if (line.length() > 256) line = line.substring(0, 256) + "...";
            Component msg = Component.text("<" + npcName + "> ", NamedTextColor.GOLD)
                    .append(Component.text(line, NamedTextColor.WHITE));
            for (Player near : v.getWorld().getPlayers()) {
                if (near.getLocation().distanceSquared(v.getLocation()) <= cfg.hearingRadius * cfg.hearingRadius) {
                    near.sendMessage(msg);
                }
            }
        }
        if (cfg.debug) {
            p.sendActionBar(Component.text(npcName + ": " + reaction + " · action " + action + " · " + source,
                    NamedTextColor.GRAY));
        }
        actions.apply(action, p, v, npcName);
    }

    private void logApiError(Throwable err) {
        long now = System.currentTimeMillis();
        if (now - lastErrorLog < 10_000) return; // don't flood the console when the API is down
        lastErrorLog = now;
        Throwable root = err.getCause() != null ? err.getCause() : err;
        getLogger().warning("Smart NPC API unavailable (" + cfg.apiUrl + "): " + root);
    }

    /** Connectivity check: sends a synthetic 'approach' from a test player to the API and reports the reply. */
    private void ping(CommandSender s) {
        JsonObject npc = cfg.personas.values().stream().findFirst().map(JsonObject::deepCopy).orElse(null);
        if (npc == null) {
            s.sendMessage(Component.text("No personas configured.", NamedTextColor.RED));
            return;
        }
        JsonObject player = com.google.gson.JsonParser.parseString("""
                {"id":"smartnpc-ping","name":"PingTester","level":5,"health":20,"maxHealth":20,"reputation":0,
                 "armorTier":1,"stats":{"kills":0,"trades":0},"recentActions":["ran /smartnpc ping"]}""").getAsJsonObject();
        JsonObject event = new JsonObject();
        event.addProperty("type", "approach");
        JsonObject body = new JsonObject();
        body.add("npc", npc);
        body.add("player", player);
        body.add("event", event);
        body.addProperty("worldId", cfg.worldId + "-ping");
        long t0 = System.currentTimeMillis();
        s.sendMessage(Component.text("Pinging " + cfg.apiUrl + "/api/npc/react ...", NamedTextColor.GRAY));
        api.react(cfg.apiUrl, body, cfg.timeoutSeconds).whenComplete((res, err) -> Bukkit.getScheduler().runTask(this, () -> {
            long ms = System.currentTimeMillis() - t0;
            if (err != null) {
                Throwable root = err.getCause() != null ? err.getCause() : err;
                s.sendMessage(Component.text("Smart NPC API unreachable after " + ms + " ms: " + root, NamedTextColor.RED));
            } else {
                s.sendMessage(Component.text("OK in " + ms + " ms -> " + npc.get("name").getAsString() + " ["
                        + res.get("reaction").getAsString() + ", " + (res.has("action") ? res.get("action").getAsString() : "none")
                        + ", " + (res.has("source") ? res.get("source").getAsString() : "?") + "]: "
                        + res.get("line").getAsString(), NamedTextColor.GREEN));
            }
        }));
    }

    @Override
    public boolean onCommand(CommandSender s, Command cmd, String label, String[] args) {
        String sub = args.length == 0 ? "status" : args[0].toLowerCase();
        switch (sub) {
            case "reload" -> {
                loadSmartConfig();
                s.sendMessage(Component.text("Smart NPC reloaded: " + cfg.personas.size() + " personas, API "
                        + cfg.apiUrl, NamedTextColor.GREEN));
            }
            case "status" -> s.sendMessage(Component.text("Smart NPC -> " + cfg.apiUrl + " | replies ok: " + ok.get()
                    + ", failed: " + failed.get() + " | personas: " + String.join(", ", cfg.personas.keySet()),
                    NamedTextColor.AQUA));
            case "inspect" -> {
                if (!(s instanceof Player p)) {
                    s.sendMessage("Players only.");
                    return true;
                }
                Entity target = p.getTargetEntity(6);
                if (!(target instanceof Villager v)) {
                    s.sendMessage(Component.text("Look at a villager within 6 blocks.", NamedTextColor.RED));
                    return true;
                }
                JsonObject npc = npcFor(v);
                JsonObject mem = lastMemory.get(v.getUniqueId() + ":" + p.getUniqueId());
                s.sendMessage(Component.text((npc == null ? "No persona" : npc.get("name").getAsString() + " ("
                        + npc.get("id").getAsString() + ")") + " | your reputation: "
                        + PlayerStateBuilder.reputation(v, p.getUniqueId()) + " | memory: "
                        + (mem == null ? "none yet" : mem.toString()), NamedTextColor.AQUA));
            }
            case "ping" -> ping(s);
            default -> s.sendMessage("/smartnpc <reload|status|inspect|ping>");
        }
        return true;
    }
}
