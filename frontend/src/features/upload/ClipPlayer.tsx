import { Check, ChevronDown, Pause, Play, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
import { SignInPrompt } from "../identity/SignInPrompt";
import { useViewer } from "../identity/useViewer";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { saveMemberWatch } from "../feed/recommendations";

type Quality = { index: number; label: string; height: number };

const previewLimit = 3;
const previewKey = "clipstream.guest-previews";
let viewed: string[] = [];
try {
  const stored: unknown = JSON.parse(sessionStorage.getItem(previewKey) ?? "[]");
  if (Array.isArray(stored)) viewed = stored.filter((id): id is string => typeof id === "string").slice(0, previewLimit);
} catch {
  // Keep the guest quota in memory when session storage is unavailable.
}

export function ClipPlayer({ videoId, variant = "inline", onWatch }: {
  videoId: string;
  variant?: "inline" | "short" | "theater";
  onWatch?: (fraction: number, viewerId?: string) => void;
}) {
  const { viewer, failed } = useViewer();
  const [showPrompt, setShowPrompt] = useState(false);
  if (failed) return <p role="alert">Could not check your session. Reload to try again.</p>;
  if (viewer === undefined) return <p className="ui-loading" role="status">Checking session…</p>;
  if (viewer === null && viewed.length >= previewLimit && !viewed.includes(videoId)) {
    return <SignInPrompt message="You’ve watched three previews. Sign in to keep watching." />;
  }
  function recordPreview() {
    if (viewer || viewed.includes(videoId)) return;
    viewed = [...viewed, videoId];
    try { sessionStorage.setItem(previewKey, JSON.stringify(viewed)); } catch { /* In-memory fallback. */ }
    if (viewed.length >= previewLimit) setShowPrompt(true);
  }
  return <div className={variant === "short" ? "player-shell player-shell-short" : "player-shell"}>
    <VideoPlayer videoId={videoId} variant={variant} onPreview={recordPreview}
      onWatch={(viewer || onWatch) ? fraction => {
        onWatch?.(fraction, viewer?.id);
        if (viewer) saveMemberWatch(viewer.id, videoId, fraction);
      } : undefined} />
    {viewer === null && (showPrompt || viewed.length >= previewLimit) &&
      <SignInPrompt message="Sign in to keep watching after this preview." />}
  </div>;
}

function VideoPlayer({ videoId, variant, onPreview, onWatch }: {
  videoId: string; variant: "inline" | "short" | "theater"; onPreview: () => void;
  onWatch?: (fraction: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const watchMilestone = useRef(0);
  const engine = useRef<Hls | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [qualities, setQualities] = useState<Quality[]>([]);
  const [selection, setSelection] = useState(-1);
  const [active, setActive] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [pulse, setPulse] = useState<"play" | "pause" | null>(null);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const base = "/api/media/" + videoId;
  const short = variant === "short";
  const customPicker = variant === "short" || variant === "theater";

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    const source = base + "/master.m3u8";
    const onError = () => setError("The clip could not be played.");
    const shorter = ({ width, height }: { width: number; height: number }) => Math.min(width, height);
    const label = (size: { width: number; height: number }) => shorter(size) + "p";
    setError("");
    setQualities([]);
    setSelection(-1);
    setActive("");
    setMenuOpen(false);
    setProgress(0);
    watchMilestone.current = 0;
    player.addEventListener("error", onError);

    if (Hls.isSupported()) {
      const hls = new Hls();
      engine.current = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setQualities(hls.levels.map((level, index) => ({
          index,
          label: label(level),
          height: shorter(level),
        })));
        if (short) {
          void player.play().catch(() => {
            player.muted = true;
            setMuted(true);
            void player.play().catch(() => {});
          });
        }
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, { level }) => {
        if (hls.levels[level]) setActive(label(hls.levels[level]));
      });
      hls.on(Hls.Events.ERROR, (_event, details) => { if (details.fatal) onError(); });
      hls.loadSource(source);
      hls.attachMedia(player);
    } else if (player.canPlayType("application/vnd.apple.mpegurl")) {
      player.src = source;
      if (short) {
        void player.play().catch(() => {
          player.muted = true;
          setMuted(true);
          void player.play().catch(() => {});
        });
      }
    } else {
      onError();
    }

    return () => {
      player.removeEventListener("error", onError);
      engine.current?.destroy();
      engine.current = null;
      player.removeAttribute("src");
      player.load();
    };
  }, [base, short]);

  function selectQuality(next: number) {
    if (!engine.current) return;
    engine.current.currentLevel = next;
    setSelection(next);
    setMenuOpen(false);
  }

  const orderedQualities = [...qualities].sort((a, b) => b.height - a.height);
  const selectedLabel = selection === -1
    ? (active ? `Auto · ${active}` : "Auto")
    : (qualities.find((q) => q.index === selection)?.label ?? active ?? "Auto");

  const customQualityPicker = qualities.length > 1 && (
    <div className={short ? "quality-picker quality-picker-hud" : "quality-picker"} ref={menuRef}>
      <button
        type="button"
        className="quality-pill-btn"
        aria-label="Playback quality"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <SlidersHorizontal size={14} aria-hidden />
        <span>{selectedLabel}</span>
        <ChevronDown size={14} className={menuOpen ? "quality-chevron is-open" : "quality-chevron"} aria-hidden />
      </button>
      {menuOpen && (
        <div className="quality-menu" role="menu" aria-label="Video resolution">
          <div className="quality-menu-head">Quality</div>
          {orderedQualities.map(({ index, label, height }) => {
            const chosen = selection === index;
            return (
              <button
                key={index}
                type="button"
                role="menuitemradio"
                aria-checked={chosen}
                className={chosen ? "quality-option is-selected" : "quality-option"}
                onClick={() => selectQuality(index)}
              >
                <span className="quality-option-main">
                  <span>{label}</span>
                  {height >= 720 && <span className="quality-hd-tag">HD</span>}
                </span>
                {chosen && <Check size={15} className="quality-check" aria-hidden />}
              </button>
            );
          })}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={selection === -1}
            className={selection === -1 ? "quality-option is-selected" : "quality-option"}
            onClick={() => selectQuality(-1)}
          >
            <span className="quality-option-main">
              <span>Auto</span>
              {active && <small className="quality-sub">Playing at {active}</small>}
            </span>
            {selection === -1 && <Check size={15} className="quality-check" aria-hidden />}
          </button>
        </div>
      )}
    </div>
  );

  function togglePlay() {
    const player = video.current;
    if (!player) return;
    if (player.paused) {
      void player.play().catch(() => {});
      setPulse("play");
    } else {
      player.pause();
      setPulse("pause");
    }
    clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulse(null), 420);
  }

  function seek(event: MouseEvent<HTMLDivElement>) {
    const player = video.current;
    if (!player || !Number.isFinite(player.duration) || player.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    player.currentTime = ratio * player.duration;
    setProgress(ratio * 100);
  }

  function toggleMute() {
    const player = video.current;
    if (!player) return;
    player.muted = !player.muted;
    setMuted(player.muted);
  }

  return <>
    <div className={short ? "short-video-box" : "inline-video-box"}>
      <video
        ref={video}
        controls={!short}
        loop={short}
        playsInline
        poster={base + "/thumbnail.jpg"}
        aria-label="Published clip"
        onClick={short ? togglePlay : undefined}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
        onTimeUpdate={(event) => {
          const el = event.currentTarget;
          if (el.duration > 0) setProgress((el.currentTime / el.duration) * 100);
          const played = el.played;
          let seconds = 0;
          for (let index = 0; index < played.length; index++) seconds += played.end(index) - played.start(index);
          if (seconds >= 2) onPreview();
          if (onWatch && Number.isFinite(el.duration) && el.duration > 0 && seconds >= 2 &&
              document.visibilityState === "visible") {
            const fraction = seconds / el.duration;
            const milestone = fraction >= 0.9 ? 1 : fraction >= 0.5 ? 0.5 : 0.15;
            if (milestone > watchMilestone.current) {
              watchMilestone.current = milestone;
              onWatch(milestone);
            }
          }
        }}
      />
      {short && <>
        {pulse && <span className="short-tap-pulse" aria-hidden="true">
          {pulse === "play" ? <Play size={28} fill="currentColor" /> : <Pause size={28} fill="currentColor" />}
        </span>}
        <div className="short-hud-top">
          <div className="short-hud-controls">
            <button type="button" className="hud-icon-btn" aria-label={paused ? "Play video" : "Pause video"} onClick={togglePlay}>
              {paused ? <Play size={18} fill="currentColor" aria-hidden /> : <Pause size={18} fill="currentColor" aria-hidden />}
            </button>
            <button type="button" className="hud-icon-btn" aria-label={muted ? "Unmute video" : "Mute video"} onClick={toggleMute}>
              {muted ? <VolumeX size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />}
            </button>
          </div>
          {customQualityPicker}
        </div>
        <div className="short-progress-track" onClick={seek} aria-hidden="true">
          <div className="short-progress-fill" style={{ width: `${progress}%` }} />
        </div>
      </>}
    </div>
    {!short && customPicker && customQualityPicker}
    {!short && !customPicker && qualities.length > 1 && <label className="playback-quality">
      <span>Playback quality</span>
      <span className="playback-select-wrap">
        <select value={selection} onChange={(event) => {
          if (!engine.current) return;
          const next = Number(event.target.value);
          engine.current.currentLevel = next;
          setSelection(next);
        }}>
          <option value={-1}>Auto</option>
          {qualities.map(({ index, label }) => <option key={index} value={index}>{label}</option>)}
        </select>
        <ChevronDown size={14} className="playback-select-icon" aria-hidden />
      </span>
      {active && <small className="playback-active-pill">Playing at {active}</small>}
    </label>}
    {error && <p role="alert">{error}</p>}
  </>;
}
