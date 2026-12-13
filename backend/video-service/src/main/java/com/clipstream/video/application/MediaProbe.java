package com.clipstream.video.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class MediaProbe {
    private static final Set<String> CODECS = Set.of("h264", "hevc", "av1", "vp8", "vp9", "mpeg4", "prores");
    private final ObjectMapper json;

    public MediaProbe(ObjectMapper json) {
        this.json = json;
    }

    public Source inspect(Path file) throws IOException, InterruptedException {
        var process = new ProcessBuilder("ffprobe", "-v", "error", "-protocol_whitelist", "file",
                "-format_whitelist", "mov,matroska,webm", "-select_streams", "V:0",
                "-show_entries", "format=format_name,duration:stream=codec_name,width,height",
                "-of", "json", file.toString()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        try {
            if (!process.waitFor(8, TimeUnit.SECONDS) || process.exitValue() != 0) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "The video could not be read.");
            }
            byte[] output = process.getInputStream().readNBytes(8193);
            if (output.length > 8192) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Unexpected video metadata.");
            var result = json.readTree(output);
            var stream = result.path("streams").path(0);
            var format = result.path("format");
            if (!CODECS.contains(stream.path("codec_name").asText()) ||
                    Arrays.stream(format.path("format_name").asText().split(",")).noneMatch(Set.of("mov", "webm")::contains)) {
                throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Use an MP4, MOV, or WebM video with a supported codec.");
            }
            int width = stream.path("width").asInt();
            int height = stream.path("height").asInt();
            long duration = Math.round(format.path("duration").asDouble() * 1000);
            if (width < 2 || height < 2 || (long) width * height > 4096L * 4096 || duration < 3000) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Unsupported video dimensions or duration.");
            }
            return new Source(width, height, duration);
        } finally {
            if (process.isAlive()) process.destroyForcibly();
            process.getInputStream().close();
        }
    }

    public record Source(int width, int height, long durationMs) {}
}
