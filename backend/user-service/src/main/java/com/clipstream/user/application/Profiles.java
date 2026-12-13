package com.clipstream.user.application;

import com.clipstream.user.infrastructure.SessionStore;
import com.clipstream.user.infrastructure.UserEvents;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Profiles {
    private final JdbcClient jdbc;
    private final UserEvents events;
    private final SessionStore accounts;

    public Profiles(JdbcClient jdbc, UserEvents events, SessionStore accounts) {
        this.jdbc = jdbc;
        this.events = events;
        this.accounts = accounts;
    }

    @Transactional(readOnly = true)
    public Optional<Profile> own(String id) {
        return jdbc.sql("""
                SELECT u.id, u.username, p.display_name, p.bio
                FROM users u JOIN profiles p ON p.user_id = u.id
                WHERE u.id = :id AND u.status = 'ACTIVE'
                """).param("id", id).query((rs, row) -> new Profile(rs.getString("id"),
                rs.getString("username"), rs.getString("display_name"), rs.getString("bio"), List.of()))
                .optional().map(profile -> new Profile(profile.id(), profile.username(), profile.displayName(),
                        profile.bio(), interests(id)));
    }

    @Transactional
    public Optional<Profile> edit(String id, String displayName, String bio) {
        var account = accounts.lockAccount(id).filter(SessionStore.Account::active);
        if (account.isEmpty()) return Optional.empty();

        var current = own(id).orElseThrow();
        String nextName = displayName == null ? current.displayName() : displayName.strip();
        String nextBio = bio == null ? current.bio() : bio.strip();
        if (current.displayName().equals(nextName) && current.bio().equals(nextBio)) return Optional.of(current);

        jdbc.sql("UPDATE profiles SET display_name = :name, bio = :bio WHERE user_id = :id")
                .param("name", nextName).param("bio", nextBio).param("id", id).update();
        long version = nextVersion(id);
        events.append("user.profile.updated", id, version, UUID.randomUUID(), Map.of("userId", id,
                "username", current.username(), "displayName", nextName, "bio", nextBio, "version", version));
        return Optional.of(new Profile(id, current.username(), nextName, nextBio, current.categoryIds()));
    }

    @Transactional
    public Optional<Profile> replaceInterests(String id, List<String> input) {
        var account = accounts.lockAccount(id).filter(SessionStore.Account::active);
        if (account.isEmpty()) return Optional.empty();
        var current = own(id).orElseThrow();
        var categories = input.stream().distinct().sorted().toList();
        if (current.categoryIds().equals(categories)) return Optional.of(current);

        jdbc.sql("DELETE FROM interests WHERE user_id = :id").param("id", id).update();
        for (String category : categories) {
            jdbc.sql("INSERT INTO interests (user_id, category_id) VALUES (:id, :category)")
                    .param("id", id).param("category", category).update();
        }
        long version = nextVersion(id);
        events.append("user.interests.updated", id, version, UUID.randomUUID(),
                Map.of("userId", id, "categoryIds", categories, "version", version));
        return Optional.of(new Profile(id, current.username(), current.displayName(), current.bio(), categories));
    }

    private List<String> interests(String id) {
        return jdbc.sql("SELECT category_id FROM interests WHERE user_id = :id ORDER BY category_id")
                .param("id", id).query(String.class).list();
    }

    private long nextVersion(String id) {
        jdbc.sql("UPDATE users SET version = version + 1 WHERE id = :id").param("id", id).update();
        return jdbc.sql("SELECT version FROM users WHERE id = :id").param("id", id).query(Long.class).single();
    }

    public record Profile(String id, String username, String displayName, String bio, List<String> categoryIds) {}
}
