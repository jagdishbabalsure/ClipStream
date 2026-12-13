package com.clipstream.user.infrastructure;

import com.clipstream.user.domain.PublicProfile;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class RegistrationStore {
    private final JdbcClient jdbc;
    private final UserEvents events;

    public RegistrationStore(JdbcClient jdbc, UserEvents events) {
        this.jdbc = jdbc;
        this.events = events;
    }

    @Transactional
    public void create(PublicProfile profile, String email, String passwordHash, UUID correlationId) {
        String userId = profile.id().toString();
        jdbc.sql("""
                INSERT INTO users (id, username, email, password_hash)
                VALUES (:id, :username, :email, :hash)
                """).param("id", userId).param("username", profile.username())
                .param("email", email).param("hash", passwordHash).update();
        jdbc.sql("INSERT INTO profiles (user_id, display_name) VALUES (:id, :displayName)")
                .param("id", userId).param("displayName", profile.displayName()).update();
        events.append("user.created", userId, 1, correlationId, Map.of("userId", userId,
                "username", profile.username(), "displayName", profile.displayName(), "version", 1));
    }
}
