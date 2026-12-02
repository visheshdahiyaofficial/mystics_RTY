package dev.mystics.smartnpc;

import org.bukkit.Location;
import org.bukkit.Sound;
import org.bukkit.entity.Entity;
import org.bukkit.entity.IronGolem;
import org.bukkit.entity.Player;
import org.bukkit.entity.Villager;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.MerchantInventory;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;
import org.bukkit.scheduler.BukkitRunnable;
import org.bukkit.util.Vector;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Turns the harness's NpcAction into something the villager actually does. Main thread only. */
public final class ActionApplier {
    private static final long REFUSE_MS = 60_000;
    private final SmartNpcPlugin plugin;
    private final Map<String, Long> refusing = new ConcurrentHashMap<>();

    ActionApplier(SmartNpcPlugin plugin) {
        this.plugin = plugin;
    }

    boolean isRefusing(Villager v, Player p) {
        Long until = refusing.get(v.getUniqueId() + ":" + p.getUniqueId());
        return until != null && until > System.currentTimeMillis();
    }

    void apply(String action, Player p, Villager v, String npcName) {
        switch (action) {
            case "flee" -> flee(p, v);
            case "refuse_trade" -> refuseTrade(p, v);
            case "discount" -> discount(p, v);
            case "call_guards" -> callGuards(p, v, npcName);
            case "follow" -> follow(p, v);
            case "give_item" -> giveItem(p, v);
            case "none" -> { }
            default -> plugin.getLogger().fine("Unknown action '" + action + "' ignored");
        }
    }

    /** Run to a point ~12 blocks directly away from the player. */
    private void flee(Player p, Villager v) {
        Vector away = v.getLocation().toVector().subtract(p.getLocation().toVector()).setY(0);
        if (away.lengthSquared() < 0.01) away = new Vector(1, 0, 0);
        Location target = v.getLocation().add(away.normalize().multiply(12));
        target.setY(v.getWorld().getHighestBlockYAt(target) + 1);
        v.getPathfinder().moveTo(target, 1.4);
        v.getWorld().playSound(v.getLocation(), Sound.ENTITY_VILLAGER_HURT, 1f, 1.2f);
    }

    /** Close the trade screen and refuse to reopen it for a minute. */
    private void refuseTrade(Player p, Villager v) {
        refusing.put(v.getUniqueId() + ":" + p.getUniqueId(), System.currentTimeMillis() + REFUSE_MS);
        if (p.getOpenInventory().getTopInventory() instanceof MerchantInventory mi && mi.getHolder() == v) {
            p.closeInventory();
        }
        v.shakeHead();
        v.getWorld().playSound(v.getLocation(), Sound.ENTITY_VILLAGER_NO, 1f, 1f);
    }

    /** Vanilla discount mechanic: Hero of the Village lowers this player's prices for 2 minutes. */
    private void discount(Player p, Villager v) {
        refusing.remove(v.getUniqueId() + ":" + p.getUniqueId());
        p.addPotionEffect(new PotionEffect(PotionEffectType.HERO_OF_THE_VILLAGE, 20 * 120, 0, false, false, true));
        v.getWorld().playSound(v.getLocation(), Sound.ENTITY_VILLAGER_YES, 1f, 1f);
    }

    /** Nearby iron golems target the player. */
    private void callGuards(Player p, Villager v, String npcName) {
        int called = 0;
        for (Entity e : v.getNearbyEntities(24, 8, 24)) {
            if (e instanceof IronGolem golem) {
                golem.setTarget(p);
                called++;
            }
        }
        v.getWorld().playSound(v.getLocation(), Sound.ENTITY_VILLAGER_HURT, 1.5f, 0.8f);
        plugin.getLogger().info(npcName + " called guards on " + p.getName() + " (" + called + " golems answered)");
    }

    /** Walk after the player for ~10 seconds. */
    private void follow(Player p, Villager v) {
        new BukkitRunnable() {
            int ticks = 0;
            @Override public void run() {
                if (!p.isOnline() || !v.isValid() || ticks++ >= 10 || p.getWorld() != v.getWorld()) { cancel(); return; }
                if (v.getLocation().distanceSquared(p.getLocation()) > 9) v.getPathfinder().moveTo(p, 0.8);
            }
        }.runTaskTimer(plugin, 0L, 20L);
    }

    /** Toss the configured gift item towards the player. */
    private void giveItem(Player p, Villager v) {
        Location from = v.getEyeLocation();
        var item = v.getWorld().dropItem(from, new ItemStack(plugin.cfg.giftItem, 1));
        item.setVelocity(p.getLocation().toVector().subtract(from.toVector()).normalize().multiply(0.3).setY(0.2));
        v.getWorld().playSound(v.getLocation(), Sound.ENTITY_VILLAGER_CELEBRATE, 1f, 1f);
    }
}
