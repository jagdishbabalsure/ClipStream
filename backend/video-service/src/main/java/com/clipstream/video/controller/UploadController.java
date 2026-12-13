package com.clipstream.video.controller;

import com.clipstream.video.application.Ingestion;
import java.io.IOException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/videos")
public class UploadController {
    private final Ingestion ingestion;

    public UploadController(Ingestion ingestion) {
        this.ingestion = ingestion;
    }

    @PostMapping(path = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    Ingestion.Job upload(@AuthenticationPrincipal Jwt jwt, @RequestParam MultipartFile file,
                         @RequestParam(defaultValue = "") String caption, @RequestParam String category,
                         @RequestParam(defaultValue = "") String hashtags, @RequestParam(defaultValue = "0") long trimStartMs,
                         @RequestParam(required = false) Long trimEndMs) throws IOException, InterruptedException {
        return ingestion.upload(jwt.getSubject(), file, caption, category, hashtags, trimStartMs, trimEndMs);
    }

    @PostMapping("/{id}/retry")
    @ResponseStatus(HttpStatus.ACCEPTED)
    Ingestion.Job retry(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return ingestion.retry(id.toString(), jwt.getSubject(), "ADMIN".equals(jwt.getClaimAsString("role")));
    }

    @GetMapping("/{id}/status")
    Ingestion.Job status(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return ingestion.status(id.toString(), jwt.getSubject(), "ADMIN".equals(jwt.getClaimAsString("role")));
    }
}
