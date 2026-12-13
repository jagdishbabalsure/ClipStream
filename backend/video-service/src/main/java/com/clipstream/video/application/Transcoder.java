package com.clipstream.video.application;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Component;

@Component
public class Transcoder {
    private final MediaProbe probe;

    public Transcoder(MediaProbe probe) {
        this.probe = probe;
    }

    public List<Rendition> encode(Path original, Path output, long start, long duration) throws IOException, InterruptedException {
        Files.createDirectory(output);
        var source = probe.inspect(original);
        int shorter = Math.min(source.width(), source.height());
        var ladder = List.of(360, 480, 720, 1080).stream().filter(size -> size <= shorter).toList();
        if (ladder.isEmpty()) ladder = List.of(shorter);
        var master = new StringBuilder("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-INDEPENDENT-SEGMENTS\n");

        var renditions = new ArrayList<Rendition>();
        for (int size : ladder) {
            String quality = size + "p";
            Path directory = Files.createDirectory(output.resolve(quality));
            int target = size <= 360 ? 800 : size <= 480 ? 1500 : size <= 720 ? 2800 : 4800;
            String filter = "scale=w='min(iw,min(1920," + size + "*iw/min(iw,ih)))'"
                    + ":h='min(ih,min(1920," + size + "*ih/min(iw,ih)))'"
                    + ":force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1";
            var command = input(original, start, duration);
            command.addAll(List.of("-map", "0:V:0", "-map", "0:a:0?", "-vf", filter,
                    "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                    "-threads", "2", "-b:v", target + "k", "-maxrate", target + "k",
                    "-bufsize", (target * 2) + "k", "-sc_threshold", "0", "-flags", "+cgop",
                    "-force_key_frames", "expr:gte(t,n_forced*2)", "-c:a", "aac", "-b:a", "96k",
                    "-f", "hls", "-hls_time", "2", "-hls_playlist_type", "vod",
                    "-hls_flags", "independent_segments", "-hls_segment_filename",
                    directory.resolve("segment_%05d.ts").toString(), directory.resolve("playlist.m3u8").toString()));
            run(command, 90);
            var segments = Files.readAllLines(directory.resolve("playlist.m3u8"));
            double seconds = 0;
            long total = 0;
            int count = 0;
            long peak = 0;
            double segmentSeconds = 0;
            for (String line : segments) {
                if (line.startsWith("#EXTINF:")) segmentSeconds = Double.parseDouble(line.substring(8, line.indexOf(',')));
                if (line.matches("segment_[0-9]{5}\\.ts")) {
                    long bytes = Files.size(directory.resolve(line));
                    if (segmentSeconds <= 0 || bytes <= 0) throw new IOException("Invalid HLS segment");
                    seconds += segmentSeconds;
                    total += bytes;
                    count++;
                    peak = Math.max(peak, (long) Math.ceil(bytes * 8 / segmentSeconds));
                }
            }
            if (!segments.contains("#EXT-X-ENDLIST") || Math.abs(seconds - duration / 1000.0) > 0.5) {
                throw new IOException("Invalid HLS duration");
            }
            String dimensions = dimensions(directory.resolve("segment_00000.ts"));
            var dimensionParts = dimensions.split("x");
            long average = (long) Math.ceil(total * 8 / seconds);
            long measuredPeak = Math.max(average, peak);
            renditions.add(new Rendition(quality, Integer.parseInt(dimensionParts[0]),
                    Integer.parseInt(dimensionParts[1]), average, measuredPeak,
                    quality + "/playlist.m3u8", count, total));
            master.append("#EXT-X-STREAM-INF:BANDWIDTH=").append(measuredPeak)
                    .append(",AVERAGE-BANDWIDTH=").append(average)
                    .append(",RESOLUTION=").append(dimensions).append('\n')
                    .append(quality).append("/playlist.m3u8\n");
        }
        var thumbnail = input(original, start, duration);
        thumbnail.addAll(List.of("-map", "0:V:0", "-frames:v", "1", "-vf", "scale=320:-2",
                "-threads", "1", output.resolve("thumbnail.jpg").toString()));
        run(thumbnail, 20);
        Files.writeString(output.resolve("master.m3u8"), master);
        return List.copyOf(renditions);
    }

    public record Rendition(String label, int width, int height, long averageBandwidth,
                            long peakBandwidth, String playlist, int segments, long bytes) {}

    private static ArrayList<String> input(Path source, long start, long duration) {
        return new ArrayList<>(List.of("ffmpeg", "-nostdin", "-v", "error", "-filter_threads", "1",
                "-protocol_whitelist", "file", "-ss", time(start), "-i", source.toString(), "-t", time(duration)));
    }

    private static String time(long millis) {
        return String.format(Locale.ROOT, "%.3f", millis / 1000.0);
    }

    private static String dimensions(Path segment) throws IOException, InterruptedException {
        var process = new ProcessBuilder("ffprobe", "-v", "error", "-select_streams", "v:0",
                "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", segment.toString())
                .redirectError(ProcessBuilder.Redirect.DISCARD).start();
        try (var stdout = process.getInputStream()) {
            if (!process.waitFor(8, TimeUnit.SECONDS) || process.exitValue() != 0) throw new IOException("Segment probe failed");
            var result = new String(stdout.readNBytes(2048), java.nio.charset.StandardCharsets.US_ASCII);
            return result.lines().filter(line -> line.matches("[0-9]+x[0-9]+")).findFirst()
                    .orElseThrow(() -> new IOException("Segment dimensions unavailable"));
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }

    private static void run(List<String> command, int timeout) throws IOException, InterruptedException {
        var process = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD)
                .redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
        try {
            if (!process.waitFor(timeout, TimeUnit.SECONDS) || process.exitValue() != 0) throw new IOException("Encoding failed");
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }
}
