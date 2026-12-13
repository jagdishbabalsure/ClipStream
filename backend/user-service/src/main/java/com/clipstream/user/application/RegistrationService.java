package com.clipstream.user.application;

import com.clipstream.user.domain.PublicProfile;
import com.clipstream.user.infrastructure.RegistrationStore;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class RegistrationService {

    private final RegistrationStore store;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);

    public RegistrationService(RegistrationStore store) {
        this.store = store;
    }

    public PublicProfile register(String username, String email, String password, UUID correlationId) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72 || password.indexOf(0) >= 0) {
            throw new InvalidPassword();
        }
        String normalizedUsername = username.toLowerCase(Locale.ROOT);
        var profile = new PublicProfile(UUID.randomUUID(), normalizedUsername, username);
        store.create(profile, email.toLowerCase(Locale.ROOT), encoder.encode(password), correlationId);
        return profile;
    }

    public static final class InvalidPassword extends RuntimeException {}
}
