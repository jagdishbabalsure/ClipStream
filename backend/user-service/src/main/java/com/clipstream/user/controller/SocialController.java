package com.clipstream.user.controller;

import com.clipstream.user.application.SocialAccounts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users")
public class SocialController {
    private final SocialAccounts accounts;

    public SocialController(SocialAccounts accounts) {
        this.accounts = accounts;
    }

    @GetMapping("/{id}")
    SocialAccounts.PublicAccount profile(@PathVariable UUID id) {
        return accounts.profile(id);
    }

    @GetMapping("/{id}/followers")
    SocialAccounts.Connections followers(@PathVariable UUID id, @RequestParam(required = false) UUID cursor,
                                          @RequestParam(defaultValue = "12") @Min(1) @Max(50) int limit) {
        return accounts.connections(id, true, cursor, limit);
    }

    @GetMapping("/{id}/following")
    SocialAccounts.Connections following(@PathVariable UUID id, @RequestParam(required = false) UUID cursor,
                                          @RequestParam(defaultValue = "12") @Min(1) @Max(50) int limit) {
        return accounts.connections(id, false, cursor, limit);
    }

    @GetMapping("/{id}/follow")
    SocialAccounts.Relationship relationship(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return accounts.relationship(jwt.getSubject(), id);
    }

    @PutMapping("/{id}/follow")
    SocialAccounts.Relationship follow(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return accounts.follow(jwt.getSubject(), id, true);
    }

    @DeleteMapping("/{id}/follow")
    SocialAccounts.Relationship unfollow(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return accounts.follow(jwt.getSubject(), id, false);
    }

    @PatchMapping("/admin/{id}/status")
    ResponseEntity<Void> status(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                @Valid @RequestBody StatusChange change) {
        accounts.status(jwt.getSubject(), id, change.status(), change.reason());
        return ResponseEntity.noContent().build();
    }

    record StatusChange(@NotNull SocialAccounts.State status, @Size(max = 400) String reason) {}
}
