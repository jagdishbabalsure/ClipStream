package com.clipstream.user.application;

import com.clipstream.user.infrastructure.SessionStore;
import com.clipstream.user.infrastructure.UserEvents;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SocialAccounts {
    private final JdbcClient jdbc;
    private final SessionStore accounts;
    private final UserEvents events;

    public SocialAccounts(JdbcClient jdbc, SessionStore accounts, UserEvents events) {
        this.jdbc = jdbc;
        this.accounts = accounts;
        this.events = events;
    }

    public Relationship relationship(String actor, UUID id) {
        profile(id);
        boolean following = jdbc.sql("""
                SELECT EXISTS(SELECT 1 FROM follows WHERE follower_id=:actor AND followee_id=:target)
                """).param("actor", actor).param("target", id.toString()).query(Boolean.class).single();
        return new Relationship(id.toString(), following);
    }

    public PublicAccount profile(UUID id) {
        return jdbc.sql("""
                SELECT u.id, u.username, p.display_name, p.bio, p.avatar_path AS avatar_url,
                    (SELECT COUNT(*) FROM follows f JOIN users a ON a.id=f.follower_id
                     WHERE f.followee_id=u.id AND a.status='ACTIVE') AS followers,
                    (SELECT COUNT(*) FROM follows f JOIN users a ON a.id=f.followee_id
                     WHERE f.follower_id=u.id AND a.status='ACTIVE') AS following
                FROM users u JOIN profiles p ON p.user_id=u.id
                WHERE u.id=:id AND u.status='ACTIVE'
                """).param("id", id.toString()).query(PublicAccount.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Profile unavailable."));
    }

    @Transactional(readOnly = true)
    public Connections connections(UUID id, boolean followers, UUID after, int limit) {
        profile(id);
        String source = followers ? "followee_id" : "follower_id";
        String target = followers ? "follower_id" : "followee_id";
        var rows = jdbc.sql("""
                SELECT u.id, u.username, p.display_name
                FROM follows f JOIN users u ON u.id=f.%s JOIN profiles p ON p.user_id=u.id
                WHERE f.%s=:id AND u.status='ACTIVE' AND u.id > :after ORDER BY u.id LIMIT :limit
                """.formatted(target, source)).param("id", id.toString())
                .param("after", after == null ? "" : after.toString())
                .param("limit", limit + 1).query(Connection.class).list();
        var items = rows.stream().limit(limit).toList();
        return new Connections(items, rows.size() > limit ? items.getLast().id() : null);
    }

    @Transactional
    public Relationship follow(String actor, UUID targetId, boolean following) {
        String target = targetId.toString();
        if (actor.equals(target)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot follow yourself.");

        // Lock both accounts in the same order even for reciprocal follows.
        boolean actorFirst = actor.compareTo(target) < 0;
        var first = accounts.lockAccount(actorFirst ? actor : target);
        var second = accounts.lockAccount(actorFirst ? target : actor);
        if ((actorFirst ? first : second).filter(SessionStore.Account::active).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account unavailable.");
        }
        var targetAccount = actorFirst ? second : first;
        if (targetAccount.isEmpty() || (following && !targetAccount.get().active())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Profile unavailable.");
        }

        String sql = following ? """
                INSERT INTO follows (follower_id, followee_id)
                SELECT :actor, :target WHERE NOT EXISTS (
                    SELECT 1 FROM follows WHERE follower_id=:actor AND followee_id=:target
                )
                """ : "DELETE FROM follows WHERE follower_id=:actor AND followee_id=:target";
        int updated = jdbc.sql(sql).param("actor", actor).param("target", target).update();
        if (updated != 0) {
            long version = bump(actor);
            events.append(following ? "user.followed" : "user.unfollowed", actor, version,
                    UUID.randomUUID(), Map.of("followerId", actor, "followeeId", target));
        }
        return new Relationship(target, following);
    }

    @Transactional
    public void status(String actor, UUID targetId, State status, String reason) {
        String target = targetId.toString();
        if (actor.equals(target)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot change your own status.");
        boolean actorFirst = actor.compareTo(target) < 0;
        var first = accounts.lockAccount(actorFirst ? actor : target);
        var second = accounts.lockAccount(actorFirst ? target : actor);
        var admin = (actorFirst ? first : second).filter(SessionStore.Account::active)
                .filter(account -> account.role().equals("ADMIN"))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrator access required."));
        var account = (actorFirst ? second : first)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Profile unavailable."));
        if (account.status().equals(status.name())) return;
        jdbc.sql("UPDATE users SET status=:status WHERE id=:id")
                .param("status", status.name()).param("id", target).update();
        if (status == State.SUSPENDED) {
            jdbc.sql("UPDATE refresh_families SET revoked_at=CURRENT_TIMESTAMP(6) WHERE user_id=:id AND revoked_at IS NULL")
                    .param("id", target).update();
        }
        jdbc.sql("""
                INSERT INTO account_moderation_actions (id, actor_id, user_id, action, reason)
                VALUES (:id,:actor,:target,:action,:reason)
                """).param("id", UUID.randomUUID().toString()).param("actor", admin.id()).param("target", target)
                .param("action", status.name()).param("reason", reason).update();
        events.append("user.status.updated", target, bump(target), UUID.randomUUID(),
                Map.of("userId", target, "status", status.name()));
    }

    private long bump(String id) {
        jdbc.sql("UPDATE users SET version=version+1 WHERE id=:id").param("id", id).update();
        return jdbc.sql("SELECT version FROM users WHERE id=:id").param("id", id).query(Long.class).single();
    }

    public enum State { ACTIVE, SUSPENDED }
    public record PublicAccount(String id, String username, String displayName, String bio, String avatarUrl,
                                long followers, long following) {}
    public record Connection(String id, String username, String displayName) {}
    public record Connections(List<Connection> items, String nextCursor) {}
    public record Relationship(String userId, boolean following) {}
}
