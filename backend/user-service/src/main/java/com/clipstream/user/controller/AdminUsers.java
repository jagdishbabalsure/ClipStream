package com.clipstream.user.controller;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users/admin")
class AdminUsers {
    private final JdbcClient jdbc;
    private final org.springframework.transaction.support.TransactionTemplate tx;

    AdminUsers(JdbcClient jdbc, org.springframework.transaction.support.TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.tx = tx;
    }

    @GetMapping("/users")
    List<Account> list(@RequestParam(required = false) UUID after, @RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "") String state,
                       @RequestParam(defaultValue = "") String role) {
        return jdbc.sql("""
                SELECT u.id,u.username,p.display_name,u.role,u.status
                FROM users u JOIN profiles p ON p.user_id=u.id
                WHERE u.deleted_at IS NULL AND u.id > :after AND (LOCATE(:q,u.username)>0 OR LOCATE(:q,p.display_name)>0 OR LOCATE(:q,u.email)>0 OR u.id=:q OR :q='')
                  AND (:state='' OR u.status=:state) AND (:role='' OR u.role=:role)
                ORDER BY u.id LIMIT 50
                """).param("after", after == null ? "" : after.toString()).param("q", q.strip().replaceFirst("^@", "")).param("state", state).param("role", role)
                .query(Account.class).list();
    }

    @GetMapping("/users/{id}")
    Detail detail(@PathVariable UUID id) {
        return jdbc.sql("""
                SELECT u.email,u.created_at,p.bio,
                    (SELECT COUNT(*) FROM follows f WHERE f.followee_id=u.id) AS followers,
                    (SELECT COUNT(*) FROM follows f WHERE f.follower_id=u.id) AS following
                FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=:id AND u.deleted_at IS NULL
                """).param("id", id.toString()).query((row, index) -> new Detail(row.getString("email"),
                row.getTimestamp("created_at").toInstant(), row.getString("bio"),
                row.getLong("followers"), row.getLong("following"))).optional()
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "User not found."));
    }

    record Detail(String email, java.time.Instant createdAt, String bio, long followers, long following) {}

    @PostMapping("/users/{id}/delete")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id, @RequestBody Deletion request,
                @org.springframework.security.core.annotation.AuthenticationPrincipal
                org.springframework.security.oauth2.jwt.Jwt actor) {
        String reason = request.reason() == null ? "" : request.reason().strip();
        if (reason.isEmpty() || reason.length() > 400) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.BAD_REQUEST, "Enter a deletion reason of up to 400 characters.");
        }
        tx.executeWithoutResult(transaction -> {
            String target = id.toString();
            String role = jdbc.sql("SELECT role FROM users WHERE id=:id AND deleted_at IS NULL FOR UPDATE")
                    .param("id", target).query(String.class).optional()
                    .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                            org.springframework.http.HttpStatus.NOT_FOUND, "User not found."));
            if ("ADMIN".equals(role) || target.equals(actor.getSubject())) {
                throw new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.FORBIDDEN, "Administrator accounts are protected.");
            }
            String replacement = UUID.randomUUID().toString();
            jdbc.sql("""
                    UPDATE users SET deleted_at=CURRENT_TIMESTAMP(6), status='SUSPENDED',
                        username=:name, email=:email, password_hash='!' WHERE id=:id
                    """).param("id", target).param("name", "deleted-" + replacement.substring(0, 16))
                    .param("email", replacement + "@deleted.invalid").update();
            jdbc.sql("UPDATE profiles SET display_name='Deleted account', bio='', avatar_path=NULL WHERE user_id=:id")
                    .param("id", target).update();
            jdbc.sql("DELETE FROM refresh_families WHERE user_id=:id").param("id", target).update();
            jdbc.sql("DELETE FROM follows WHERE follower_id=:id OR followee_id=:id").param("id", target).update();
            jdbc.sql("DELETE FROM interests WHERE user_id=:id").param("id", target).update();
            jdbc.sql("""
                    INSERT INTO account_moderation_actions (id,actor_id,user_id,action,reason)
                    VALUES (:event,:actor,:id,'DELETED',:reason)
                    """).param("event", UUID.randomUUID().toString()).param("actor", actor.getSubject())
                    .param("id", target).param("reason", reason).update();
        });
    }

    record Deletion(String reason) {}

    @GetMapping("/summary")
    Summary summary() {
        return jdbc.sql("""
                SELECT COUNT(*) AS total,
                    COUNT(CASE WHEN status='ACTIVE' THEN 1 END) AS active,
                    COUNT(CASE WHEN status='SUSPENDED' THEN 1 END) AS suspended,
                    COUNT(CASE WHEN role='ADMIN' THEN 1 END) AS administrators
                FROM users WHERE deleted_at IS NULL
                """).query(Summary.class).single();
    }

    record Summary(long total, long active, long suspended, long administrators) {}

    record Account(String id, String username, String displayName, String role, String status) {}
}
