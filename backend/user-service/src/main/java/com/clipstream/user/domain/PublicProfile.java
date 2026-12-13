package com.clipstream.user.domain;

import java.util.UUID;

public record PublicProfile(UUID id, String username, String displayName) {}
