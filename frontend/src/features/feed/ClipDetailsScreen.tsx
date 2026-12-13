import { ArrowLeft, CalendarDays, Clock3, Monitor, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { authorized, getProfile, SessionError } from "../identity/session";
import { ReportClip } from "./ReportClip";
import { ClipPlayer } from "../upload/ClipPlayer";
import { ClipActions } from "./ClipActions";
import { ClipComments } from "./ClipComments";
import { ClipLike } from "./ClipLike";

type Clip = { id: string; creatorId: string; caption: string; category: string; durationMs: number;
  publishedAt: string; sourceWidth: number; sourceHeight: number; hashtags: string[] };
type Creator = { displayName: string; username: string; avatarUrl: string | null };
const displayTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function CreatorByline({ id }: { id: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [creator, setCreator] = useState<Creator>();
  const [failed, setFailed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [viewerId, setViewerId] = useState<string | null>();
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/users/" + id, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error("Creator unavailable");
      return response.json() as Promise<Creator>;
    }).then(value => {
      if (!controller.signal.aborted) setCreator(value);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    getProfile().then(async me => {
      if (controller.signal.aborted) return;
      setViewerId(me?.id ?? null);
      if (me && me.id !== id) {
        try {
          const rel = await authorized<{ following: boolean }>("/api/users/" + id + "/follow");
          if (!controller.signal.aborted) setFollowing(rel.following);
        } catch {
          // Ignore relationship failure.
        }
      }
    }).catch(() => {
      if (!controller.signal.aborted) setViewerId(null);
    });
    return () => controller.abort();
  }, [id]);

  async function toggleFollow() {
    if (busy) return;
    if (!viewerId) {
      navigate("/account", { state: { returnTo: location.pathname + location.search } });
      return;
    }
    setBusy(true);
    try {
      const res = await authorized<{ following: boolean }>("/api/users/" + id + "/follow", {
        method: following ? "DELETE" : "PUT",
      });
      setFollowing(res.following);
    } catch (error) {
      if (error instanceof SessionError && error.status === 401) {
        navigate("/account", { state: { returnTo: location.pathname + location.search } });
      }
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p className="creator-byline">Creator profile unavailable</p>;
  if (!creator) return <p className="creator-byline ui-loading" role="status">Loading creator…</p>;
  return <div className="clip-creator-bar">
    <Link className="creator-byline" to={"/creators/" + id}>
      <span className="creator-byline-image">
        {creator.avatarUrl && !imageFailed
          ? <img src={creator.avatarUrl} alt="" onError={() => setImageFailed(true)} />
          : <UserRound size={21} aria-hidden />}
      </span>
      <span><strong>{creator.displayName}</strong><small>@{creator.username}</small></span>
    </Link>
    {viewerId !== id && (
      <button type="button" className={following ? "short-follow-pill is-following" : "short-follow-pill"}
        aria-pressed={following} disabled={busy} onClick={() => void toggleFollow()}>
        {following ? "Following" : "Follow"}
      </button>
    )}
  </div>;
}

export function ClipDetailsScreen() {
  const { id } = useParams();
  const [clip, setClip] = useState<Clip>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setClip(undefined);
    setError("");
    fetch("/api/videos/" + encodeURIComponent(id ?? ""), { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error(response.status === 404 ? "This clip is unavailable." : "Could not load this clip.");
      return response.json() as Promise<Clip>;
    }).then(result => {
      if (!controller.signal.aborted) setClip(result);
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [id]);

  if (error) return <><h1>Clip unavailable</h1><p role="alert">{error}</p><Link to="/">Back to Home</Link></>;
  if (!clip) return <p className="ui-loading" role="status">Loading clip…</p>;
  return <>
    <Link className="clip-back" to="/"><ArrowLeft size={17} aria-hidden /> Back to clips</Link>
    <article className="clip-detail">
      <div className="clip-stage">
        <ClipPlayer key={clip.id} videoId={clip.id} variant="theater" />
      </div>
      <section className="clip-info status-panel" aria-label="Clip details">
        <span className="clip-category">{clip.category.replaceAll("-", " ")}</span>
        <h1>{clip.caption || "Untitled clip"}</h1>
        <CreatorByline key={clip.creatorId} id={clip.creatorId} />
        <dl className="clip-facts">
          <div><dt><CalendarDays size={16} aria-hidden /> Published</dt>
            <dd><time dateTime={clip.publishedAt}>{displayTime.format(new Date(clip.publishedAt))}</time></dd></div>
          <div><dt><Clock3 size={16} aria-hidden /> Duration</dt><dd>{duration(clip.durationMs)}</dd></div>
          <div><dt><Monitor size={16} aria-hidden /> Source resolution</dt><dd>{clip.sourceWidth} × {clip.sourceHeight}</dd></div>
        </dl>
        {clip.hashtags.length > 0 && <ul className="clip-tags" aria-label="Hashtags">
          {clip.hashtags.map(tag => <li key={tag}>#{tag}</li>)}
        </ul>}
        <div className="clip-detail-actions">
          <ClipLike videoId={clip.id} />
          <ClipActions id={clip.id} showOpen={false} />
          <ReportClip id={clip.id} />
        </div>
        <div className="clip-detail-comments">
          <ClipComments videoId={clip.id} defaultOpen />
        </div>
      </section>
    </article>
  </>;
}
