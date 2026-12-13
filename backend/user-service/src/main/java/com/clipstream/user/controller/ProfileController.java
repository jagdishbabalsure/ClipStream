package com.clipstream.user.controller;

import com.clipstream.user.application.Profiles;
import com.clipstream.user.application.Profiles.Profile;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users/me")
public class ProfileController {
    private static final Set<String> CATEGORIES = Set.of("outdoors", "cinematography", "creative-process", "technology");
    private final Profiles profiles;

    public ProfileController(Profiles profiles) {
        this.profiles = profiles;
    }

    @GetMapping
    ResponseEntity<?> me(@AuthenticationPrincipal Jwt jwt) {
        return profile(profiles.own(jwt.getSubject()));
    }

    @PatchMapping
    ResponseEntity<?> edit(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody EditProfile request) {
        if (request.displayName() != null && request.displayName().isBlank()) {
            return problem(HttpStatus.BAD_REQUEST, "INVALID_DISPLAY_NAME", "Enter a display name.");
        }
        return profile(profiles.edit(jwt.getSubject(), request.displayName(), request.bio()));
    }

    @PutMapping("/interests")
    ResponseEntity<?> interests(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody EditInterests request) {
        if (!request.categoryIds().stream().allMatch(CATEGORIES::contains)) {
            return problem(HttpStatus.BAD_REQUEST, "INVALID_CATEGORY", "Choose an available interest.");
        }
        return profile(profiles.replaceInterests(jwt.getSubject(), request.categoryIds()));
    }

    private ResponseEntity<?> profile(Optional<Profile> profile) {
        return profile.<ResponseEntity<?>>map(data -> ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data))
                .orElseGet(() -> problem(HttpStatus.UNAUTHORIZED, "ACCOUNT_UNAVAILABLE", "This account is unavailable."));
    }

    private ResponseEntity<ProblemDetail> problem(HttpStatus status, String code, String message) {
        var problem = ProblemDetail.forStatusAndDetail(status, message);
        problem.setProperty("code", code);
        problem.setProperty("correlationId", UUID.randomUUID());
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(problem);
    }

    record EditProfile(@Size(max = 80) String displayName, @Size(max = 400) String bio) {}
    record EditInterests(@NotNull @Size(max = 4) List<@NotNull String> categoryIds) {}
}
