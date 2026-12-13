package com.clipstream.video.controller;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/videos")
class VideoReports {
    private final JdbcClient jdbc;

    VideoReports(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping("/{id}/report")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void report(@PathVariable UUID id, @RequestBody ReportInput input, @AuthenticationPrincipal Jwt viewer) {
        String reason = reason(input.reason());
        String video = id.toString();
        boolean published = jdbc.sql("""
                SELECT EXISTS(SELECT 1 FROM videos WHERE id=:video AND published_at IS NOT NULL AND removed_at IS NULL)
                """).param("video", video).query(Boolean.class).single();
        if (!published) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Published clip not found.");
        jdbc.sql("""
                INSERT INTO video_reports (id,video_id,reporter_id,reason) VALUES (:id,:video,:user,:reason)
                ON DUPLICATE KEY UPDATE id=video_reports.id
                """).param("id", UUID.randomUUID().toString()).param("video", video)
                .param("user", viewer.getSubject()).param("reason", reason).update();
    }

    @GetMapping("/admin/reports")
    List<Report> pending(@RequestParam(defaultValue = "") String q) {
        return jdbc.sql("""
                SELECT r.id,r.video_id,v.caption,r.reason,r.status
                FROM video_reports r JOIN videos v ON v.id=r.video_id
                WHERE r.status='PENDING' AND (:q='' OR v.id=:q OR LOCATE(:q,v.caption)>0 OR r.id=:q OR LOCATE(:q,r.reason)>0)
                ORDER BY r.created_at DESC,r.id DESC LIMIT 50
                """).param("q", q.strip()).query(Report.class).list();
    }

    @PatchMapping("/admin/reports/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void review(@PathVariable UUID id, @RequestBody Review input, @AuthenticationPrincipal Jwt actor) {
        String result = input.status();
        if (!"REVIEWED".equals(result) && !"DISMISSED".equals(result)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose Reviewed or Dismissed.");
        }
        int changed = jdbc.sql("""
                UPDATE video_reports SET status=:result,reviewed_by=:actor,review_reason=:reason,
                    reviewed_at=CURRENT_TIMESTAMP(6) WHERE id=:id AND status='PENDING'
                """).param("result", result).param("actor", actor.getSubject())
                .param("reason", reason(input.reason())).param("id", id.toString()).update();
        if (changed == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "The report is no longer pending.");
    }

    private String reason(String input) {
        String reason = input == null ? "" : input.strip();
        if (reason.isEmpty() || reason.length() > 400) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a reason of up to 400 characters.");
        }
        return reason;
    }

    record ReportInput(String reason) {}
    record Review(String status, String reason) {}
    record Report(String id, String videoId, String caption, String reason, String status) {}
}
