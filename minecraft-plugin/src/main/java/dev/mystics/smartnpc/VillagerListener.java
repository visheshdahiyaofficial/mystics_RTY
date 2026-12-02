package dev.mystics.smartnpc;

import com.google.gson.JsonObject;
import io.papermc.paper.event.player.AsyncChatEvent;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.block.Block;
import org.bukkit.block.BlockFace;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Projectile;
import org.bukkit.entity.Villager;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDeathEvent;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.inventory.InventoryOpenEvent;
import org.bukkit.event.inventory.InventoryType;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.MerchantInventory;
import org.bukkit.persistence.PersistentDataContainer;
import org.bukkit.persistence.PersistentDataType;

import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Maps villager interactions to harness EventTypes. */
public final class VillagerListener implements Listener {
    private static final long THREATEN_COOLDOWN_MS = 20_000;
    private final SmartNpcPlugin plugin;
    private final NamespacedKey metKey;
    private final Map<String, Long> lastThreat = new ConcurrentHashMap<>();

    VillagerListener(SmartNpcPlugin plugin) {
        this.plugin = plugin;
        this.metKey = new NamespacedKey(plugin, "met_players");
    }

    private static JsonObject event(String type) {
        JsonObject e = new JsonObject();
        e.addProperty("type", type);
        return e;
    }

    private static String itemName(Material m) {
        return m.getKey().getKey().replace('_', ' ');
    }

    // ---- right-click: approach (first time), talk (later), gift (sneak + item) ----
    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onInteract(PlayerInteractEntityEvent e) {
        if (e.getHand() != EquipmentSlot.HAND || !(e.getRightClicked() instanceof Villager v)) return;
        Player p = e.getPlayer();
        if (plugin.npcFor(v) == null) return;

        ItemStack held = p.getInventory().getItemInMainHand();
        if (p.isSneaking() && held.getType() != Material.AIR) {
            e.setCancelled(true); // giving, not trading
            Material type = held.getType();
            held.setAmount(held.getAmount() - 1);
            v.getInventory().addItem(new ItemStack(type, 1));
            plugin.players.record(p, "gave " + itemName(type) + " to a villager");
            plugin.players.count(p, "giftsGiven");
            JsonObject ev = event("gift");
            ev.addProperty("item", itemName(type));
            ev.addProperty("amount", 1);
            plugin.fire(p, v, ev);
            return;
        }

        if (plugin.actions.isRefusing(v, p)) {
            e.setCancelled(true);
            p.sendMessage(Component.text(plugin.npcFor(v).get("name").getAsString() + " refuses to trade with you.",
                    NamedTextColor.GRAY, TextDecoration.ITALIC));
            return;
        }

        boolean firstMeeting = markMet(v, p.getUniqueId());
        plugin.players.record(p, (firstMeeting ? "met " : "talked to ") + "a villager");
        plugin.fire(p, v, event(firstMeeting ? "approach" : "talk"));
    }

    /** @return true if this is the first time this player meets this villager (stored on the villager). */
    private boolean markMet(Villager v, UUID player) {
        PersistentDataContainer pdc = v.getPersistentDataContainer();
        String met = pdc.getOrDefault(metKey, PersistentDataType.STRING, "");
        if (met.contains(player.toString())) return false;
        pdc.set(metKey, PersistentDataType.STRING, met.isEmpty() ? player.toString() : met + "," + player);
        return true;
    }

    // ---- saying a villager's name in chat: talk with text ----
    @EventHandler(ignoreCancelled = true)
    public void onChat(AsyncChatEvent e) {
        String text = PlainTextComponentSerializer.plainText().serialize(e.message());
        UUID pid = e.getPlayer().getUniqueId();
        Bukkit.getScheduler().runTask(plugin, () -> {
            Player p = Bukkit.getPlayer(pid);
            if (p == null) return;
            String lower = text.toLowerCase(Locale.ROOT);
            for (Entity ent : p.getNearbyEntities(8, 4, 8)) {
                if (!(ent instanceof Villager v)) continue;
                JsonObject npc = plugin.npcFor(v);
                if (npc == null || !lower.contains(npc.get("name").getAsString().toLowerCase(Locale.ROOT))) continue;
                plugin.players.record(p, "spoke to a villager");
                JsonObject ev = event("talk");
                ev.addProperty("text", text.length() > 300 ? text.substring(0, 300) : text);
                plugin.fire(p, v, ev);
                return;
            }
        });
    }

    // ---- hit ----
    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onDamage(EntityDamageByEntityEvent e) {
        if (!(e.getEntity() instanceof Villager v)) return;
        Player p = null;
        if (e.getDamager() instanceof Player direct) p = direct;
        else if (e.getDamager() instanceof Projectile proj && proj.getShooter() instanceof Player shooter) p = shooter;
        if (p == null) return;
        plugin.players.record(p, "hit a villager");
        plugin.players.count(p, "villagersHit");
        JsonObject ev = event("hit");
        ev.addProperty("amount", Math.round(e.getFinalDamage() * 10) / 10.0);
        plugin.fire(p, v, ev);
    }

    // ---- trade ----
    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onOpen(InventoryOpenEvent e) {
        if (e.getInventory() instanceof MerchantInventory mi && mi.getHolder() instanceof Villager v
                && e.getPlayer() instanceof Player p && plugin.actions.isRefusing(v, p)) {
            e.setCancelled(true);
        }
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onTrade(InventoryClickEvent e) {
        if (!(e.getInventory() instanceof MerchantInventory mi) || e.getSlotType() != InventoryType.SlotType.RESULT) return;
        if (!(mi.getHolder() instanceof Villager v) || !(e.getWhoClicked() instanceof Player p)) return;
        ItemStack result = e.getCurrentItem();
        if (result == null || result.getType() == Material.AIR) return;
        if (plugin.actions.isRefusing(v, p)) {
            e.setCancelled(true);
            p.closeInventory();
            return;
        }
        plugin.players.record(p, "traded for " + itemName(result.getType()));
        JsonObject ev = event("trade");
        ev.addProperty("item", itemName(result.getType()));
        ev.addProperty("amount", result.getAmount());
        plugin.fire(p, v, ev);
    }

    // ---- leave: closing the trade screen ----
    @EventHandler
    public void onClose(InventoryCloseEvent e) {
        if (e.getReason() != InventoryCloseEvent.Reason.PLAYER) return;
        if (e.getInventory() instanceof MerchantInventory mi && mi.getHolder() instanceof Villager v
                && e.getPlayer() instanceof Player p) {
            plugin.fire(p, v, event("leave"));
        }
    }

    // ---- play history: kills ----
    @EventHandler
    public void onDeath(EntityDeathEvent e) {
        Player killer = e.getEntity().getKiller();
        if (killer == null) return;
        String what = e.getEntity() instanceof Villager ? "a villager"
                : "a " + e.getEntityType().getKey().getKey().replace('_', ' ');
        plugin.players.record(killer, "killed " + what);
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent e) {
        plugin.players.forget(e.getPlayer().getUniqueId());
    }

    // ---- threaten: weapon out near a hurt or cornered villager (scanned once a second) ----
    void scanThreats() {
        double r = plugin.cfg.threatenRadius;
        long now = System.currentTimeMillis();
        for (Player p : Bukkit.getOnlinePlayers()) {
            if (!PlayerStateBuilder.isWeapon(p.getInventory().getItemInMainHand().getType())) continue;
            for (Entity ent : p.getNearbyEntities(r, r, r)) {
                if (!(ent instanceof Villager v) || ent.getLocation().distance(p.getLocation()) > r) continue;
                boolean hurt = v.getHealth() <= PlayerStateBuilder.maxHealth(v) * plugin.cfg.lowHealthFraction;
                if (!hurt && !isCornered(v)) continue;
                String key = v.getUniqueId() + ":" + p.getUniqueId();
                Long last = lastThreat.get(key);
                if (last != null && now - last < THREATEN_COOLDOWN_MS) continue;
                lastThreat.put(key, now);
                plugin.players.record(p, "drew a " + itemName(p.getInventory().getItemInMainHand().getType())
                        + " on a " + (hurt ? "wounded" : "cornered") + " villager");
                JsonObject ev = event("threaten");
                ev.addProperty("item", itemName(p.getInventory().getItemInMainHand().getType()));
                plugin.fire(p, v, ev);
            }
        }
    }

    /** Cornered = at most one free horizontal direction to step into. */
    private static boolean isCornered(Villager v) {
        Block feet = v.getLocation().getBlock();
        int free = 0;
        for (BlockFace f : new BlockFace[]{BlockFace.NORTH, BlockFace.SOUTH, BlockFace.EAST, BlockFace.WEST}) {
            Block b = feet.getRelative(f);
            if (b.isPassable() && b.getRelative(BlockFace.UP).isPassable()) free++;
        }
        return free <= 1;
    }
}
