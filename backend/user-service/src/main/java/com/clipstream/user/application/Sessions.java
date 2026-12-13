package com.clipstream.user.application;

import com.clipstream.user.infrastructure.SessionStore;
import com.clipstream.user.infrastructure.SessionStore.Account;
import com.clipstream.user.infrastructure.SigningKeys;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class Sessions {
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(12);
    private final String dummyHash = passwords.encode(UUID.randomUUID().toString());
    private final SecureRandom random = new SecureRandom();
    private final SessionStore store;
    private final SigningKeys signing;
    private final TransactionTemplate tx;

    public Sessions(SessionStore store, SigningKeys signing, TransactionTemplate tx) {
        this.store = store;
        this.signing = signing;
        this.tx = tx;
    }

    public Optional<IssuedSession> login(String identifier, String password) {
        return login(identifier, password, false);
    }

    public Optional<IssuedSession> login(String identifier, String password, boolean administratorOnly) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72 || password.indexOf(0) >= 0) return Optional.empty();
        var candidate = store.credentials(identifier.strip().toLowerCase(Locale.ROOT));
        if (!passwords.matches(password, candidate.map(Account::passwordHash).orElse(dummyHash))
                || candidate.isEmpty() || !candidate.get().active()) return Optional.empty();

        return tx.execute(status -> store.lockAccount(candidate.get().id()).filter(Account::active)
                .filter(account -> !administratorOnly || "ADMIN".equals(account.role())).map(account -> {
            var expires = Instant.now().plus(Duration.ofDays(14));
            var family = UUID.randomUUID().toString();
            store.createFamily(family, account.id(), expires);
            return issue(account, family, expires);
        }));
    }

    public Optional<IssuedSession> refresh(String rawToken) {
        if (!validToken(rawToken)) return Optional.empty();
        byte[] digest = digest(rawToken);
        return tx.execute(status -> store.owner(digest).flatMap(store::lockAccount).flatMap(account -> {
            var token = store.lockRefresh(digest);
            var now = Instant.now();
            if (token.isEmpty() || token.get().revoked() || !token.get().expires().isAfter(now)) return Optional.empty();
            var family = token.get();
            if (family.consumed() || !account.active()) {
                store.revoke(family.id(), now);
                return Optional.empty();
            }
            store.consume(digest, now);
            return Optional.of(issue(account, family.id(), family.expires()));
        }));
    }

    public void logout(String rawToken) {
        if (!validToken(rawToken)) return;
        byte[] digest = digest(rawToken);
        tx.executeWithoutResult(status -> store.owner(digest).flatMap(store::lockAccount)
                .flatMap(account -> store.lockRefresh(digest))
                .ifPresent(token -> store.revoke(token.id(), Instant.now())));
    }

    private IssuedSession issue(Account account, String family, Instant expires) {
        byte[] secret = new byte[32];
        random.nextBytes(secret);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
        store.issue(digest(token), family, expires);
        return new IssuedSession(signing.accessToken(account.id(), account.role()), token, expires, account.username());
    }

    private static boolean validToken(String token) {
        return token != null && token.matches("[A-Za-z0-9_-]{43}");
    }

    private static byte[] digest(String token) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    public record IssuedSession(String accessToken, String refreshToken, Instant refreshExpires, String username) {}
}
