package com.clipstream.video.controller;

import java.nio.file.*;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/media/{id}")
class MediaController {
    private final JdbcClient jdbc;
    private final Path media;

    MediaController(JdbcClient jdbc, @Value("${clipstream.media.root}") Path media) {
        this.jdbc = jdbc;
        this.media = media.toAbsolutePath().normalize();
    }

    @GetMapping("/{name:master\\.m3u8|thumbnail\\.jpg}")
    ResponseEntity<FileSystemResource> root(@PathVariable UUID id, @PathVariable String name) {
        return resource(id, name);
    }

    @GetMapping("/{quality:[0-9]{1,4}p}/{name:playlist\\.m3u8|segment_[0-9]{5}\\.ts}")
    ResponseEntity<FileSystemResource> rendition(@PathVariable UUID id, @PathVariable String quality,
                                                   @PathVariable String name) {
        return resource(id, quality + "/" + name);
    }

    private ResponseEntity<FileSystemResource> resource(UUID id, String name) {
        String folder = jdbc.sql("""
                SELECT v.playback_path FROM videos v JOIN processing_jobs j ON j.video_id = v.id
                WHERE v.id = :id AND v.published_at IS NOT NULL AND v.removed_at IS NULL AND j.status = 'PUBLISHED'
                """).param("id", id.toString()).query(String.class).optional().orElseThrow(this::missing);
        Path path = media.resolve(folder).resolve(name).normalize();
        if (!path.startsWith(media) || !Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) throw missing();
        String type = name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl"
                : name.endsWith(".ts") ? "video/mp2t" : "image/jpeg";
        return ResponseEntity.ok().cacheControl(CacheControl.noCache())
                .contentType(MediaType.parseMediaType(type)).body(new FileSystemResource(path));
    }

    private ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Media not found.");
    }
}
