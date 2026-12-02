package dev.mystics.avb;

import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;

import java.io.File;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Logger;

/** Every villager ever born or seen: name, sex, mother, father. Survives deaths and restarts (family.yml). */
public final class FamilyStore {
    public record Member(String id, String name, String sex, String motherId, String fatherId) {}

    private final File file;
    private final Logger log;
    private final Map<String, Member> members = new LinkedHashMap<>();

    FamilyStore(File dataFolder, Logger log) {
        this.file = new File(dataFolder, "family.yml");
        this.log = log;
        load();
    }

    Member get(UUID id) {
        return members.get(id.toString());
    }

    Member get(String id) {
        return id == null ? null : members.get(id);
    }

    void put(Member m) {
        members.put(m.id(), m);
        save();
    }

    /** The member plus every recorded ancestor up to `generations` back. */
    Map<String, Member> withAncestors(String id, int generations) {
        Map<String, Member> out = new LinkedHashMap<>();
        Deque<String[]> queue = new ArrayDeque<>();
        queue.add(new String[] {id, "0"});
        while (!queue.isEmpty()) {
            String[] cur = queue.poll();
            Member m = members.get(cur[0]);
            if (m == null || out.containsKey(m.id())) continue;
            out.put(m.id(), m);
            int depth = Integer.parseInt(cur[1]);
            if (depth >= generations) continue;
            if (m.motherId() != null) queue.add(new String[] {m.motherId(), String.valueOf(depth + 1)});
            if (m.fatherId() != null) queue.add(new String[] {m.fatherId(), String.valueOf(depth + 1)});
        }
        return out;
    }

    private void load() {
        if (!file.exists()) return;
        YamlConfiguration y = YamlConfiguration.loadConfiguration(file);
        for (String id : y.getKeys(false)) {
            ConfigurationSection s = y.getConfigurationSection(id);
            if (s == null) continue;
            members.put(id, new Member(id, s.getString("name", "Villager"), s.getString("sex", "female"),
                    s.getString("mother"), s.getString("father")));
        }
        log.info("Loaded family tree with " + members.size() + " villagers");
    }

    private void save() {
        YamlConfiguration y = new YamlConfiguration();
        for (Member m : members.values()) {
            y.set(m.id() + ".name", m.name());
            y.set(m.id() + ".sex", m.sex());
            if (m.motherId() != null) y.set(m.id() + ".mother", m.motherId());
            if (m.fatherId() != null) y.set(m.id() + ".father", m.fatherId());
        }
        try {
            file.getParentFile().mkdirs();
            y.save(file);
        } catch (IOException e) {
            log.warning("Could not save family.yml: " + e);
        }
    }
}
