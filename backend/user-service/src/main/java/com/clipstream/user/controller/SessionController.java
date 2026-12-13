package com.clipstream.user.controller;

import com.clipstream.user.application.Sessions;
import com.clipstream.user.application.Sessions.IssuedSession;
import com.clipstream.user.infrastructure.SigningKeys;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
public class SessionController {
    private static final String COOKIE = "clipstream_refresh";
    private final Sessions sessions;
    private final SigningKeys signingKeys;
    private final Set<String> allowedOrigins;
    private final boolean secureCookie;
    private final String adminAliasAccount;
    private final Map<String, Integer> attempts = new HashMap<>();
    private long minute = -1;
    private int total;

    public SessionController(Sessions sessions, SigningKeys signingKeys,
                             @Value("${clipstream.auth.allowed-origins}") String origins,
                             @Value("${clipstream.auth.secure-cookie}") boolean secureCookie,
                             @Value("${CLIPSTREAM_ADMIN_ALIAS_ACCOUNT:}") String adminAliasAccount) {
        this.sessions = sessions;
        this.signingKeys = signingKeys;
        this.allowedOrigins = Arrays.stream(origins.split(",")).map(String::strip).collect(Collectors.toUnmodifiableSet());
        this.secureCookie = secureCookie;
        this.adminAliasAccount = adminAliasAccount;
    }

    @PostMapping(path = "/api/auth/login", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> login(@RequestHeader(name = "Origin", required = false) String origin,
                            @Valid @RequestBody LoginRequest request) {
        if (!allowed(origin)) return denied();
        if (!reserveAttempt(request.identifier().strip().toLowerCase(java.util.Locale.ROOT))) {
            return problem(HttpStatus.TOO_MANY_REQUESTS, "LOGIN_RATE_LIMIT", "Try again in a minute.");
        }
        return sessions.login(request.identifier(), request.password())
                .<ResponseEntity<?>>map(this::issued)
                .orElseGet(() -> problem(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid username, email or password."));
    }

    @PostMapping(path = "/api/auth/admin/login", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> adminLogin(@RequestHeader(name = "Origin", required = false) String origin,
                                 @Valid @RequestBody LoginRequest request) {
        if (!allowed(origin)) return denied();
        String identifier = request.identifier().strip();
        if (!adminAliasAccount.isBlank() && identifier.equalsIgnoreCase("admin")) identifier = adminAliasAccount;
        if (!reserveAttempt(identifier.toLowerCase(java.util.Locale.ROOT))) {
            return problem(HttpStatus.TOO_MANY_REQUESTS, "LOGIN_RATE_LIMIT", "Try again in a minute.");
        }
        return sessions.login(identifier, request.password(), true)
                .<ResponseEntity<?>>map(this::issued)
                .orElseGet(() -> problem(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid administrator credentials."));
    }

    @PostMapping("/api/auth/refresh")
    ResponseEntity<?> refresh(@RequestHeader(name = "Origin", required = false) String origin,
                              @CookieValue(name = COOKIE, required = false) String token) {
        if (!allowed(origin)) return denied();
        return sessions.refresh(token).<ResponseEntity<?>>map(this::issued).orElseGet(() ->
                ResponseEntity.status(HttpStatus.UNAUTHORIZED).cacheControl(CacheControl.noStore())
                        .header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO))
                        .body(detail(HttpStatus.UNAUTHORIZED, "SESSION_EXPIRED", "Sign in again.")));
    }

    @PostMapping("/api/auth/logout")
    ResponseEntity<?> logout(@RequestHeader(name = "Origin", required = false) String origin,
                             @CookieValue(name = COOKIE, required = false) String token) {
        if (!allowed(origin)) return denied();
        sessions.logout(token);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore())
                .header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO)).build();
    }

    @GetMapping("/internal/auth/jwks")
    Map<String, Object> jwks() {
        return signingKeys.publicKeySet();
    }

    private ResponseEntity<Access> issued(IssuedSession session) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header(HttpHeaders.SET_COOKIE, cookie(session.refreshToken(), Duration.between(Instant.now(), session.refreshExpires())))
                .body(new Access(session.accessToken(), session.username(), SigningKeys.ACCESS_LIFETIME.toSeconds()));
    }

    private String cookie(String value, Duration age) {
        return ResponseCookie.from(COOKIE, value).httpOnly(true).secure(secureCookie)
                .sameSite("Strict").path("/api/auth").maxAge(age.isNegative() ? Duration.ZERO : age)
                .build().toString();
    }

    private boolean allowed(String origin) {
        return origin != null && allowedOrigins.contains(origin);
    }

    private synchronized boolean reserveAttempt(String identifier) {
        long now = Instant.now().getEpochSecond() / 60;
        if (now != minute) {
            minute = now;
            attempts.clear();
            total = 0;
        }
        if (total >= 60 || attempts.getOrDefault(identifier, 0) >= 8) return false;
        total++;
        attempts.merge(identifier, 1, Integer::sum);
        return true;
    }

    private ResponseEntity<ProblemDetail> denied() {
        return problem(HttpStatus.FORBIDDEN, "ORIGIN_NOT_ALLOWED", "The request origin is not allowed.");
    }

    private ResponseEntity<ProblemDetail> problem(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(detail(status, code, message));
    }

    private ProblemDetail detail(HttpStatus status, String code, String message) {
        var problem = ProblemDetail.forStatusAndDetail(status, message);
        problem.setProperty("code", code);
        problem.setProperty("correlationId", UUID.randomUUID());
        return problem;
    }

    record LoginRequest(@NotBlank @Size(max = 254) String identifier,
                        @NotBlank @Size(max = 72) String password) {}
    record Access(String accessToken, String username, long expiresIn) {}
}
