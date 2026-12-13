import { Clock3, Film, Scissors } from "lucide-react";
import { SignInPrompt } from "../identity/SignInPrompt";
import { useViewer } from "../identity/useViewer";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { authorized, SessionError } from "../identity/session";

import { ClipPlayer } from "./ClipPlayer";

type Job = { videoId: string; jobId: string; status: string; progress: number; retryEligible: boolean };
const minClipMs = 3000;
const maxClipMs = 60000;

function timestamp(ms: number) {
  const tenths = Math.round(ms / 100);
  return Math.floor(tenths / 600) + ":" + ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
}

export function UploadScreen() {
  const { viewer, failed } = useViewer();
  if (failed) return <p role="alert">Could not check your session. Reload to try again.</p>;
  if (viewer === undefined) return <p className="ui-loading" role="status">Checking session…</p>;
  if (!viewer) return <><h1>Upload a clip</h1><SignInPrompt message="Sign in to upload a clip." /></>;
  return <UploadForm />;
}

function UploadForm() {
  const [preview, setPreview] = useState<File>();
  const [previewUrl, setPreviewUrl] = useState("");
  const [sourceDuration, setSourceDuration] = useState<number>();
  const [previewUnavailable, setPreviewUnavailable] = useState(false);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const player = useRef<HTMLVideoElement>(null);
  const selectionLength = end - start;
  const invalidSelection = sourceDuration !== undefined &&
    (selectionLength < minClipMs || selectionLength > maxClipMs);
  const loadingPreview = Boolean(preview) && sourceDuration === undefined && !previewUnavailable;
  const [job, setJob] = useState<Job>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    if (!preview) {
      setPreviewUrl("");
      setSourceDuration(undefined);
      return;
    }
    const url = URL.createObjectURL(preview);
    setPreviewUrl(url);
    setSourceDuration(undefined);
    return () => URL.revokeObjectURL(url);
  }, [preview]);

  const videoId = job?.videoId;
  const processing = job?.status === "QUEUED" || job?.status === "PROCESSING";
  useEffect(() => {
    if (!videoId || !processing) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const updated = await authorized<Job>("/api/videos/" + videoId + "/status");
        if (active) setJob(updated);
      } catch {
        // The manual status control remains available for connection errors.
      }
      if (active) timer = setTimeout(() => void poll(), 2000);
    }
    timer = setTimeout(() => void poll(), 2000);
    return () => { active = false; clearTimeout(timer); };
  }, [videoId, processing]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loadingPreview) return;
    if (invalidSelection) {
      setError("Select a clip between 3 and 60 seconds long.");
      return;
    }

    const data = new FormData(event.currentTarget);
    if (sourceDuration !== undefined) {
      if (start > 0) data.set("trimStartMs", String(start));
      if (end < sourceDuration) data.set("trimEndMs", String(end));
    }
    setPending(true);
    setError("");
    setNeedsSignIn(false);
    try {
      setJob(await authorized<Job>("/api/videos/upload", { method: "POST", body: data }, 120000));
    } catch (failure) {
      setNeedsSignIn(failure instanceof SessionError && failure.status === 401);
      setError(failure instanceof SessionError ? failure.message : "The upload could not finish. Try again.");
    } finally {
      setPending(false);
    }
  }

  function seek(ms: number) {
    const video = player.current;
    if (!video) return;
    video.pause();
    video.currentTime = ms / 1000;
  }

  async function checkStatus(retry = false) {
    if (!job) return;
    setPending(true);
    setError("");
    try {
      setJob(await authorized<Job>("/api/videos/" + job.videoId + (retry ? "/retry" : "/status"), { method: retry ? "POST" : "GET" }));
    } catch (failure) {
      setNeedsSignIn(failure instanceof SessionError && failure.status === 401);
      setError(failure instanceof SessionError ? failure.message : "Could not check upload status.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <h1>Upload a clip</h1>
    <section className="status-panel upload-studio">
      {job ? <div className="upload-job-card">
        <p role="status" className="upload-job-status">{job.status === "QUEUED" ? "Queued for processing" : job.status} · {job.progress}%</p>
        <div className="upload-progress-track" aria-hidden="true">
          <div className="upload-progress-fill" style={{ width: `${Math.max(4, Math.min(100, job.progress))}%` }} />
        </div>
        {job.status === "PUBLISHED" && <div className="upload-published-player"><ClipPlayer videoId={job.videoId} /></div>}
        <div className="upload-job-actions">
          {job.retryEligible && <button type="button" disabled={pending} onClick={() => void checkStatus(true)}>Retry processing</button>}
          <button type="button" disabled={pending} onClick={() => void checkStatus()}>Check status</button>
          <button type="button" disabled={pending} onClick={() => { setJob(undefined); setPreview(undefined); setError(""); }}>
            Upload another clip
          </button>
        </div>
      </div> : <form className="identity-form upload-form-grid" onSubmit={(event) => void submit(event)}>
        <div className="upload-preview-pane">
          <label className="upload-dropzone">
            <Film size={28} aria-hidden />
            <span>Video</span>
            <small>MP4, MOV, or WebM · 3–60s after trimming</small>
            <input type="file" name="file" accept=".mp4,.mov,.webm" aria-label="Video" required
              onChange={(event) => {
                setSourceDuration(undefined);
                setPreviewUnavailable(false);
                setError("");
                setPreview(event.target.files?.[0]);
              }} />
          </label>
          {previewUrl && <video key={previewUrl} ref={player} className="upload-preview-video" src={previewUrl} controls playsInline aria-label="Clip preview"
            onLoadedMetadata={(event) => {
              const duration = Math.round(event.currentTarget.duration * 1000);
              if (!Number.isFinite(duration) || duration <= 0) {
                setPreviewUnavailable(true);
                return;
              }
              setSourceDuration(duration);
              setStart(0);
              setEnd(Math.min(duration, maxClipMs));
            }}
            onError={() => setPreviewUnavailable(true)}
            onPlay={({ currentTarget: video }) => {
              if (sourceDuration !== undefined && (video.currentTime < start / 1000 || video.currentTime >= end / 1000)) {
                video.currentTime = start / 1000;
              }
            }}
            onTimeUpdate={({ currentTarget: video }) => {
              if (sourceDuration === undefined || video.paused) return;
              if (video.currentTime < start / 1000) video.currentTime = start / 1000;
              if (end < sourceDuration && video.currentTime >= end / 1000) {
                video.pause();
                video.currentTime = end / 1000;
              }
            }} />}
          {loadingPreview && <p role="status">Preparing video preview…</p>}
          {previewUnavailable && sourceDuration === undefined &&
            <p>Preview unavailable for this file. Choose another video to trim, or upload this file as-is.</p>}
          {sourceDuration !== undefined && <div className="upload-trimmer">
            <h2><Scissors size={16} aria-hidden /> Trim video</h2>
            <div className="upload-trim-summary">
              <Clock3 size={14} aria-hidden />
              <span>Selected: <strong>{(selectionLength / 1000).toFixed(1)}s</strong> of {(sourceDuration / 1000).toFixed(1)}s</span>
            </div>
            {sourceDuration >= minClipMs && <>
              <label><span>Start <output>{timestamp(start)}</output></span>
                <input aria-label="Trim start" aria-valuetext={timestamp(start)} type="range" min={0} max={end - minClipMs} step={1}
                  value={start} disabled={pending || end <= minClipMs} onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber;
                    setStart(value);
                    seek(value);
                  }} />
              </label>
              <label><span>End <output>{timestamp(end)}</output></span>
                <input aria-label="Trim end" aria-valuetext={timestamp(end)} type="range" min={start + minClipMs} max={sourceDuration} step={1}
                  value={end} disabled={pending || start + minClipMs >= sourceDuration} onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber;
                    setEnd(value);
                    seek(value);
                  }} />
              </label>
              <div className="upload-trim-actions">
                <button type="button" onClick={() => {
                  seek(start);
                  void player.current?.play().catch(() => {});
                }}>Preview selection</button>
                <button type="button" disabled={pending || (start === 0 && end === Math.min(sourceDuration, maxClipMs))}
                  onClick={() => { setStart(0); setEnd(Math.min(sourceDuration, maxClipMs)); seek(0); }}>Reset</button>
              </div>
            </>}
            {invalidSelection && <p className="form-error" role="alert">{sourceDuration < minClipMs
              ? "Choose a source video at least 3 seconds long."
              : "Shorten the selection to 60 seconds or less."}</p>}
          </div>}
        </div>
        <div className="upload-fields-pane">
          <label>Caption<textarea name="caption" maxLength={400} rows={3} placeholder="Describe your short…" /></label>
          <label>Category<select name="category">
            <option value="outdoors">Outdoors</option>
            <option value="cinematography">Cinematography</option>
            <option value="creative-process">Creative process</option>
            <option value="technology">Technology</option>
            <option value="animation">Animation</option>
            <option value="beauty-fashion">Beauty &amp; Fashion</option>
            <option value="comedy">Comedy</option>
            <option value="dance">Dance</option>
            <option value="education">Education</option>
            <option value="fitness">Fitness</option>
            <option value="food">Food &amp; Cooking</option>
            <option value="gaming">Gaming</option>
            <option value="lifestyle">Lifestyle</option>
            <option value="music">Music</option>
            <option value="pets">Pets &amp; Animals</option>
            <option value="sports">Sports</option>
            <option value="travel">Travel</option>
          </select></label>
          <label>Hashtags<input name="hashtags" placeholder="#outdoors" maxLength={400} /></label>
          <p>Clips become public after processing.</p>
          <button disabled={pending || loadingPreview || invalidSelection}>{pending ? "Uploading…" : "Upload clip"}</button>
        </div>
      </form>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {needsSignIn && <Link className="inline-link" to="/account">Sign in</Link>}
    </section>
  </>;
}
