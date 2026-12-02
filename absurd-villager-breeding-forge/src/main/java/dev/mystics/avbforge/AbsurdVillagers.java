package dev.mystics.avbforge;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.logging.LogUtils;
import net.minecraft.ChatFormatting;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.npc.villager.Villager;
import net.minecraftforge.event.entity.EntityJoinLevelEvent;
import net.minecraftforge.event.entity.living.BabyEntitySpawnEvent;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLPaths;
import org.slf4j.Logger;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

/**
 * ABSURD VILLAGER BREEDING for Forge.
 * Villagers get a name and a sex; only a male and a female can breed; every baby goes into a
 * family tree. When villagers breed, the mystics Smart NPC library works out how they're related
 * and writes a conversation that gets more absurd as the tree tangles. Lines appear over their
 * heads (the name tag briefly becomes the speech bubble) and in nearby players' chat.
 */
@Mod(AbsurdVillagers.MODID)
public final class AbsurdVillagers {
    public static final String MODID = "absurdvillagers";
    static final Logger LOGGER = LogUtils.getLogger();

    private static final String API = System.getProperty("absurdvillagers.api", "https://mystics-smart-npc.vercel.app");
    private static final int BUBBLE_TICKS = 70;
    private static final List<String> NAMES = List.of(
            "Hilda", "Bram", "Olga", "Pim", "Greta", "Otto", "Mabel", "Ivo", "Tilly", "Gus", "Wren", "Hob",
            "Edda", "Rolf", "Fenna", "Joss", "Clem", "Ada", "Bertil", "Nell", "Odo", "Pell", "Rina", "Stig");

    private final FamilyStore family = new FamilyStore(FMLPaths.CONFIGDIR.get().resolve("absurdvillagers-family.json"));
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    /** Work scheduled for a future server tick (speech bubbles). */
    private final List<Object[]> scheduled = new ArrayList<>();
    private long tick;

    public AbsurdVillagers(FMLJavaModLoadingContext context) {
        EntityJoinLevelEvent.BUS.addListener(this::onJoin);
        BabyEntitySpawnEvent.BUS.addListener(this::onBaby);
        TickEvent.ServerTickEvent.Post.BUS.addListener(this::onTick);
        LOGGER.info("ABSURD VILLAGER BREEDING ready -> {}/api/villagers/breed", API);
    }

    // ---------- villagers get a sex, a name and a family-tree record ----------

    private void onJoin(EntityJoinLevelEvent e) {
        if (!e.getLevel().isClientSide() && e.getEntity() instanceof Villager v) ensure(v);
    }

    private FamilyStore.Member ensure(Villager v) {
        CompoundTag tag = v.getPersistentData();
        String sex = tag.getStringOr("avb_sex", "");
        String name = tag.getStringOr("avb_name", "");
        if (sex.isEmpty()) {
            sex = ThreadLocalRandom.current().nextBoolean() ? "male" : "female";
            tag.putString("avb_sex", sex);
        }
        if (name.isEmpty()) {
            name = NAMES.get(ThreadLocalRandom.current().nextInt(NAMES.size()));
            tag.putString("avb_name", name);
        }
        v.setCustomName(nameTag(name, sex));
        v.setCustomNameVisible(true);
        String id = v.getUUID().toString();
        FamilyStore.Member m = family.get(id);
        if (m == null || !m.sex().equals(sex) || !m.name().equals(name)) {
            m = new FamilyStore.Member(id, name, sex, m == null ? null : m.motherId(), m == null ? null : m.fatherId());
            family.put(m);
        }
        return m;
    }

    private static Component nameTag(String name, String sex) {
        return Component.literal(name + " ").append(Component.literal(sex.equals("male") ? "♂" : "♀")
                .withStyle(sex.equals("male") ? ChatFormatting.AQUA : ChatFormatting.LIGHT_PURPLE));
    }

    // ---------- breeding ----------

    private void onBaby(BabyEntitySpawnEvent e) {
        if (!(e.getParentA() instanceof Villager pa) || !(e.getParentB() instanceof Villager pb)) return;
        if (pa.level().isClientSide()) return;
        FamilyStore.Member a = ensure(pa), b = ensure(pb);
        if (a.sex().equals(b.sex())) {
            // Same sex: no baby. Remove it and say so.
            if (e.getChild() != null) e.getChild().discard();
            bubble(pa, "Hrmm?", 0);
            bubble(pb, "Hrmm. Biology says no.", 30);
            return;
        }
        FamilyStore.Member mom = a.sex().equals("female") ? a : b;
        FamilyStore.Member dad = mom == a ? b : a;
        if (e.getChild() instanceof Villager baby) {
            FamilyStore.Member kid = ensure(baby);
            family.put(new FamilyStore.Member(kid.id(), kid.name(), kid.sex(), mom.id(), dad.id()));
        }
        talk(pa, a, pb, b);
    }

    private void talk(Villager va, FamilyStore.Member a, Villager vb, FamilyStore.Member b) {
        Map<String, FamilyStore.Member> tree = new HashMap<>(family.withAncestors(a.id(), 6));
        tree.putAll(family.withAncestors(b.id(), 6));
        JsonObject body = new JsonObject();
        body.add("a", json(a));
        body.add("b", json(b));
        JsonArray fam = new JsonArray();
        tree.values().forEach(m -> fam.add(json(m)));
        body.add("family", fam);

        MinecraftServer server = ((ServerLevel) va.level()).getServer();
        UUID ida = va.getUUID(), idb = vb.getUUID();
        ServerLevel level = (ServerLevel) va.level();
        HttpRequest req = HttpRequest.newBuilder(URI.create(API + "/api/villagers/breed"))
                .timeout(Duration.ofSeconds(20))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                .build();
        http.sendAsync(req, HttpResponse.BodyHandlers.ofString()).whenComplete((res, err) -> server.execute(() -> {
            Entity ea = level.getEntity(ida), eb = level.getEntity(idb);
            if (!(ea instanceof Villager xa) || !(eb instanceof Villager xb)) return;
            if (err != null || res.statusCode() / 100 != 2) {
                LOGGER.warn("Breed API unavailable: {}", err != null ? err.toString() : "HTTP " + res.statusCode());
                bubble(xa, "Hrmm!", 0);
                bubble(xb, "Hrmm.", 30);
                return;
            }
            show(xa, xb, JsonParser.parseString(res.body()).getAsJsonObject());
        }));
    }

    private void show(Villager va, Villager vb, JsonObject res) {
        JsonObject k = res.getAsJsonObject("kinship");
        int absurdity = k.get("absurdity").getAsInt();
        String rel = k.get("label").getAsString();
        int i = 0;
        for (JsonElement el : res.getAsJsonArray("lines")) {
            JsonObject line = el.getAsJsonObject();
            boolean isA = "a".equals(line.get("speaker").getAsString());
            bubble(isA ? va : vb, line.get("text").getAsString(), i++ * BUBBLE_TICKS);
        }
        ChatFormatting color = absurdity >= 4 ? ChatFormatting.GOLD : absurdity >= 2 ? ChatFormatting.YELLOW : ChatFormatting.WHITE;
        Component bar = Component.literal("Family tree: " + rel + " · absurdity " + absurdity + "/5").withStyle(color);
        for (ServerPlayer p : ((ServerLevel) va.level()).players()) {
            if (p.distanceToSqr(va) < 32 * 32) p.sendOverlayMessage(bar);
        }
    }

    /** Speech bubble: the villager's name tag shows the line for a few seconds, also echoed to nearby chat. */
    private void bubble(Villager v, String text, long delay) {
        schedule(delay, () -> {
            if (!v.isAlive()) return;
            v.setCustomName(Component.literal(text).withStyle(ChatFormatting.WHITE));
            v.setCustomNameVisible(true);
            Component chat = Component.literal("<" + name(v) + "> ").withStyle(ChatFormatting.GOLD).append(Component.literal(text).withStyle(ChatFormatting.WHITE));
            for (ServerPlayer p : ((ServerLevel) v.level()).players()) {
                if (p.distanceToSqr(v) < 16 * 16) p.sendSystemMessage(chat);
            }
        });
        schedule(delay + BUBBLE_TICKS - 5, () -> {
            if (v.isAlive()) ensure(v); // restore the name tag
        });
    }

    private static String name(Villager v) {
        return v.getPersistentData().getStringOr("avb_name", "Villager");
    }

    private void schedule(long delay, Runnable r) {
        scheduled.add(new Object[] {tick + delay, r});
    }

    private void onTick(TickEvent.ServerTickEvent.Post e) {
        tick++;
        for (Iterator<Object[]> it = scheduled.iterator(); it.hasNext(); ) {
            Object[] s = it.next();
            if ((Long) s[0] <= tick) {
                it.remove();
                ((Runnable) s[1]).run();
            }
        }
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
}
