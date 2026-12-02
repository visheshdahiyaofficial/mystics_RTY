package dev.mystics.avbforge;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.reflect.TypeToken;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Map;

/** Every villager ever born or seen: name, sex, mother, father. Saved as JSON in the config folder. */
public final class FamilyStore {
    public record Member(String id, String name, String sex, String motherId, String fatherId) {}

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private final Path file;
    private final Map<String, Member> members = new LinkedHashMap<>();

    FamilyStore(Path file) {
        this.file = file;
        try {
            if (Files.exists(file)) {
                Map<String, Member> loaded = GSON.fromJson(Files.readString(file), new TypeToken<Map<String, Member>>() {}.getType());
                if (loaded != null) members.putAll(loaded);
            }
        } catch (Exception e) {
            AbsurdVillagers.LOGGER.warn("Could not read family tree {}: {}", file, e.toString());
        }
    }

    Member get(String id) {
        return id == null ? null : members.get(id);
    }

    void put(Member m) {
        members.put(m.id(), m);
        try {
            Files.createDirectories(file.getParent());
            Files.writeString(file, GSON.toJson(members));
        } catch (IOException e) {
            AbsurdVillagers.LOGGER.warn("Could not save family tree: {}", e.toString());
        }
    }

    /** The member plus every recorded ancestor up to `generations` back. */
    Map<String, Member> withAncestors(String id, int generations) {
        Map<String, Member> out = new LinkedHashMap<>();
        Deque<Object[]> queue = new ArrayDeque<>();
        queue.add(new Object[] {id, 0});
        while (!queue.isEmpty()) {
            Object[] cur = queue.poll();
            Member m = members.get((String) cur[0]);
            if (m == null || out.containsKey(m.id())) continue;
            out.put(m.id(), m);
            int depth = (Integer) cur[1];
            if (depth >= generations) continue;
            if (m.motherId() != null) queue.add(new Object[] {m.motherId(), depth + 1});
            if (m.fatherId() != null) queue.add(new Object[] {m.fatherId(), depth + 1});
        }
        return out;
    }
}
