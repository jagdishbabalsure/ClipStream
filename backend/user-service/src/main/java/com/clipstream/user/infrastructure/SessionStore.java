package com.clipstream.user.infrastructure;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class SessionStore {
    private final JdbcClient jdbc;

    public SessionStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Account> credentials(String identifier) {
        String column = identifier.contains("@") ? "email" : "username";
        return jdbc.sql("""
                SELECT id, username, password_hash, role, status
                FROM users
                WHERE %s = :identifier
                """.formatted(column)).param("identifier", identifier).query(Account.class).optional();
    }

    public Optional<Account> lockAccount(String id) {
        return jdbc.sql("""
                SELECT id, username, password_hash, role, status
                FROM users WHERE id = :id AND deleted_at IS NULL FOR UPDATE
                """).param("id", id).query(Account.class).optional();
    }

    public void createFamily(String family, String user, Instant expires) {
        jdbc.sql("INSERT INTO refresh_families (id, user_id, expires_at) VALUES (:id, :user, :expires)")
                .param("id", family).param("user", user).param("expires", Timestamp.from(expires)).update();
    }

    public void issue(byte[] digest, String family, Instant expires) {
        jdbc.sql("INSERT INTO refresh_tokens (token_hash, family_id, expires_at) VALUES (:hash, :family, :expires)")
                .param("hash", digest).param("family", family).param("expires", Timestamp.from(expires)).update();
    }

    public Optional<String> owner(byte[] digest) {
        return jdbc.sql("""
                SELECT f.user_id FROM refresh_tokens t
                JOIN refresh_families f ON t.family_id = f.id
                WHERE t.token_hash = :hash
                """).param("hash", digest).query(String.class).optional();
    }

    public Optional<Refresh> lockRefresh(byte[] digest) {
        return jdbc.sql("""
                SELECT f.id, f.expires_at, f.revoked_at, t.consumed_at
                FROM refresh_tokens t JOIN refresh_families f ON t.family_id = f.id
                WHERE t.token_hash = :hash FOR UPDATE
                """).param("hash", digest).query((rs, row) -> new Refresh(rs.getString("id"),
                rs.getTimestamp("expires_at").toInstant(), rs.getTimestamp("revoked_at") != null,
                rs.getTimestamp("consumed_at") != null)).optional();
    }

    public void consume(byte[] digest, Instant now) {
        jdbc.sql("UPDATE refresh_tokens SET consumed_at = :now WHERE token_hash = :hash")
                .param("now", Timestamp.from(now)).param("hash", digest).update();
    }

    public void revoke(String family, Instant now) {
        jdbc.sql("UPDATE refresh_families SET revoked_at = :now WHERE id = :family AND revoked_at IS NULL")
                .param("now", Timestamp.from(now)).param("family", family).update();
    }

    public record Account(String id, String username, String passwordHash, String role, String status) {
        public boolean active() { return "ACTIVE".equals(status); }
    }

    public record Refresh(String id, Instant expires, boolean revoked, boolean consumed) {}
}
