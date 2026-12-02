package dev.mystics.avb;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.Color;
import org.bukkit.NamespacedKey;
import org.bukkit.Particle;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Display;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.TextDisplay;
import org.bukkit.entity.Villager;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityBreedEvent;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.plugin.java.JavaPlugin;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

/**
 * ABSURD VILLAGER BREEDING.
 * Every villager gets a name and a sex (male/female). Only a male and a female can breed.
 * Babies are recorded in a family tree; when two villagers breed, the mystics Smart NPC
 * library works out how they are related and writes a conversation that gets more absurd
 * the more tangled the family tree is. Lines appear as speech bubbles over their heads.
 */
public final class AbsurdVillagerBreeding extends JavaPlugin implements Listener {
    private static final List<String> NAMES = List.of(
            "Hilda", "Bram", "Olga", "Pim", "Greta", "Otto", "Mabel", "Ivo", "Tilly", "Gus", "Wren", "Hob",
            "Edda", "Rolf", "Fenna", "Joss", "Clem", "Ada", "Bertil", "Nell", "Odo", "Pell", "Rina", "Stig");

    private NamespacedKey sexKey, nameKey;
    private FamilyStore family;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    @Override
    public void onEnable() {
        saveDefaultConfig();
        sexKey = new NamespacedKey(this, "sex");
        nameKey = new NamespacedKey(this, "name");
        family = new FamilyStore(getDataFolder(), getLogger());
        getServer().getPluginManager().registerEvents(this, this);
        // Give every loaded villager a sex and a name tag, a few at a time.
        getServer().getScheduler().runTaskTimer(this, () -> Bukkit.getWorlds().forEach(w ->
                w.getEntitiesByClass(Villager.class).forEach(this::ensure)), 40L, 100L);
        getLogger().info("ABSURD VILLAGER BREEDING ready -> " + apiUrl() + "/api/villagers/breed");
    }

    private String apiUrl() {
        String u = getConfig().getString("apiUrl", "https://mystics-smart-npc.vercel.app").trim();
        return u.endsWith("/") ? u.substring(0, u.length() - 1) : u;
    }

    /** Make sure a villager has a sex, a name, a name tag and a family-tree record. */
    private FamilyStore.Member ensure(Villager v) {
        var pdc = v.getPersistentDataContainer();
        String sex = pdc.get(sexKey, PersistentDataType.STRING);
        String name = pdc.get(nameKey, PersistentDataType.STRING);
        if (sex == null) {
            sex = ThreadLocalRandom.current().nextBoolean() ? "male" : "female";
            pdc.set(sexKey, PersistentDataType.STRING, sex);
        }
        if (name == null) {
            name = NAMES.get(ThreadLocalRandom.current().nextInt(NAMES.size()));
            pdc.set(nameKey, PersistentDataType.STRING, name);
        }
        Component tag = Component.text(name + " ", NamedTextColor.WHITE).append(
                Component.text(sex.equals("male") ? "♂" : "♀", sex.equals("male") ? NamedTextColor.AQUA : NamedTextColor.LIGHT_PURPLE));
        if (!tag.equals(v.customName())) {
            v.customName(tag);
            v.setCustomNameVisible(true);
        }
        FamilyStore.Member m = family.get(v.getUniqueId());
        if (m == null || !m.sex().equals(sex) || !m.name().equals(name)) {
            m = new FamilyStore.Member(v.getUniqueId().toString(), name, sex,
                    m == null ? null : m.motherId(), m == null ? null : m.fatherId());
            family.put(m);
        }
        return m;
    }

    @EventHandler(ignoreCancelled = true)
    public void onBreed(EntityBreedEvent e) {
        if (!(e.getMother() instanceof Villager p1) || !(e.getFather() instanceof Villager p2)) return;
        FamilyStore.Member a = ensure(p1), b = ensure(p2);
        if (a.sex().equals(b.sex())) {
            e.setCancelled(true);
            bubble(p1, "Hrmm?", NamedTextColor.GRAY, 0);
            bubble(p2, "Hrmm. Biology says no.", NamedTextColor.GRAY, 25);
            return;
        }
        FamilyStore.Member mom = a.sex().equals("female") ? a : b;
        FamilyStore.Member dad = mom == a ? b : a;
        if (e.getEntity() instanceof Villager baby) {
            ensure(baby);
            FamilyStore.Member kid = family.get(baby.getUniqueId());
            family.put(new FamilyStore.Member(kid.id(), kid.name(), kid.sex(), mom.id(), dad.id()));
        }
        talk(p1, a, p2, b);
    }

    /** Ask the Smart NPC library how the parents are related and what they say, then show bubbles. */
    private void talk(Villager va, FamilyStore.Member a, Villager vb, FamilyStore.Member b) {
        int gens = getConfig().getInt("generations", 6);
        Map<String, FamilyStore.Member> tree = new HashMap<>(family.withAncestors(a.id(), gens));
        tree.putAll(family.withAncestors(b.id(), gens));
        JsonObject body = new JsonObject();
        body.add("a", json(a));
        body.add("b", json(b));
        JsonArray fam = new JsonArray();
        tree.values().forEach(m -> fam.add(json(m)));
        body.add("family", fam);

        HttpRequest req = HttpRequest.newBuilder(URI.create(apiUrl() + "/api/villagers/breed"))
                .timeout(Duration.ofSeconds(getConfig().getInt("requestTimeoutSeconds", 20)))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                .build();
        UUID ida = va.getUniqueId(), idb = vb.getUniqueId();
        http.sendAsync(req, HttpResponse.BodyHandlers.ofString()).whenComplete((res, err) ->
                Bukkit.getScheduler().runTask(this, () -> {
                    Entity ea = Bukkit.getEntity(ida), eb = Bukkit.getEntity(idb);
                    if (!(ea instanceof Villager xa) || !(eb instanceof Villager xb)) return;
                    if (err != null || res.statusCode() / 100 != 2) {
                        getLogger().warning("Breed API unavailable: " + (err != null ? err : "HTTP " + res.statusCode()));
                        bubble(xa, "Hrmm!", NamedTextColor.WHITE, 0);
                        bubble(xb, "Hrmm.", NamedTextColor.WHITE, 30);
                        return;
                    }
                    show(xa, xb, JsonParser.parseString(res.body()).getAsJsonObject());
                }));
    }

    private void show(Villager va, Villager vb, JsonObject res) {
        JsonObject k = res.getAsJsonObject("kinship");
        int absurdity = k.get("absurdity").getAsInt();
        NamedTextColor color = absurdity >= 4 ? NamedTextColor.GOLD : absurdity >= 2 ? NamedTextColor.YELLOW : NamedTextColor.WHITE;
        long gap = Math.round(getConfig().getDouble("bubbleSeconds", 3.5) * 20);
        int i = 0;
        for (JsonElement el : res.getAsJsonArray("lines")) {
            JsonObject line = el.getAsJsonObject();
            Villager who = "a".equals(line.get("speaker").getAsString()) ? va : vb;
            bubble(who, line.get("text").getAsString(), color, i++ * gap);
        }
        if (absurdity >= 3) {
            va.getWorld().spawnParticle(Particle.ANGRY_VILLAGER, va.getLocation().add(0, 2.2, 0), 3);
        }
        String rel = k.get("label").getAsString();
        for (Player p : va.getWorld().getPlayers()) {
            if (p.getLocation().distanceSquared(va.getLocation()) < 32 * 32) {
                ((net.kyori.adventure.audience.Audience) p).sendActionBar(Component.text("Family tree: " + rel + " · absurdity " + absurdity + "/5", color));
            }
        }
    }

    /** A speech bubble that rides on the villager's head for a few seconds. */
    private void bubble(Villager v, String text, NamedTextColor color, long delayTicks) {
        Bukkit.getScheduler().runTaskLater(this, () -> {
            if (!v.isValid()) return;
            TextDisplay td = v.getWorld().spawn(v.getLocation().add(0, 2.4, 0), TextDisplay.class, d -> {
                d.text(Component.text(text, color));
                d.setBillboard(Display.Billboard.CENTER);
                d.setBackgroundColor(Color.fromARGB(170, 0, 0, 0));
                d.setLineWidth(160);
                d.setPersistent(false);
            });
            v.addPassenger(td);
            long life = Math.round(getConfig().getDouble("bubbleSeconds", 3.5) * 20);
            Bukkit.getScheduler().runTaskLater(this, td::remove, life);
        }, delayTicks);
    }

    private static JsonObject json(FamilyStore.Member m) {
        JsonObject o = new JsonObject();
        o.addProperty("id", m.id());
        o.addProperty("name", m.name());
        o.addProperty("sex", m.sex());
        if (m.motherId() != null) o.addProperty("motherId", m.motherId());
        if (m.fatherId() != null) o.addProperty("fatherId", m.fatherId());
        return o;
    }

    @Override
    public boolean onCommand(CommandSender s, Command cmd, String label, String[] args) {
        String sub = args.length == 0 ? "tree" : args[0].toLowerCase();
        if (sub.equals("reload")) {
            reloadConfig();
            s.sendMessage(Component.text("ABSURD VILLAGER BREEDING reloaded -> " + apiUrl(), NamedTextColor.GREEN));
            return true;
        }
        if (!(s instanceof Player p)) {
            s.sendMessage("Players only.");
            return true;
        }
        if (!(p.getTargetEntity(8) instanceof Villager v)) {
            s.sendMessage(Component.text("Look at a villager.", NamedTextColor.RED));
            return true;
        }
        FamilyStore.Member m = ensure(v);
        if (sub.equals("sex") && args.length > 1 && (args[1].equalsIgnoreCase("male") || args[1].equalsIgnoreCase("female"))) {
            v.getPersistentDataContainer().set(sexKey, PersistentDataType.STRING, args[1].toLowerCase());
            m = ensure(v);
            s.sendMessage(Component.text(m.name() + " is now " + m.sex() + ".", NamedTextColor.GREEN));
            return true;
        }
        FamilyStore.Member mom = family.get(m.motherId()), dad = family.get(m.fatherId());
        s.sendMessage(Component.text("— " + m.name() + " (" + m.sex() + ") —", NamedTextColor.GOLD));
        s.sendMessage(Component.text("Mother: " + describe(mom) + " · Father: " + describe(dad), NamedTextColor.YELLOW));
        if (mom != null || dad != null) {
            s.sendMessage(Component.text("Grandparents: " + describe(mom == null ? null : family.get(mom.motherId())) + ", "
                    + describe(mom == null ? null : family.get(mom.fatherId())) + ", "
                    + describe(dad == null ? null : family.get(dad.motherId())) + ", "
                    + describe(dad == null ? null : family.get(dad.fatherId())), NamedTextColor.GRAY));
        }
        return true;
    }

    private static String describe(FamilyStore.Member m) {
        return m == null ? "unknown" : m.name();
    }
}
